import json
import tempfile
from pathlib import Path
from unittest.mock import patch
from django.contrib.auth.models import User
from django.core.exceptions import ImproperlyConfigured
from django.test import Client, TestCase, override_settings


@override_settings(VITE_DEV_SERVER_URL='http://127.0.0.1:5183', DEBUG=True)
class FrontendTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='frontend', email='frontend@example.com', password='test-password')
        session = self.client.session
        session['site_pin_verified'] = True
        session.save()

    def test_shell_bootstrap_escapes_user_content(self):
        self.user.first_name = '</script><script>alert(1)</script>'
        self.user.save()
        self.client.force_login(self.user)
        response = self.client.get('/dashboard/')
        self.assertTemplateUsed(response, 'frontend.html')
        self.assertContains(response, 'prof-bootstrap')
        self.assertContains(response, 'href="http://127.0.0.1:5183/src/assets/loading.svg" crossorigin fetchpriority="high"')
        self.assertNotContains(response, '</script><script>alert(1)</script>')
        self.assertContains(response, '\\u003C/script\\u003E')
        self.assertEqual(response['Cache-Control'], 'no-store')

    def test_api_authentication_and_pin_failures_are_json(self):
        response = self.client.get('/dashboard/api/jobs/')
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()['code'], 'authentication_required')
        fresh = Client()
        response = fresh.get('/dashboard/api/jobs/')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()['code'], 'pin_required')
        self.assertRedirects(fresh.get('/dashboard/'), '/pin/?next=%2Fdashboard%2F', fetch_redirect_response=False)

    def test_session_api_and_methods(self):
        self.assertFalse(self.client.get('/auth/api/session/').json()['authenticated'])
        self.client.force_login(self.user)
        data = self.client.get('/auth/api/session/').json()
        self.assertTrue(data['authenticated'])
        self.assertEqual(data['user']['id'], self.user.pk)
        self.assertEqual(self.client.post('/auth/api/session/').status_code, 405)

    @patch('apps.dashboard.services.job_list.list_jobs', return_value=[{'id': 42, 'title': 'Engineer'}])
    def test_jobs_api_uses_authenticated_user(self, service):
        self.client.force_login(self.user)
        response = self.client.get('/dashboard/api/jobs/')
        self.assertEqual(response.json(), {'jobs': [{'id': 42, 'title': 'Engineer'}]})
        self.assertEqual(service.call_args.args[0].pk, self.user.pk)
        self.assertEqual(self.client.post('/dashboard/api/jobs/').status_code, 405)

    def test_csrf_is_required_on_writes(self):
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.user)
        session = client.session; session['site_pin_verified'] = True; session.save()
        self.assertEqual(client.post('/dashboard/api/user-info/save/', '{}', content_type='application/json').status_code, 403)

    def test_routes_and_unknown_paths(self):
        self.client.force_login(self.user)
        for path in ['/', '/dashboard/', '/dashboard/profile/', '/dashboard/jobs/']:
            self.assertTemplateUsed(self.client.get(path), 'frontend.html')
        self.assertEqual(self.client.get('/does-not-exist/').status_code, 404)

    @override_settings(SITE_PIN='fixture-pin')
    def test_pin_rejects_external_and_backslash_return_urls(self):
        for destination in ('//example.org/', '/\\example.org/'):
            client = Client()
            response = client.post('/pin/', {'pin': 'fixture-pin', 'next': destination})
            self.assertRedirects(response, '/', fetch_redirect_response=False)

    @override_settings(VITE_DEV_SERVER_URL='', DEBUG=False)
    def test_production_manifest_and_missing_assets(self):
        with tempfile.TemporaryDirectory() as directory:
            with override_settings(FRONTEND_DIST_DIR=Path(directory)):
                with self.assertRaises(ImproperlyConfigured): self.client.get('/')
                (Path(directory) / '.vite').mkdir()
                (Path(directory) / '.vite/manifest.json').write_text(json.dumps({
                    'index.html': {'file': 'assets/app.js', 'css': ['assets/app.css']},
                    'src/assets/loading.svg': {'file': 'assets/loading-hash.svg'},
                }))
                response = self.client.get('/')
                self.assertContains(response, '/static/frontend/assets/app.js')
                self.assertContains(response, '/static/frontend/assets/app.css')
                self.assertNotContains(response, 'loading-hash.svg')
                self.assertNotContains(response, '@vite/client')
                self.client.force_login(self.user)
                self.assertContains(self.client.get('/dashboard/'), 'href="/static/frontend/assets/loading-hash.svg" crossorigin fetchpriority="high"')
