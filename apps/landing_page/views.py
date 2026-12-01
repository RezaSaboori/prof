from django.shortcuts import render

def home(request):
    from django.conf import settings
    if settings.PROF_REACT_FRONTEND:
        from apps.core.frontend import frontend_response
        return frontend_response(request, page='home')
    """Landing page home view."""
    return render(request, 'landing_page/home.html', {'show_main_nav': True})
