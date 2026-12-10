from social_django.strategy import DjangoStrategy


class ProfSocialStrategy(DjangoStrategy):
    def setting(self, name, default=None, backend=None):
        if (
            name == 'MAX_SESSION_LENGTH'
            and backend is not None
            and backend.name == 'google-oauth2'
            and self.session_pop('remember') == '0'
        ):
            # Django treats a zero expiry as a browser-session cookie.
            return 0
        return super().setting(name, default=default, backend=backend)
