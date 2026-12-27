from datetime import timedelta
from unittest.mock import Mock, patch
from uuid import uuid4

import requests
from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone

from .models import EventDelivery, ResumeOnboarding
from .services import resume_onboarding as resume


@override_settings(RESUME_EXECUTION_TRACKING=False)
class ResumeOnboardingTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('jane', email='jane@example.com')
        self.client.force_login(self.user)
        session = self.client.session
        session['site_pin_verified'] = True
        session.save()

    def post(self, action, body):
        return self.client.post('/dashboard/api/' + action, body, content_type='application/json')

    @patch.object(resume, 'profile_for', return_value={'id': 4, 'resume_analysis': False})
    @patch('apps.dashboard.views_resume.stage_pdf', side_effect=['# Resume', ValueError()])
    def test_failed_replacement_preserves_staged_pdf_and_delete_requires_current_id(self, convert, profile):
        endpoint = '/dashboard/api/resume/draft/'
        invalid = self.client.post(endpoint, {'resume': SimpleUploadedFile('resume.txt', b'text')})
        self.assertEqual(invalid.status_code, 415)
        draft = self.client.post(endpoint, {'resume': SimpleUploadedFile('first.pdf', b'pdf')})
        self.assertEqual(draft.status_code, 200)
        draft_id = draft.json()['draft']['id']
        self.assertEqual(draft.json()['draft']['size'], 3)
        replacement = self.client.post(endpoint, {'resume': SimpleUploadedFile('second.pdf', b'pdf')})
        self.assertEqual(replacement.status_code, 422)
        self.assertEqual(ResumeOnboarding.objects.get().content, '# Resume')
        self.assertEqual(self.client.delete(endpoint + '?id=' + str(uuid4())).status_code, 409)
        self.assertIsNone(self.client.delete(endpoint + '?id=' + draft_id).json()['draft'])

    @patch.object(resume, 'send_to_gateway', return_value=('processing', '', '773'))
    @patch.object(resume, 'supabase')
    def test_dispatch_then_delayed_analysis_updates_the_real_profile(self, supabase, gateway):
        profile = {'id': 4, 'resume_analysis': False, 'resume_confirmation': False}

        def supabase_call(method, table, **kwargs):
            if method == 'PATCH':
                self.assertEqual(kwargs['params']['id'], 'eq.4')
                profile.update(kwargs['json'])
            return [dict(profile)]

        supabase.side_effect = supabase_call
        endpoint = '/dashboard/api/resume/'
        self.assertFalse(self.client.get(endpoint).json()['resume_analysis'])
        body = {'source': 'write', 'id': str(uuid4()), 'text': '# Jane\nProject Manager'}
        self.assertEqual(self.post('resume/send/', body).status_code, 202)
        run = ResumeOnboarding.objects.get()
        resume.reconcile_due()
        run.refresh_from_db()
        self.assertEqual(self.post('resume/send/', body).json()['phase'], 'processing')
        self.assertEqual(ResumeOnboarding.objects.get().next_check_at, run.next_check_at)
        gateway.assert_called_once_with({'user_id': 4, 'run_id': str(run.pk),
                                         'event_id': str(run.analysis_event_id)})
        self.assertEqual(profile['original_resume'], body['text'])
        resume.reconcile_due()
        self.assertFalse(self.client.get(endpoint).json()['resume_analysis'])
        ResumeOnboarding.objects.filter(pk=run.pk).update(next_check_at=timezone.now() - timedelta(seconds=1))
        with patch.object(resume, 'owned_terminal_execution', return_value='success'):
            resume.reconcile_due()
        self.assertTrue(self.client.get(endpoint).json()['resume_analysis'])
        self.assertFalse(profile['resume_confirmation'])
        gateway.assert_called_once()

    @patch.object(resume, 'profile_for', side_effect=requests.ConnectionError)
    def test_failed_resume_can_retry_or_cancel_during_profile_outage(self, profile):
        submission_id = uuid4()
        run = ResumeOnboarding.objects.create(user=self.user, phase='failed', source='write',
                                               draft_id=submission_id, content='Written draft',
                                               error='save_failed', attempts=2)
        status = self.client.get('/dashboard/api/resume/')
        self.assertIn('no-store', status.headers['Cache-Control'])
        self.assertEqual(status.json()['submission']['text'], 'Written draft')
        retried = self.post('resume/send/', {'id': str(submission_id), 'retry': True})
        self.assertEqual(retried.status_code, 202)
        run.refresh_from_db()
        self.assertEqual(run.attempts, 2)
        new_id = retried.json()['submission']['id']
        self.assertNotEqual(new_id, str(submission_id))
        self.assertEqual(self.post('resume/cancel/', {'id': str(submission_id)}).status_code, 409)
        cancelled = self.post('resume/cancel/', {'id': new_id})
        self.assertEqual(cancelled.json()['phase'], 'cancelled')
        self.assertEqual(cancelled.json()['submission']['text'], 'Written draft')
        self.assertEqual(self.post('resume/cancel/', {'id': new_id}).status_code, 200)
        run.refresh_from_db()
        self.assertIsNone(run.next_check_at)
        self.assertEqual(EventDelivery.objects.count(), 1)
        self.assertEqual(EventDelivery.objects.get().payload['status'], 'cancelled')

    @patch.object(resume, 'profile_for', return_value={'id': 4, 'resume_analysis': False})
    @patch.object(resume, 'send_to_gateway')
    def test_exhausted_submission_has_no_retry_and_keeps_draft(self, gateway, profile):
        run = ResumeOnboarding.objects.create(
            user=self.user, phase='failed', source='write', draft_id=uuid4(), content='Saved resume',
            attempts=3, error='send_failed',
        )
        status = self.client.get('/dashboard/api/resume/').json()
        self.assertEqual(status['error'], 'analysis_failed')
        self.assertIsNone(status['retry_id'])
        self.assertEqual(status['submission']['text'], 'Saved resume')
        for retry in (True, False):
            with self.subTest(retry=retry):
                result = self.post('resume/send/', {'id': str(run.draft_id), 'retry': retry})
                self.assertEqual(result.status_code, 409)
                self.assertIn('three attempts', result.json()['error'])
        resume.reconcile_due()
        gateway.assert_not_called()
        self.assertEqual(self.post('resume/cancel/', {'id': str(run.draft_id)}).json()['submission']['text'],
                         'Saved resume')

    @patch.object(resume, 'supabase')
    @patch.object(resume, 'profile_for', return_value={'id': 4, 'resume_analysis': False})
    def test_cancelled_lease_cannot_apply_timer_or_redispatch(self, profile, supabase):
        event_id = uuid4()
        draft_id = uuid4()
        run = ResumeOnboarding.objects.create(
            user=self.user, phase='processing', source='pdf', draft_id=draft_id,
            filename='resume.pdf', content='Parsed text', profile_id=4, analysis_event_id=event_id,
            next_check_at=timezone.now(), lease_until=timezone.now() + resume.LEASE,
        )
        cancelled = self.post('resume/cancel/', {'id': str(draft_id)})
        self.assertEqual(cancelled.json()['phase'], 'cancelled')
        self.assertEqual(cancelled.json()['draft']['filename'], 'resume.pdf')
        self.assertNotEqual(cancelled.json()['draft']['id'], str(draft_id))
        self.assertEqual(EventDelivery.objects.get().payload['details']['analysis_event_id'], str(event_id))
        with patch.object(resume, 'owned_terminal_execution', return_value='success'):
            self.assertEqual(resume.check_analysis(run, timezone.now()), {})
        resume.reconcile_due()
        supabase.assert_not_called()

    def test_completion_claim_preserves_an_in_flight_profile_write(self):
        draft_id = uuid4()
        run = ResumeOnboarding.objects.create(user=self.user, phase='completing', source='write',
                                               draft_id=draft_id, content='Resume text',
                                               lease_until=timezone.now() + resume.LEASE)
        self.assertEqual(self.post('resume/cancel/', {'id': str(draft_id)}).status_code, 409)
        run.refresh_from_db()
        self.assertEqual(run.phase, 'completing')
        self.assertFalse(EventDelivery.objects.exists())

    @patch.object(resume, 'profile_for', return_value={'id': 4, 'resume_analysis': True})
    def test_retry_after_completion_returns_review_status(self, profile):
        draft_id = uuid4()
        ResumeOnboarding.objects.create(user=self.user, phase='review', source='write', draft_id=draft_id)
        result = self.post('resume/send/', {'id': str(draft_id), 'retry': True})
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.json()['resume_analysis'])


