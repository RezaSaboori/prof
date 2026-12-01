from unittest.mock import Mock, patch

import requests
from django.test import SimpleTestCase, override_settings

from .n8n import cloudflare_headers
from .webhook_client import WebhookClient, WebhookConfig
from apps.dashboard.services.mentor_tracking import api_get


@override_settings(N8N_API_URL='https://n8n.example/api/v1', N8N_API_KEY='api-key',
                   N8N_CF_ACCESS_CLIENT_ID='client-id', N8N_CF_ACCESS_CLIENT_SECRET='client-secret')
class N8nAuthenticationTests(SimpleTestCase):
    def test_cloudflare_token_only_goes_to_configured_https_origin(self):
        self.assertEqual(cloudflare_headers('https://n8n.example/webhook/search'), {
            'CF-Access-Client-Id': 'client-id', 'CF-Access-Client-Secret': 'client-secret',
        })
        for url in ('https://supabase.example', 'https://n8n.example.evil.test',
                    'http://n8n.example/webhook/search', 'https://n8n.example:8443/webhook/search'):
            self.assertEqual(cloudflare_headers(url), {})

    @patch('apps.dashboard.services.mentor_tracking.requests.get')
    def test_api_uses_both_credentials_without_redirects(self, get):
        get.return_value = Mock(status_code=200)
        get.return_value.json.return_value = {'data': []}
        self.assertEqual(api_get('/executions', limit=1), {'data': []})
        headers = get.call_args.kwargs['headers']
        self.assertEqual(headers['X-N8N-API-KEY'], 'api-key')
        self.assertEqual(headers['CF-Access-Client-Secret'], 'client-secret')
        self.assertFalse(get.call_args.kwargs['allow_redirects'])
        get.return_value.status_code = 302
        with self.assertRaises(requests.RequestException):
            api_get('/executions')

    def test_generic_n8n_webhook_has_cloudflare_token_but_no_api_key(self):
        client = WebhookClient(WebhookConfig('https://n8n.example/webhook/resume', 'Workflow-Secret', 'secret'))
        with patch.object(client._session, 'post', return_value=Mock(status_code=200)) as post:
            self.assertTrue(client.send([{'input': 'test'}]).success)
            self.assertEqual(post.call_args.kwargs['headers']['CF-Access-Client-Id'], 'client-id')
            self.assertNotIn('X-N8N-API-KEY', post.call_args.kwargs['headers'])
            self.assertFalse(post.call_args.kwargs['allow_redirects'])
