import json
from types import SimpleNamespace
from unittest.mock import patch

import requests
from django.test import RequestFactory, SimpleTestCase, TestCase, override_settings

from .views_mentor import start_custom, start_mentor, mentor_status, mentor_acknowledge, mentor_stop
from .models import MentorRun
from django.contrib.auth import get_user_model
from django.conf import settings
from .services.mentor_tracking import reconcile
from .views import api_user_info_get, api_user_info_personal_get, api_user_info_save


@override_settings(SUPABASE_URL='https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY='test-key')
class PersonalProfileTests(SimpleTestCase):
    @patch('apps.dashboard.views._session')
    def test_missing_education_rpc_returns_safe_error_code(self, session):
        session.get.return_value.json.return_value = [{'id': 42}]
        session.post.return_value.status_code = 404
        session.post.return_value.json.return_value = {
            'code': 'PGRST202', 'details': 'private database diagnostic',
        }
        request = RequestFactory().post(
            '/dashboard/api/user-info/save/',
            {'education_records': [{'start_year': '2020'}]},
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True, email='member@example.com')

        response = api_user_info_save(request)

        self.assertEqual(response.status_code, 503)
        self.assertEqual(json.loads(response.content), {'code': 'education_save_unavailable'})

    @patch('apps.dashboard.views._session')
    def test_education_save_uses_authenticated_profile_and_preserves_tag_arrays(self, session):
        session.get.return_value.json.return_value = [{'id': 42}]
        session.post.return_value.json.return_value = [
            {'id': 9, 'start_year': '2020', 'honors': '["Dean’s List"]'},
        ]
        request = RequestFactory().post(
            '/dashboard/api/user-info/save/',
            {'email': 'untrusted@example.com',
             'education_records': [{'id': 9, 'honors': ['Dean’s List'], 'activities': ['Journal Club']}],
             'removed_education_ids': [8]},
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True, email='member@example.com')

        response = api_user_info_save(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.content)['education'][0]['honors'], ['Dean’s List'])
        self.assertTrue(session.post.call_args.args[0].endswith('/rpc/save_profile_education'))
        self.assertEqual(session.post.call_args.kwargs['json'], {
            'profile_email': request.user.email,
            'education_records': [{'id': 9, 'honors': '["Dean’s List"]', 'activities': ['Journal Club']}],
            'removed_ids': [8],
        })

    @patch('apps.dashboard.views._session.get')
    def test_profile_reads_owned_education_and_sorts_missing_years_by_id(self, get):
        get.return_value.json.side_effect = [
            [{'id': 42, 'education': '[{"degree":"Legacy"}]'}],
            [
                {'id': 1, 'start_year': None},
                {'id': 2, 'start_year': '2020'},
                {'id': 4, 'start_year': None},
                {'id': 5, 'start_year': '2012'},
                {'id': 6, 'start_year': '2020'},
            ],
        ]
        request = RequestFactory().get('/dashboard/api/user-info/')
        request.user = SimpleNamespace(is_authenticated=True, email='member@example.com')

        response = api_user_info_get(request)

        self.assertEqual(response.status_code, 200)
        profile = json.loads(response.content)
        self.assertTrue(profile['education_from_table'])
        self.assertEqual([row['id'] for row in profile['education']], [5, 2, 6, 1, 4])
        self.assertTrue(get.call_args.args[0].endswith('/user_educations'))
        self.assertEqual(get.call_args.kwargs['params']['user_id'], 'eq.42')

    @patch('apps.dashboard.views._session')
    def test_both_profile_reads_and_save_use_the_personal_columns(self, session):
        user = SimpleNamespace(is_authenticated=True, email='member@example.com')
        row = {
            'name': 'Jane Doe', 'email': user.email, 'subheader3': '+1 555 0100',
            'subheader2': 'https://linkedin.com/in/jane', 'subheader4': 'San Francisco',
        }
        session.get.return_value.json.side_effect = [
            [row],
            [{**row, 'phone': 'old', 'linkedin': 'old', 'location': 'old'}],
            [row],
        ]
        request = RequestFactory().get('/dashboard/api/user-info/personal/')
        request.user = user
        expected = {
            'name': 'Jane Doe', 'email': user.email, 'phone': '+1 555 0100',
            'linkedin': 'https://linkedin.com/in/jane', 'location': 'San Francisco',
        }

        self.assertEqual(json.loads(api_user_info_personal_get(request).content), expected)
        self.assertEqual(session.get.call_args.kwargs['params']['select'],
                         'name,subheader3,email,subheader2,subheader4')
        full_profile = json.loads(api_user_info_get(request).content)
        self.assertEqual({field: full_profile[field] for field in expected}, expected)

        request = RequestFactory().post(
            '/dashboard/api/user-info/save/', {**expected, 'email': 'other@example.com'},
            content_type='application/json',
        )
        request.user = user
        self.assertEqual(api_user_info_save(request).status_code, 200)
        self.assertEqual(session.patch.call_args.kwargs['params'], {'email': f'eq.{user.email}'})
        self.assertEqual(session.patch.call_args.kwargs['json'],
                         {column: value for column, value in row.items() if column != 'email'})


