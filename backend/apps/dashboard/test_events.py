import json
from copy import deepcopy
from unittest.mock import patch

import requests
from django.contrib.auth import get_user_model
from django.test import TestCase, RequestFactory, override_settings

from .models import EventDelivery, MentorRun, WorkflowWorkerState
from .services.event_log import record_event, flush_events, execution_hint
from .services.mentor_tracking import webhook_matches
from .services.workflow_correlation import validate_dispatch_workflow
from .tests import ready_workflow
from .views_mentor import start_mentor


@override_settings(SUPABASE_URL='https://db.invalid', SUPABASE_SERVICE_ROLE_KEY='secret', N8N_API_KEY='test')
class EventTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('events', email='events@invalid.test')
        self.run = MentorRun.objects.create(user=self.user, profile_id=7, mode='search', max_jobs=1,
                                            status='running', execution_id='9007199254740993')

    def test_payload_preserves_correlation_and_large_execution_id(self):
        record_event(self.run, 'execution.check', 'processing', service='n8n')
        payload = EventDelivery.objects.get().payload
        self.assertEqual(payload['run_id'], str(self.run.pk))
        self.assertEqual(payload['user_id'], 7)
        self.assertEqual(payload['execution_id'], '9007199254740993')
        self.assertEqual(payload['event_type'], 'search.execution.check')
        self.assertNotIn('secret', json.dumps(payload))

    @patch('apps.dashboard.services.event_log._session.get')
    def test_execution_hint_uses_pending_local_delivery_before_remote_log(self, get):
        record_event(self.run, 'execution.check', 'processing', service='n8n')
        self.assertEqual(execution_hint(self.run), self.run.execution_id)
        get.assert_not_called()

    @patch('apps.dashboard.services.event_log._session.get')
    def test_remote_event_hint_is_filtered_to_request_and_owner(self, get):
        get.return_value.json.return_value = [{'execution_id': '42'}]
        self.assertEqual(execution_hint(self.run), '42')
        params = get.call_args.kwargs['params']
        self.assertEqual(params['run_id'], f'eq.{self.run.pk}')
        self.assertEqual(params['user_id'], 'eq.7')

    @patch('apps.dashboard.services.event_log.execution_hint', return_value='wrong-owner')
    @patch('apps.dashboard.services.mentor_tracking.api_get', return_value={})
    @patch('apps.dashboard.services.mentor_tracking.reconcile')
    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    def test_unverified_event_hint_never_kills_an_execution(self, post, reconcile, api, hint):
        from django.utils import timezone
        from .services.mentor_tracking import cancel_run, CancellationUnconfirmed
        self.run.execution_id = ''
        self.run.dispatch_attempted_at = timezone.now()
        self.run.save()
        reconcile.return_value = self.run
        with self.assertRaises(CancellationUnconfirmed):
            cancel_run(self.run)
        post.assert_not_called()

    @patch('apps.dashboard.services.event_log._session.post')
    def test_lost_delivery_reuses_event_id_and_only_deletes_after_success(self, post):
        record_event(self.run, 'webhook.dispatch', 'succeeded', service='n8n')
        event_id = EventDelivery.objects.get().payload['event_id']
        post.side_effect = requests.Timeout()
        self.assertEqual(flush_events(), 0)
        self.assertEqual(EventDelivery.objects.count(), 1)
        post.side_effect = None
        post.return_value.status_code = 201
        self.assertEqual(flush_events(), 1)
        self.assertFalse(EventDelivery.objects.exists())
        self.assertEqual(post.call_args.kwargs['json'][0]['event_id'], event_id)
        self.assertIn('resolution=ignore-duplicates', post.call_args.kwargs['headers']['Prefer'])

    @patch('apps.dashboard.services.event_log._session.post')
    def test_rejected_delivery_is_retained_and_batch_is_bounded(self, post):
        for _ in range(3):
            record_event(self.run, 'execution.check', 'unknown', service='n8n')
        post.return_value.status_code = 302
        self.assertEqual(flush_events(limit=2), 0)
        self.assertEqual(len(post.call_args.kwargs['json']), 2)
        self.assertEqual(EventDelivery.objects.count(), 3)

    def test_other_user_with_same_request_id_never_matches(self):
        execution = {'workflowData': {'nodes': [{'name': 'search', 'type': 'n8n-nodes-base.webhook'}]},
                     'data': {'resultData': {'runData': {'search': [{'data': {'main': [[{'json': {
                         'body': [{'request_id': str(self.run.pk), 'user_id': 8}]}}]]}}]}}}}
        self.assertFalse(webhook_matches(execution, self.run))
        execution['data']['resultData']['runData']['search'][0]['data']['main'][0][0]['json']['body'][0]['user_id'] = 7
        self.assertTrue(webhook_matches(execution, self.run))

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_concurrent_users_discover_their_own_execution(self, api):
        from .services.mentor_tracking import reconcile
        other_user = get_user_model().objects.create_user('other-events')
        self.run.execution_id = ''; self.run.save()
        other = MentorRun.objects.create(user=other_user, profile_id=8, max_jobs=1, status='running')
        def candidate(run, identifier):
            return {'id': identifier, 'status': 'running',
                    'workflowData': {'nodes': [{'name': 'hook', 'type': 'n8n-nodes-base.webhook'}]},
                    'data': {'resultData': {'runData': {'hook': [{'data': {'main': [[{'json': {
                        'body': [{'request_id': str(run.pk), 'user_id': run.profile_id}]}}]]}}]}}}}
        api.return_value = {'data': [candidate(other, '1002'), candidate(self.run, '1001')]}
        reconcile(self.run, force=True)
        reconcile(other, force=True)
        self.assertEqual(self.run.execution_id, '1001')
        self.assertEqual(other.execution_id, '1002')
        logged = list(EventDelivery.objects.values_list('payload', flat=True))
        self.assertEqual({(p['run_id'], p['user_id'], p['execution_id']) for p in logged},
                         {(str(self.run.pk), 7, '1001'), (str(other.pk), 8, '1002')})

    def test_unpublished_and_uncorrelated_workflows_are_rejected(self):
        validate_dispatch_workflow(ready_workflow())
        with self.assertRaises(ValueError):
            validate_dispatch_workflow(ready_workflow(), 'unregistered')
        for field, value in [('active', False), ('activeVersionId', 'old'), ('nodes', [])]:
            workflow = deepcopy(ready_workflow())
            workflow[field] = value
            with self.assertRaises(ValueError):
                validate_dispatch_workflow(workflow)

    @patch('apps.dashboard.views_mentor.api_get', return_value={'active': True})
    @patch('apps.dashboard.views_mentor.requests.get')
    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.services.workflow_billing.reserve')
    def test_bad_correlation_prevents_reservation_and_dispatch(self, reserve, post, get, api):
        self.run.status = 'failed'; self.run.save()
        WorkflowWorkerState.objects.create(name='workflow')
        get.return_value.json.return_value = [{'id': 7, 'resume_confirmation': True}]
        request = RequestFactory().post('/', json.dumps({'max_jobs': 1}), content_type='application/json')
        request.user = self.user
        self.assertEqual(start_mentor(request).status_code, 503)
        reserve.assert_not_called()
        post.assert_not_called()
