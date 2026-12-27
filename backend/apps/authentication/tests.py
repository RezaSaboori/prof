from types import SimpleNamespace
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings
from django.urls import reverse


@override_settings(SOCIAL_AUTH_GOOGLE_OAUTH2_KEY='fixture-client')
class GoogleSignInTests(TestCase):
    def test_google_sign_in_applies_remember_preference_on_success(self):
        user = get_user_model().objects.create_user(username='google-user')
        user.social_user = SimpleNamespace(provider='google-oauth2')
        begin = reverse('social:begin', args=['google-oauth2'])
        callback = reverse('social:complete', args=['google-oauth2'])

        for remember, is_new in [('0', False), ('1', True), (None, False)]:
            with self.subTest(remember=remember, is_new=is_new):
                client = Client()
                session = client.session
                session['site_pin_verified'] = True
                session.save()
                start = client.get(begin, {'remember': remember} if remember is not None else {})
                self.assertEqual(start.status_code, 302)
                self.assertEqual(client.session['remember'], remember)
                self.assertFalse(client.session.get_expire_at_browser_close())

                user.is_new = is_new
                with patch('social_core.backends.google.GoogleOAuth2.auth_complete', return_value=user):
                    response = client.get(callback)
                self.assertRedirects(response, '/dashboard/', fetch_redirect_response=False)
                self.assertEqual(client.session['_auth_user_id'], str(user.pk))
                self.assertTrue(client.session['site_pin_verified'])
                self.assertNotIn('remember', client.session)
                cookie = response.cookies[settings.SESSION_COOKIE_NAME]
                self.assertEqual(cookie['max-age'], '' if remember == '0' else settings.SESSION_COOKIE_AGE)
