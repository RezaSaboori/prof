from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.views.decorators.http import require_POST


@login_required
@require_POST
def webhook_resume_uploaded(request):
    """Direct legacy callers to the durable dashboard submission endpoint."""
    return JsonResponse({'error': 'Send your resume from dashboard Home.'}, status=409)
