from django.conf import settings
from django.shortcuts import redirect
from .frontend import frontend_response
from django.utils.http import url_has_allowed_host_and_scheme


def home(request):
    """Home view for the core app."""
    return frontend_response(request, page='home')


def pin_view(request):
    if request.session.get('site_pin_verified'):
        next_url = request.GET.get('next') or '/'
        if _safe_next(request, next_url):
            return redirect(next_url)
        return redirect('landing_page:home')

    error = None
    next_url = request.GET.get('next', '/')

    if request.method == 'POST':
        next_url = request.POST.get('next') or '/'
        submitted = (request.POST.get('pin') or '').strip()
        if submitted == str(settings.SITE_PIN):
            request.session['site_pin_verified'] = True
            if _safe_next(request, next_url):
                return redirect(next_url)
            return redirect('landing_page:home')
        error = 'Invalid pin code. Please try again.'

    if not _safe_next(request, next_url):
        next_url = '/'
    return frontend_response(request, page='pin', context={'error': error, 'next': next_url})


def component_showcase(request):
    from django.http import Http404
    if not settings.DEBUG:
        raise Http404
    from .frontend import frontend_response
    return frontend_response(request, page='showcase')


def _safe_next(request, value):
    return value.startswith('/') and url_has_allowed_host_and_scheme(value, allowed_hosts={request.get_host()}, require_https=request.is_secure())
