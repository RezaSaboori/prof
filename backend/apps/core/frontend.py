"""Django owns routes and sessions; Vite owns React presentation."""
import json
from pathlib import Path
from django.conf import settings
from django.contrib import messages
from django.core.exceptions import ImproperlyConfigured
from django.middleware.csrf import get_token
from django.shortcuts import render
from django.templatetags.static import static
from django.urls import reverse


def session_data(request):
    user = request.user
    return {
        'authenticated': user.is_authenticated,
        'user': {'id': user.pk, 'email': user.email,
                 'displayName': user.first_name or user.username} if user.is_authenticated else None,
        'urls': {'login': reverse('authentication:login'),
                 'google': reverse('social:begin', args=['google-oauth2']),
                 'logout': reverse('authentication:logout'), 'pin': reverse('core:pin')},
    }


def frontend_response(request, *, page='home', context=None):
    context = context or {}
    bootstrap = {**session_data(request), 'csrfToken': get_token(request), 'page': page,
                 'pin': {'error': context.get('error'), 'next': context.get('next', '/')},
                 'messages': [{'tone': m.tags, 'message': str(m)} for m in messages.get_messages(request)],
                 'showcase': settings.DEBUG}
    dev_url = settings.VITE_DEV_SERVER_URL.rstrip('/') if settings.DEBUG else ''
    scripts, styles = [], []
    loading_url = dev_url + '/src/assets/loading.svg' if dev_url and page != 'home' else ''
    if not dev_url:
        manifest_path = Path(settings.FRONTEND_DIST_DIR) / '.vite' / 'manifest.json'
        try:
            manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
            entry = manifest['index.html']
            loading_asset = manifest.get('src/assets/loading.svg')
            if loading_asset and page != 'home':
                loading_url = static('frontend/' + loading_asset['file'])
            seen = set()

            def visit(chunk):
                for dependency in chunk.get('imports', []):
                    if dependency not in seen:
                        seen.add(dependency)
                        visit(manifest[dependency])
                for css in chunk.get('css', []):
                    url = static('frontend/' + css)
                    if url not in styles:
                        styles.append(url)
            visit(entry)
            scripts.append(static('frontend/' + entry['file']))
        except (OSError, ValueError, KeyError) as exc:
            raise ImproperlyConfigured('React assets are missing. Run npm ci && npm run build in frontend/, or set VITE_DEV_SERVER_URL for development.') from exc
    titles = {'home': 'Prof - Your Autonomous Career Agent', 'dashboard': 'Dashboard – Prof',
              'profile': 'Profile – Prof', 'jobs': 'Jobs – Prof', 'pin': 'Enter Pin – Prof', 'login': 'Sign In – Prof'}
    response = render(request, 'frontend.html', {'bootstrap': bootstrap, 'dev_url': dev_url,
                      'scripts': scripts, 'styles': styles, 'loading_url': loading_url,
                      'title': titles.get(page, 'Prof'),
                      'favicon_url': dev_url + '/prof.svg' if dev_url else static('frontend/prof.svg')})
    response['Cache-Control'] = 'no-store'
    return response
