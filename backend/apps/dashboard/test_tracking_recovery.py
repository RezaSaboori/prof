from unittest.mock import patch
import requests
from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from .models import MentorRun
from .services.mentor_tracking import api_get, reconcile


@override_settings(N8N_API_URL='https://n8n.example/api/v1', N8N_API_KEY='test')
class TrackingRecoveryTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='recovery')

    @patch('apps.dashboard.services.mentor_tracking.time.sleep')
    @patch('apps.dashboard.services.mentor_tracking.requests.get')
    def test_reads_retry_then_recover(self, get, sleep):
        response = requests.Response()
        response.status_code = 200
        response._content = b'{"data": []}'
        get.side_effect = [requests.Timeout(), requests.ConnectionError(), response]
        self.assertEqual(api_get('/executions'), {'data': []})
        self.assertEqual(get.call_count, 3)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [0.2, 0.4])

    @patch('apps.dashboard.services.mentor_tracking.time.sleep')
    @patch('apps.dashboard.services.mentor_tracking.requests.get')
    def test_retry_limit_and_auth_fail_fast(self, get, sleep):
        get.side_effect = requests.Timeout()
        with self.assertRaises(requests.Timeout):
            api_get('/executions/1')
        self.assertEqual(get.call_count, 3)
        get.reset_mock()
        get.side_effect = None
        response = requests.Response()
        response.status_code = 401
        response._content = b'{}'
        get.return_value = response
        with self.assertRaises(requests.HTTPError):
            api_get('/executions/1')
        self.assertEqual(get.call_count, 1)

    @patch('apps.dashboard.services.mentor_tracking.requests.get')
    def test_expired_budget_makes_no_request(self, get):
        with self.assertRaises(requests.Timeout):
            api_get('/executions', _deadline=0)
        get.assert_not_called()

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_manual_retry_bypasses_cooldown(self, get):
        run = MentorRun.objects.create(user=self.user, max_jobs=1, status='unknown', execution_id='1', checked_at=timezone.now())
        reconcile(run)
        get.assert_not_called()
        get.return_value = {'status': 'error'}
        reconcile(run, force=True)
        self.assertEqual(run.status, 'failed')
        self.assertEqual(get.call_count, 1)

    @patch('apps.dashboard.services.mentor_tracking.requests.get')
    def test_missing_status_configuration_is_unknown(self, get):
        run = MentorRun.objects.create(user=self.user, max_jobs=1, status='running')
        with override_settings(N8N_API_KEY=''):
            reconcile(run)
        self.assertEqual(run.status, 'unknown')
        get.assert_not_called()

    @patch('apps.dashboard.services.mentor_tracking.api_get', return_value={'data': []})
    def test_reachable_service_without_matching_execution_is_not_connection_error(self, get):
        from datetime import timedelta
        run = MentorRun.objects.create(user=self.user, max_jobs=1, status='running')
        MentorRun.objects.filter(pk=run.pk).update(created_at=timezone.now()-timedelta(minutes=3))
        run.refresh_from_db()
        reconcile(run, force=True)
        self.assertEqual(run.status, 'unknown')
        self.assertIn('check progress', run.message)
        self.assertNotIn('unavailable', run.message)

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_summary_lookup_skips_execution_payloads_older_than_request(self, get):
        from datetime import timedelta
        run = MentorRun.objects.create(user=self.user, max_jobs=1, status='running')
        get.return_value = {'data': [{'id': 'old', 'startedAt': (run.created_at-timedelta(minutes=2)).isoformat()}]}
        reconcile(run, force=True)
        self.assertEqual(get.call_count, 3)
        self.assertNotIn('includeData', get.call_args.kwargs)
        self.assertEqual(run.execution_id, '')


@override_settings(N8N_API_URL='https://n8n.example/api/v1', N8N_API_KEY='test')
class CancellationTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='cancel')
        self.run = MentorRun.objects.create(user=self.user, max_jobs=1, status='unknown', execution_id='10')

    @patch('apps.dashboard.services.mentor_tracking.api_get', return_value={'status': 'canceled'})
    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    def test_lost_stop_response_still_requires_read_confirmation(self, post, get):
        from .services.mentor_tracking import cancel_run
        post.side_effect = requests.Timeout()
        cancel_run(self.run)
        self.assertEqual(self.run.status, 'stopped')
        self.assertTrue(self.run.acknowledged)
        post.assert_called_once()

    @patch('apps.dashboard.services.mentor_tracking.api_get', return_value={'status': 'running'})
    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    def test_stop_success_without_canceled_state_keeps_request_locked(self, post, get):
        from .services.mentor_tracking import cancel_run, CancellationUnconfirmed
        post.return_value.status_code = 200
        with self.assertRaises(CancellationUnconfirmed): cancel_run(self.run)
        self.run.refresh_from_db()
        self.assertEqual(self.run.status, 'unknown')
        self.assertFalse(self.run.acknowledged)

    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    def test_unlocated_execution_is_not_canceled_by_guessing(self, post):
        from .services.mentor_tracking import cancel_run, CancellationUnconfirmed
        self.run.execution_id = ''; self.run.save()
        with patch('apps.dashboard.services.mentor_tracking.reconcile', return_value=self.run):
            with self.assertRaises(CancellationUnconfirmed): cancel_run(self.run)
        post.assert_not_called()


    @patch('apps.dashboard.services.mentor_tracking.api_get')
    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    def test_confirmed_cancel_wins_a_concurrent_poll_reporting_canceled_as_failed(self, post, get):
        from .services.mentor_tracking import cancel_run
        post.return_value.status_code = 200
        def concurrent_poll(*args, **kwargs):
            MentorRun.objects.filter(pk=self.run.pk).update(status='failed')
            return {'status': 'canceled'}
        get.side_effect = concurrent_poll
        cancel_run(self.run)
        self.assertEqual(self.run.status, 'stopped')
