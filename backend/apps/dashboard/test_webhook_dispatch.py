from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch
import requests
from .services.webhook_dispatch import dispatch, DispatchNotSent
from urllib3.exceptions import MaxRetryError, NewConnectionError


class DispatchRetryTests(TestCase):
    @patch('apps.dashboard.services.webhook_dispatch.time.sleep')
    @patch('apps.dashboard.services.webhook_dispatch.record_event')
    @patch('apps.dashboard.services.webhook_dispatch.requests.post')
    def test_connection_timeout_retries_same_payload(self, post, event, sleep):
        post.side_effect = [requests.ConnectTimeout(), requests.ConnectTimeout(), 'accepted']
        payload = {'request_id': 'same-id', 'user_id': 7}
        self.assertEqual(dispatch(SimpleNamespace(), 'https://example.invalid', payload, {}), 'accepted')
        self.assertEqual(post.call_count, 3)
        self.assertTrue(all(call.kwargs['json'] == [payload] for call in post.call_args_list))

    @patch('apps.dashboard.services.webhook_dispatch.record_event')
    @patch('apps.dashboard.services.webhook_dispatch.requests.post', side_effect=requests.ReadTimeout())
    def test_ambiguous_response_never_replays_dispatch(self, post, event):
        with self.assertRaises(requests.ReadTimeout):
            dispatch(SimpleNamespace(), 'https://example.invalid', {}, {})
        post.assert_called_once()

    @patch('apps.dashboard.services.webhook_dispatch.time.sleep')
    @patch('apps.dashboard.services.webhook_dispatch.record_event')
    @patch('apps.dashboard.services.webhook_dispatch.requests.post')
    def test_exhausted_connection_refusal_is_definite_non_delivery(self, post, event, sleep):
        post.side_effect = requests.ConnectionError(MaxRetryError(None, '/webhook/search', NewConnectionError(None, 'refused')))
        with self.assertRaises(DispatchNotSent):
            dispatch(SimpleNamespace(), 'https://example.invalid', {}, {})
        self.assertEqual(post.call_count, 3)
        self.assertEqual(event.call_args.kwargs['details']['transport_reason'], 'NewConnectionError')

    @patch('apps.dashboard.services.webhook_dispatch.record_event')
    @patch('apps.dashboard.services.webhook_dispatch.requests.post', side_effect=requests.ConnectionError('reset after send'))
    def test_unknown_connection_failure_is_not_classified_as_not_sent(self, post, event):
        with self.assertRaises(requests.ConnectionError):
            dispatch(SimpleNamespace(), 'https://example.invalid', {}, {})
        post.assert_called_once()
