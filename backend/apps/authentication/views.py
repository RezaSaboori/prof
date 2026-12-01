from django.shortcuts import redirect
from apps.core.frontend import frontend_response
from django.contrib.auth import logout
from django.contrib import messages


def login_view(request):
    if request.user.is_authenticated:
        return redirect('dashboard:index')
    return frontend_response(request, page='login')


def logout_view(request):
    logout(request)
    messages.info(request, 'You have been signed out.')
    return redirect('landing_page:home')


from django.views.decorators.http import require_GET
from django.views.decorators.csrf import ensure_csrf_cookie

@require_GET
@ensure_csrf_cookie
def api_session(request):
    from apps.core.frontend import session_data
    from django.http import JsonResponse
    response = JsonResponse(session_data(request))
    response['Cache-Control'] = 'no-store'
    return response
