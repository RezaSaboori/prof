from django.shortcuts import render, redirect
from django.contrib.auth import logout
from django.contrib import messages


def login_view(request):
    from django.conf import settings
    if request.user.is_authenticated:
        return redirect('dashboard:index')
    if settings.PROF_REACT_FRONTEND:
        from apps.core.frontend import frontend_response
        return frontend_response(request, page='login')
    return render(request, 'authentication/login.html')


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
