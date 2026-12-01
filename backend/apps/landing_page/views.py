from apps.core.frontend import frontend_response


def home(request):
    return frontend_response(request, page='home')