@override_settings(RESUME_EXECUTION_TRACKING=True, N8N_API_KEY='fixture',
                   N8N_RESUME_WORKFLOW_ID='resume-fixture')
@patch.object(resume, 'flush_event', return_value=True)
class ResumeReconciliationTests(TestCase):
    def setUp(self):
        user = User.objects.create_user('jane', email='jane@example.com')
        self.run = ResumeOnboarding.objects.create(user=user, content='# Private resume',
                                                    source='write', draft_id=uuid4())
        resume.enqueue(self.run)

    @patch.object(resume, 'send_to_gateway', return_value=('processing', '', '773'))
    @patch.object(resume, 'supabase')
    def test_queues_events_and_bounds_retries_after_owned_terminal_execution(self, supabase, gateway, deliver):
        supabase.return_value = [{'id': 321, 'resume_analysis': False, 'resume_confirmation': False}]
        gateway.side_effect = [('processing', '', execution_id) for execution_id in ('773', '774', '775')]
        for number in range(1, 4):
            resume.reconcile_due()
            self.run.refresh_from_db()
            self.assertEqual(self.run.attempts, number)
            payload = gateway.call_args.args[0]
            self.assertEqual(payload, {'user_id': 321, 'run_id': str(self.run.pk),
                                       'event_id': str(self.run.analysis_event_id)})
            deliver.assert_called_with(self.run.analysis_event_id)
            with patch.object(resume, 'owned_terminal_execution', return_value=True):
                ResumeOnboarding.objects.filter(pk=self.run.pk).update(
                    next_check_at=timezone.now(), terminal_seen_at=timezone.now() - resume.TERMINAL_GRACE,
                )
                resume.reconcile_due()
            self.run.refresh_from_db()
        self.assertEqual(self.run.phase, 'failed')
        self.assertEqual(self.run.error, 'analysis_failed')
        self.assertIsNone(self.run.next_check_at)
        resume.reconcile_due()
        self.assertEqual(gateway.call_count, 3)
        events = list(EventDelivery.objects.values_list('payload', flat=True))
        self.assertEqual([event['event_type'] for event in events].count('resume.upload'), 1)
        self.assertEqual([event['event_type'] for event in events].count('resume.analysis'), 3)
        bindings = [event for event in events if event['event_type'] == 'resume.execution.bound']
        self.assertEqual(len(bindings), 3)
        self.assertEqual({event['run_id'] for event in bindings}, {str(self.run.pk)})
        self.assertEqual({event['execution_id'] for event in bindings}, {'773', '774', '775'})
        self.assertEqual(len({event['details']['analysis_event_id'] for event in bindings}), 3)
        self.assertNotIn(self.run.content, str(events))

    @patch.object(resume, 'api_get')
    @patch.object(resume, 'supabase', return_value=[{'execution_id': 773}])
    def test_requires_matching_workflow_event_and_profile(self, supabase, api, deliver):
        self.run.analysis_event_id = uuid4()
        self.run.profile_id = 321
        body = [{'event_id': str(self.run.analysis_event_id), 'id': '322'}]
        api.return_value = {
            'id': '773', 'workflowId': 'resume-fixture', 'status': 'success',
            'workflowData': {'nodes': [{'type': 'n8n-nodes-base.webhook', 'name': 'Webhook'}]},
            'data': {'resultData': {'runData': {'Webhook': [
                {'data': {'main': [[{'json': {'body': body}}]]}},
            ]}}},
        }
        self.assertFalse(resume.owned_terminal_execution(self.run))
        body[0]['id'] = '321'
        self.assertEqual(resume.owned_terminal_execution(self.run), 'failed')
        api.return_value['data']['resultData']['runData']['update_user_info'] = [
            {'data': {'main': [[{'json': {'id': 321}}]]}},
        ]
        self.assertEqual(resume.owned_terminal_execution(self.run), 'success')
        api.return_value['status'] = 'running'
        self.assertFalse(resume.owned_terminal_execution(self.run))

    @patch.object(resume, 'send_to_gateway', return_value=('uncertain', 'delivery_unknown', ''))
    @patch.object(resume, 'supabase', return_value=[{'id': 321, 'resume_analysis': False}])
    def test_ambiguous_delivery_is_not_replayed(self, supabase, gateway, deliver):
        resume.reconcile_due()
        self.run.refresh_from_db()
        self.assertEqual(self.run.phase, 'uncertain')
        ResumeOnboarding.objects.filter(pk=self.run.pk).update(next_check_at=timezone.now())
        resume.reconcile_due()
        gateway.assert_called_once()

    @patch.object(resume, 'send_to_gateway', return_value=('processing', '', '773'))
    @patch.object(resume, 'supabase', return_value=[{'id': 321, 'resume_analysis': False}])
    def test_event_delivery_recovers_before_dispatch_without_creating_a_second_event(self, supabase, gateway, deliver):
        deliver.side_effect = [False, True]
        resume.reconcile_due()
        self.run.refresh_from_db()
        self.assertEqual(self.run.phase, 'queued')
        event_id = self.run.analysis_event_id
        gateway.assert_not_called()
        ResumeOnboarding.objects.filter(pk=self.run.pk).update(next_check_at=timezone.now())
        resume.reconcile_due()
        self.run.refresh_from_db()
        self.assertEqual(self.run.analysis_event_id, event_id)
        self.assertEqual(self.run.attempts, 1)
        self.assertEqual(self.run.phase, 'processing')
        gateway.assert_called_once()


