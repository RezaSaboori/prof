"""Server-only authentication shared by n8n API and webhook requests."""
from urllib.parse import urlsplit

from django.conf import settings


def cloudflare_headers(url):
    # Never attach the service token to other services (for example Supabase),
    # or to an HTTP endpoint. Callers must also disable redirects.
    target = urlsplit(url)
    api = urlsplit(settings.N8N_API_URL)
    if (target.scheme != 'https' or target.netloc.lower() != api.netloc.lower()
            or not settings.N8N_CF_ACCESS_CLIENT_ID
            or not settings.N8N_CF_ACCESS_CLIENT_SECRET):
        return {}
    return {
        'CF-Access-Client-Id': settings.N8N_CF_ACCESS_CLIENT_ID,
        'CF-Access-Client-Secret': settings.N8N_CF_ACCESS_CLIENT_SECRET,
    }