@override_settings(SUPABASE_URL='https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY='test-key')
class SearchPreferenceProfileTests(SimpleTestCase):
    @patch('apps.dashboard.views._session.get')
    def test_search_preferences_scope_fetches_and_decodes_only_preference_columns(self, get):
        request = RequestFactory().get('/dashboard/api/user-info/', {'scope': 'search-preferences'})
        request.user = SimpleNamespace(is_authenticated=True, email='member@example.com')
        get.return_value.json.return_value = [{'work_style': '["Remote"]', 'blocked_titles': []}]

        response = api_user_info_get(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(get.call_args.kwargs['params'], {
            'email': 'eq.member@example.com',
            'limit': 1,
            'select': 'work_style,blocked_industries,blocked_companies,blocked_titles,blocked_details',
        })
        self.assertEqual(json.loads(response.content), {'work_style': ['Remote'], 'blocked_titles': []})


def ready_workflow():
    from .services.workflow_correlation import EXPRESSION, REQUIRED
    from .services.workflow_tracking import ACK_BODY

    routes = ('search', 'custom')
    return {'active': True, 'versionId': 'v1', 'activeVersionId': 'v1',
            'connections': {route: {'main': [[{'node': f'{route} reply', 'type': 'main', 'index': 0}]]}
                            for route in routes},
            'nodes': [{'name': name, 'type': 'n8n-nodes-base.supabase',
                       'parameters': {'tableId': table, 'fieldsUi': {'fieldValues':
                           [{'fieldId': 'request_id', 'fieldValue': EXPRESSION}]}}}
                      for name, table in REQUIRED.items()] + [
                          {'name': route, 'type': 'n8n-nodes-base.webhook',
                           'parameters': {'httpMethod': 'POST', 'path': route, 'responseMode': 'responseNode'}}
                          for route in routes] + [
                          {'name': f'{route} reply', 'type': 'n8n-nodes-base.respondToWebhook',
                           'parameters': {'respondWith': 'json', 'responseBody': ACK_BODY}}
                          for route in routes]}


@override_settings(SUPABASE_URL='https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY='test-key',
                   N8N_API_URL='https://n8n.example/api/v1',
                   N8N_CF_ACCESS_CLIENT_ID='test-client', N8N_CF_ACCESS_CLIENT_SECRET='test-cf-secret',
                   N8N_GATEWAY_URL_SEARCH='https://n8n.example/webhook/search',
                   N8N_GATEWAY_SECRET_HEADER_VALUE_SEARCH='test-secret', N8N_API_KEY='test-api-key')
class MentorStartTests(TestCase):
    def setUp(self):
        self.factory = RequestFactory()
        self.user = get_user_model().objects.create_user(username='member', email='member@example.com')
        self.api = patch('apps.dashboard.views_mentor.api_get', return_value=ready_workflow()).start()
        patch('apps.dashboard.services.workflow_billing.dispatch_available', return_value=True).start()
        patch('apps.dashboard.services.workflow_billing.reserve', return_value=None).start()
        self.addCleanup(patch.stopall)

    def send(self, data):
        request = self.factory.post('/dashboard/api/mentor/start/', data=json.dumps(data), content_type='application/json')
        request.user = self.user
        return start_mentor(request)

    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_resolves_supabase_id_and_sends_exact_array(self, get, post):
        get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True}]
        post.return_value.status_code = 200
        post.return_value.json.return_value = {'message': 'Workflow was started'}
        response = self.send({'max_jobs': 8, 'user_id': 123})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(json.loads(response.content)['success'])
        self.assertEqual(get.call_args.kwargs['params'], {'email': 'eq.member@example.com', 'select': 'id,resume_confirmation,work_style,blocked_industries,blocked_companies,blocked_titles,blocked_details', 'limit': 2})
        self.assertEqual(post.call_args.kwargs['json'], [{'user_id': 3, 'max_jobs': 8, 'run_id': str(MentorRun.objects.get().pk), 'keywords':'Find opportunities aligned with my resume, skills, and preferences.'}])
        self.assertEqual(post.call_args.kwargs['headers']['Content-Type'], 'application/json')
        self.assertEqual(post.call_args.kwargs['headers']['CF-Access-Client-Secret'], 'test-cf-secret')
        self.assertNotIn('X-N8N-API-KEY', post.call_args.kwargs['headers'])
        post.assert_called_once()

    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_invalid_counts_and_bodies_do_not_call_upstream(self, get, post):
        for data in ({}, [], None, {'max_jobs': True}, {'max_jobs': '8'}, {'max_jobs': 0}, {'max_jobs': -1}, {'max_jobs': 1.5}):
            with self.subTest(data=data):
                self.assertEqual(self.send(data).status_code, 400)
        get.assert_not_called()
        post.assert_not_called()

    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_missing_or_ambiguous_profile_does_not_start(self, get, post):
        for rows in ([], [{'id': 3}, {'id': 4}]):
            get.return_value.json.return_value = rows
            self.assertEqual(self.send({'max_jobs': 1}).status_code, 409)
        post.assert_not_called()

    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_timeout_is_not_retried(self, get, post):
        get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True}]
        post.side_effect = requests.Timeout()
        self.assertEqual(self.send({'max_jobs': 1}).status_code, 202)
        self.assertEqual(MentorRun.objects.get().status, 'unknown')
        post.assert_called_once()

    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_rejected_start_and_error_acknowledgement(self, get, post):
        get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True}]
        for status, body in ((404, {}), (500, {}), (302, {}), (200, {'success': False}), (200, {'error': 'failed'})):
            post.return_value.status_code = status
            post.return_value.json.return_value = body
            self.assertEqual(self.send({'max_jobs': 1}).status_code, 202 if status != 200 else 502)
            MentorRun.objects.all().update(status='stopped')

    def test_login_and_post_required(self):
        self.user = SimpleNamespace(is_authenticated=False)
        self.assertEqual(self.send({'max_jobs': 1}).status_code, 401)
        request = self.factory.get('/dashboard/api/mentor/start/')
        request.user = SimpleNamespace(is_authenticated=True)
        self.assertEqual(start_mentor(request).status_code, 405)


    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_webhook_starts_without_api_key(self, get, post):
        get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True}]
        post.return_value.status_code = 200
        post.return_value.json.return_value = {'message': 'Workflow was started'}
        with override_settings(N8N_API_KEY=''):
            self.assertEqual(self.send({'max_jobs': 1}).status_code, 200)
        self.assertEqual(MentorRun.objects.get().status, 'running')
        post.assert_called_once()
        self.api.assert_not_called()

    @patch('apps.dashboard.views_mentor.requests.post')
    def test_duplicate_start_returns_existing_run(self, post):
        run = MentorRun.objects.create(user=self.user, max_jobs=2, status='running')
        with patch('apps.dashboard.views_mentor.reconcile', return_value=run):
            response = self.send({'max_jobs': 8})
        self.assertEqual(json.loads(response.content)['run']['id'], str(run.pk))
        post.assert_not_called()

    def test_status_and_ack_are_shared_but_owner_scoped(self):
        run = MentorRun.objects.create(user=self.user, max_jobs=2, status='failed', message='Workflow error. Please contact support.')
        request = self.factory.get('/dashboard/api/mentor/status/')
        request.user = self.user
        self.assertEqual(json.loads(mentor_status(request).content)['run']['status'], 'failed')
        # Another session with the same account sees exactly the same durable record.
        request.user = get_user_model().objects.get(pk=self.user.pk)
        self.assertEqual(json.loads(mentor_status(request).content)['run']['id'], str(run.pk))
        other = get_user_model().objects.create_user(username='other')
        request.user = other
        self.assertEqual(json.loads(mentor_status(request).content)['run']['status'], 'idle')
        ack = self.factory.post('/ack', data=json.dumps({'id': str(run.pk)}), content_type='application/json')
        ack.user = other
        mentor_acknowledge(ack)
        run.refresh_from_db()
        self.assertFalse(run.acknowledged)
        ack.user = self.user
        mentor_acknowledge(ack)
        run.refresh_from_db()
        self.assertTrue(run.acknowledged)

    def execution(self, run, status):
        return {'id': '123', 'status': status,
                'workflowData': {'nodes': [{'name': 'Webhook', 'type': 'n8n-nodes-base.webhook'}]},
                'data': {'resultData': {'runData': {'Webhook': [{'data': {'main': [[{'json': {'body': [{'request_id': str(run.pk), 'user_id': 3}]}}]]}}]}}}}

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_reconcile_matches_request_not_latest_execution(self, api):
        run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2, status='running')
        unrelated = self.execution(run, 'success')
        unrelated['id'] = 'unrelated'
        unrelated['data']['resultData']['runData']['Webhook'][0]['data']['main'][0][0]['json']['body'][0]['request_id'] = 'another-request'
        api.return_value = {'data': [unrelated, self.execution(run, 'error')]}
        reconcile(run)
        self.assertEqual(run.status, 'failed')
        self.assertEqual(run.execution_id, '123')

    @patch('apps.dashboard.services.mentor_tracking.verify_saved', return_value=True)
    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_completion_records_verified_save(self, api, verify):
        run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2, status='running', execution_id='123')
        api.return_value = self.execution(run, 'success')
        reconcile(run)
        self.assertEqual(run.status, 'completed')
        self.assertTrue(run.supabase_saved)

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_discovery_fetches_workflow_snapshot_missing_from_list(self, api):
        run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2, status='running')
        execution = self.execution(run, 'success')
        summary = {k: v for k, v in execution.items() if k != 'workflowData'}
        api.side_effect = [{'data': [summary]}, execution]
        reconcile(run)
        self.assertEqual(run.status, 'completed')
        self.assertEqual(run.execution_id, '123')
        self.assertEqual(api.call_args.args[0], '/executions/123')

    @patch('apps.dashboard.services.mentor_tracking.verify_saved', side_effect=requests.Timeout())
    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_save_verification_outage_preserves_execution_success(self, api, verify):
        run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2, status='running', execution_id='123')
        api.return_value = self.execution(run, 'success')
        reconcile(run)
        self.assertEqual(run.status, 'completed')
        self.assertIsNone(run.supabase_saved)
        self.assertIn('could not be confirmed', run.message)

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_terminal_failure_statuses_are_persisted(self, api):
        for status in ('error', 'crashed'):
            with self.subTest(status=status):
                run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2, status='running', execution_id='123-'+status)
                api.return_value = self.execution(run, status)
                reconcile(run)
                run.refresh_from_db()
                self.assertEqual(run.status, 'failed')

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_execution_without_saved_data_remains_unconfirmed(self, api):
        run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2, status='running')
        api.side_effect = [{'data': [{'id': '123', 'data': None, 'workflowData': None}]},
                           {'id': '123', 'status': 'running', 'data': None, 'workflowData': None}, {'data': []}, {'data': []}]
        reconcile(run)
        self.assertEqual(run.status, 'running')
        self.assertEqual(run.execution_id, '')

    @patch('apps.dashboard.services.mentor_tracking.api_get', side_effect=requests.Timeout())
    def test_monitor_outage_does_not_invent_workflow_failure(self, api):
        run = MentorRun.objects.create(user=self.user, max_jobs=2, status='running')
        reconcile(run)
        self.assertEqual(run.status, 'unknown')
        self.assertIn('reload', run.message)


    @patch('apps.dashboard.services.mentor_tracking.requests.get')
    def test_saved_results_require_owner_scoped_readback_and_matching_content(self, get):
        from .services.mentor_tracking import verify_saved
        run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2)
        execution = {'workflowData': {'nodes': [{'name': 'save', 'type': 'n8n-nodes-base.supabase', 'parameters': {'tableId': 'search_history', 'operation': 'create'}}]},
                     'data': {'resultData': {'runData': {'save': [{'data': {'main': [[{'json': {'id': 7, 'status': 'completed'}}]]}}]}}}}
        get.return_value.json.return_value = [{'id': 7, 'status': 'completed'}]
        self.assertTrue(verify_saved(execution, run))
        self.assertEqual(get.call_args.kwargs['params']['user_id'], 'eq.3')
        get.return_value.json.return_value = [{'id': 7, 'status': 'running'}]
        self.assertFalse(verify_saved(execution, run))
        get.return_value.json.return_value = []
        self.assertFalse(verify_saved(execution, run))
        self.assertIsNone(verify_saved({'workflowData': {'nodes': []}}, run))


    @patch('apps.dashboard.views_mentor.requests.post')
    def test_stop_is_owner_scoped_durable_and_django_only(self, post):
        run = MentorRun.objects.create(user=self.user, max_jobs=2, status='running', execution_id='123')
        request = self.factory.post('/stop', data=json.dumps({'id': str(run.pk)}), content_type='application/json')
        request.user = get_user_model().objects.create_user(username='other')
        self.assertEqual(mentor_stop(request).status_code, 404)
        run.refresh_from_db()
        self.assertEqual(run.status, 'running')
        request.user = self.user
        post.return_value.status_code = 200
        with patch('apps.dashboard.services.mentor_tracking.api_get', return_value={'status': 'canceled'}):
            self.assertEqual(mentor_stop(request).status_code, 200)
        run.refresh_from_db()
        self.assertEqual(run.status, 'stopped')
        self.assertTrue(run.acknowledged)
        self.assertEqual(mentor_stop(request).status_code, 200)
        post.assert_called_once()
        self.api.assert_not_called()
        status_request = self.factory.get('/status')
        status_request.user = get_user_model().objects.get(pk=self.user.pk)
        self.assertEqual(json.loads(mentor_status(status_request).content)['run']['status'], 'stopped')
        # Stopping frees the active-request constraint for a subsequent search.
        MentorRun.objects.create(user=self.user, max_jobs=1, status='starting')

    def test_stop_rejects_invalid_ids_and_preserves_terminal_runs(self):
        for payload in ({}, {'id': 'invalid'}, []):
            request = self.factory.post('/stop', data=json.dumps(payload), content_type='application/json')
            request.user = self.user
            self.assertEqual(mentor_stop(request).status_code, 400)
        run = MentorRun.objects.create(user=self.user, max_jobs=2, status='completed')
        request = self.factory.post('/stop', data=json.dumps({'id': str(run.pk)}), content_type='application/json')
        request.user = self.user
        mentor_stop(request)
        run.refresh_from_db()
        self.assertEqual(run.status, 'completed')
        request.user = SimpleNamespace(is_authenticated=False)
        self.assertEqual(mentor_stop(request).status_code, 401)
        request = self.factory.get('/stop')
        self.assertEqual(mentor_stop(request).status_code, 405)

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_inflight_reconciliation_cannot_revive_stopped_run(self, api):
        run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2, status='running', execution_id='123')
        def response(*args, **kwargs):
            MentorRun.objects.filter(pk=run.pk).update(status='stopped', acknowledged=True, message='')
            return self.execution(run, 'success')
        api.side_effect = response
        reconcile(run)
        self.assertEqual(run.status, 'stopped')


    @override_settings(N8N_GATEWAY_URL_SEARCH='https://n8n.example/webhook/search',
                       N8N_GATEWAY_SECRET_HEADER_VALUE_SEARCH='search-secret')
    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_each_filled_preference_selects_search_with_structured_keywords(self, get, post):
        from .services.search_preferences import PREFERENCE_LABELS
        post.return_value.status_code = 200
        post.return_value.json.return_value = {'message': 'Workflow was started'}
        for field, label in PREFERENCE_LABELS.items():
            with self.subTest(field=field):
                get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True, field: [' Remote ', '', 'Remote']}]
                response = self.send({'max_jobs': 8, 'user_id': 999})
                self.assertEqual(response.status_code, 200)
                run = MentorRun.objects.get(pk=json.loads(response.content)['run']['id'])
                self.assertEqual(run.mode, 'search')
                self.assertEqual(post.call_args.args[0], 'https://n8n.example/webhook/search')
                self.assertEqual(post.call_args.kwargs['json'], [{
                    'user_id': 3, 'max_jobs': 8, 'run_id': str(run.pk), 'keywords': {label: ['Remote']}}])
                self.assertEqual(post.call_args.kwargs['headers']['Search-Workflow-Secret'], 'search-secret')
                self.assertEqual(post.call_args.kwargs['headers']['CF-Access-Client-Id'], 'test-client')
                self.assertNotIn('Mentor-Workflow-Secret', post.call_args.kwargs['headers'])
                self.assertEqual(self.api.call_args.args[0], '/workflows/' + settings.N8N_SEARCH_WORKFLOW_ID)
                MentorRun.objects.filter(pk=run.pk).update(status='stopped')

    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_empty_preferences_use_current_search_engine(self, get, post):
        get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True, 'work_style': ' [] ', 'blocked_titles': [' ', ''],
                                               'blocked_industries': None, 'blocked_companies': '', 'blocked_details': []}]
        post.return_value.status_code = 200
        post.return_value.json.return_value = {}
        self.assertEqual(self.send({'max_jobs': 2}).status_code, 200)
        self.assertEqual(post.call_args.args[0], 'https://n8n.example/webhook/search')
        self.assertEqual(post.call_args.kwargs['json'][0]['keywords'], 'Find opportunities aligned with my resume, skills, and preferences.')
        self.assertEqual(MentorRun.objects.get().mode, 'search')

    def test_preference_payload_decodes_saved_json_and_preserves_tags(self):
        from .services.search_preferences import preference_keywords
        self.assertEqual(preference_keywords({
            'work_style': 'Remote', 'blocked_titles': '["Unpaid Intern", "Sales, Junior"]',
            'blocked_details': [' Night shifts ', 'Night shifts'], 'blocked_companies': {},
        }), {'Work Style': ['Remote'], 'Blocked Titles': ['Unpaid Intern', 'Sales, Junior'], 'Blocked Details': ['Night shifts']})

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_search_run_reconciles_against_search_workflow(self, api):
        from django.conf import settings
        run = MentorRun.objects.create(user=self.user, profile_id=3, max_jobs=2, mode='search', status='running')
        api.return_value = {'data': [self.execution(run, 'error')]}
        reconcile(run)
        self.assertEqual(api.call_args.kwargs['workflowId'], settings.N8N_SEARCH_WORKFLOW_ID)
        self.assertEqual(run.status, 'failed')


    def custom(self, payload):
        request = self.factory.post('/dashboard/api/jobs/custom/start/', data=json.dumps(payload), content_type='application/json')
        request.user = self.user
        return start_custom(request)

    @override_settings(N8N_API_KEY='', N8N_GATEWAY_URL_CUSTOM='https://n8n.example/webhook/custom',
                       N8N_GATEWAY_SECRET_HEADER_VALUE_CUSTOM='custom-secret')
    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_custom_sends_link_and_signed_in_profile_without_preferences(self, get, post):
        url = 'https://www.linkedin.com/jobs/view/1234567890/?trackingId=test'
        get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True, 'work_style': ['Remote']}]
        post.return_value.status_code = 200
        post.return_value.json.return_value = {'message': 'Workflow was started'}
        response = self.custom({'input': ' ' + url + ' ', 'user_id': 999, 'max_jobs': 999})
        self.assertEqual(response.status_code, 200)
        run = MentorRun.objects.get()
        self.assertEqual((run.mode, run.max_jobs, run.input_url), ('custom', 1, url))
        self.assertEqual(post.call_args.args[0], 'https://n8n.example/webhook/custom')
        self.assertEqual(post.call_args.kwargs['json'], [{'user_id': 3, 'input': url, 'run_id': str(run.pk)}])
        self.assertEqual(post.call_args.kwargs['headers']['Custom-Workflow-Secret'], 'custom-secret')
        self.assertEqual(post.call_args.kwargs['headers']['CF-Access-Client-Id'], 'test-client')
        self.assertEqual(get.call_args.kwargs['params']['select'], 'id,resume_confirmation')
        self.api.assert_not_called()
        # Repeated submission must not dispatch the same link twice.
        self.assertEqual(self.custom({'input': url}).status_code, 200)
        post.assert_called_once()
        self.assertEqual(self.custom({'input': 'https://linkedin.com/jobs/view/999/'}).status_code, 409)
        post.assert_called_once()

    @override_settings(N8N_API_KEY='', N8N_GATEWAY_URL_CUSTOM='https://n8n.example/webhook/custom')
    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_custom_dispatches_other_links_and_multiline_text(self, get, post):
        get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True}]
        post.return_value.status_code = 200
        post.return_value.json.return_value = {'message': 'Workflow was started'}
        for value in ('https://careers.example.org/jobs/designer', 'Product designer\n' + 'Portfolio required. ' * 200 + 'Remote'):
            with self.subTest(value=value[:80]):
                response = self.custom({'input': value})
                self.assertEqual(response.status_code, 200)
                run = MentorRun.objects.get()
                self.assertEqual(run.input_url, value)
                self.assertEqual(post.call_args.kwargs['json'][0]['input'], value)
                run.delete()

    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_invalid_custom_input_does_not_contact_services(self, get, post):
        for value in (None, '', '  ', 123, 'x' * 20_001, 'invalid\x00text'):
            with self.subTest(value=str(value)[:80]):
                self.assertEqual(self.custom({'input': value}).status_code, 400)
        get.assert_not_called()
        post.assert_not_called()

    @patch('apps.dashboard.views_mentor.requests.post')
    def test_custom_respects_active_request_and_login(self, post):
        MentorRun.objects.create(user=self.user, max_jobs=1, status='running', mode='search')
        self.assertEqual(self.custom({'input': 'https://linkedin.com/jobs/view/123/'}).status_code, 409)
        self.user = SimpleNamespace(is_authenticated=False)
        self.assertEqual(self.custom({'input': 'https://linkedin.com/jobs/view/123/'}).status_code, 401)
        post.assert_not_called()

    @override_settings(N8N_API_KEY='')
    @patch('apps.dashboard.views_mentor.requests.post', side_effect=requests.Timeout())
    @patch('apps.dashboard.views_mentor.requests.get')
    def test_custom_timeout_cannot_claim_stop_without_confirmation(self, get, post):
        get.return_value.json.return_value = [{'id': 3, 'resume_confirmation': True}]
        response = self.custom({'input': 'https://linkedin.com/jobs/view/123/'})
        self.assertEqual(response.status_code, 202)
        run = MentorRun.objects.get()
        self.assertEqual((run.mode, run.status), ('custom', 'unknown'))
        request = self.factory.post('/stop', data=json.dumps({'id': str(run.pk)}), content_type='application/json')
        request.user = self.user
        self.assertEqual(mentor_stop(request).status_code, 503)
        run.refresh_from_db()
        self.assertEqual(run.status, 'unknown')
        post.assert_called_once()