class PreprocessingResponseTests(TestCase):
    @override_settings(N8N_PREPROCESSING_URL='https://workflow.invalid/preprocessing',
                       N8N_API_KEY='fixture', N8N_RESUME_WORKFLOW_ID='preprocessing',
                       N8N_GATEWAY_SECRET_HEADER_VALUE='fixture', RESUME_EXECUTION_TRACKING=True)
    @patch.object(resume.requests, 'post')
    def test_requires_ack_for_the_submitted_user_and_event(self, post):
        payload = {'user_id': 321, 'run_id': str(uuid4()), 'event_id': str(uuid4())}
        ack = dict(payload, success=True, execution_id='773', workflow_id='preprocessing')
        post.return_value = Mock(status_code=202)
        post.return_value.json.return_value = ack
        self.assertEqual(resume.send_to_gateway(payload), ('processing', '', '773'))
        self.assertEqual(post.call_args.kwargs['json'], [payload])
        post.return_value.json.return_value = {'request_id': payload['event_id'], 'execution_id': '773'}
        self.assertEqual(resume.send_to_gateway(payload), ('processing', '', '773'))
        post.return_value.json.return_value = {'run_id': payload['run_id'], 'execution_id': '773'}
        self.assertEqual(resume.send_to_gateway(payload), ('processing', '', '773'))
        post.return_value.json.return_value = {'run_id': str(uuid4()), 'execution_id': '773'}
        self.assertEqual(resume.send_to_gateway(payload), ('uncertain', 'delivery_unknown', ''))
        post.return_value.json.return_value = dict(ack, user_id=322)
        self.assertEqual(resume.send_to_gateway(payload), ('uncertain', 'delivery_unknown', ''))


class ResumeConfirmationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('jane', email='jane@example.com')
        self.client.force_login(self.user)
        session = self.client.session
        session['site_pin_verified'] = True
        session.save()

    def confirm(self, section):
        return self.client.post(
            '/dashboard/api/user-info/save/', {'confirm_resume_section': section},
            content_type='application/json',
        )

    @patch.object(resume, 'supabase')
    @patch.object(resume, 'profile_for')
    def test_external_confirmation_closes_partial_review_and_reset_starts_fresh(self, profile_for, update):
        run = ResumeOnboarding.objects.create(user=self.user, reviewed_sections=['personal'])
        profile = {'id': 42, 'resume_analysis': True, 'resume_confirmation': True}
        profile_for.return_value = profile
        self.assertTrue(resume.status(self.user)['resume_confirmation'])
        run.refresh_from_db()
        self.assertEqual(run.reviewed_sections, list(resume.REVIEW_SECTIONS))

        profile['resume_confirmation'] = False
        self.assertEqual(resume.status(self.user)['reviewed_sections'], [])
        self.assertEqual(self.confirm('education').json()['reviewed_sections'], ['education'])
        self.assertEqual(resume.status(self.user)['reviewed_sections'], ['education'])
        update.assert_not_called()

    @patch.object(resume, 'supabase')
    @patch.object(resume, 'profile_for', return_value={'id': 42, 'resume_analysis': True, 'resume_confirmation': False})
    def test_first_confirmation_after_reset_ignores_completed_review(self, profile_for, update):
        ResumeOnboarding.objects.create(user=self.user, reviewed_sections=list(resume.REVIEW_SECTIONS))
        result = self.confirm('skills').json()
        self.assertEqual(result['reviewed_sections'], ['skills'])
        self.assertFalse(result['resume_confirmation'])
        update.assert_not_called()

    @patch.object(resume, 'supabase')
    @patch.object(resume, 'profile_for', return_value={'id': 42, 'resume_analysis': True, 'resume_confirmation': False})
    def test_partial_review_persists_until_all_sections_are_confirmed(self, profile_for, update):
        update.return_value = [{'id': 42, 'resume_confirmation': True}]
        for section in resume.REVIEW_SECTIONS[:-1]:
            result = self.confirm(section)
            self.assertEqual(result.status_code, 200)
            self.assertFalse(result.json()['resume_confirmation'])
        self.assertEqual(
            resume.status(self.user)['reviewed_sections'], list(resume.REVIEW_SECTIONS[:-1]),
        )
        update.assert_not_called()
        self.assertIsNone(ResumeOnboarding.objects.get(user=self.user).confirmed_at)

        result = self.confirm('skills')
        self.assertTrue(result.json()['resume_confirmation'])
        update.assert_called_once_with(
            'PATCH', 'user_info', params={'id': 'eq.42', 'resume_analysis': 'eq.true'},
            json={'resume_confirmation': True},
        )
        self.assertIsNotNone(ResumeOnboarding.objects.get(user=self.user).confirmed_at)

    @patch.object(resume, 'supabase', side_effect=requests.ConnectionError)
    @patch.object(resume, 'profile_for', return_value={'id': 42, 'resume_analysis': True, 'resume_confirmation': False})
    def test_failed_final_write_keeps_previous_confirmations(self, profile_for, update):
        ResumeOnboarding.objects.create(user=self.user, reviewed_sections=list(resume.REVIEW_SECTIONS[:-1]))

        result = self.confirm('skills')

        self.assertEqual(result.status_code, 502)
        run = ResumeOnboarding.objects.get(user=self.user)
        self.assertEqual(run.reviewed_sections, list(resume.REVIEW_SECTIONS[:-1]))
        self.assertIsNone(run.confirmed_at)

    @patch('apps.dashboard.views._session')
    @patch.object(resume, 'profile_for', return_value={'id': 42, 'resume_analysis': True, 'resume_confirmation': False})
    def test_saving_an_edit_confirms_that_section(self, profile_for, supabase_session):
        ResumeOnboarding.objects.create(user=self.user, reviewed_sections=['personal'])
        supabase_session.get.return_value.json.return_value = [{'id': 42}]
        result = self.client.post(
            '/dashboard/api/user-info/save/',
            {'review_section': 'skills', 'skills': ['Editing']},
            content_type='application/json',
        )

        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()['reviewed_sections'], ['personal', 'skills'])
        self.assertFalse(result.json()['resume_confirmation'])
        self.assertEqual(supabase_session.patch.call_args.kwargs['json'], {'skills': '["Editing"]'})

    @patch('apps.dashboard.views._session')
    @patch.object(resume, 'supabase', side_effect=requests.ConnectionError)
    @patch.object(resume, 'profile_for', return_value={'id': 42, 'resume_analysis': True, 'resume_confirmation': False})
    def test_successful_save_can_retry_final_confirmation_without_resaving(self, profile_for, update, supabase_session):
        previous = list(resume.REVIEW_SECTIONS[:-1])
        ResumeOnboarding.objects.create(user=self.user, reviewed_sections=previous)
        supabase_session.get.return_value.json.return_value = [{'id': 42}]

        result = self.client.post(
            '/dashboard/api/user-info/save/', {'review_section': 'skills', 'skills': ['Editing']},
            content_type='application/json',
        )

        self.assertEqual(result.status_code, 200)
        self.assertIn('review_error', result.json())
        self.assertEqual(result.json()['reviewed_sections'], previous)
        update.side_effect = None
        update.return_value = [{'id': 42, 'resume_confirmation': True}]
        self.assertTrue(self.confirm('skills').json()['resume_confirmation'])
        supabase_session.patch.assert_called_once()
