"""Route Start to Search for saved preferences, otherwise Mentor."""
import json
import logging
import re
from urllib.parse import urlsplit

import requests
from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.http import require_POST
from django.views.decorators.http import require_GET
from django.db import IntegrityError, transaction
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from .models import MentorRun
from .services.mentor_tracking import ACTIVE, SUPPORT, api_get, reconcile, serialize
from .services.search_preferences import PREFERENCE_LABELS, preference_keywords
from apps.core.n8n import cloudflare_headers

logger = logging.getLogger(__name__)


@require_POST
def start_mentor(request):
    return _start_job(request)


@require_POST
def start_custom(request):
    return _start_job(request, custom=True)


def _start_job(request, custom=False):
    run = None
    def error(message, status):
        if SUPPORT not in message:
            message += ' ' + SUPPORT
        if run:
            run.status = 'failed'
            run.message = message
            run.save(update_fields=['status', 'message'])
        return JsonResponse({'success': False, 'error': message, 'run': serialize(run)}, status=status)

    if not request.user.is_authenticated:
        return error('Your session has expired. Please sign in again.', 401)
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return error('Please provide a valid job count.', 400)
    input_url = ''
    if custom:
        input_url = data.get('input') if isinstance(data, dict) else None
        if not isinstance(input_url, str):
            return error('Please provide a LinkedIn job link.', 400)
        input_url = input_url.strip()
        try:
            URLValidator(schemes=['https', 'http'])(input_url)
            parsed = urlsplit(input_url)
            host = (parsed.hostname or '').lower()
            if (len(input_url) > 2048 or parsed.username or parsed.password
                    or parsed.port not in (None, 80, 443)
                    or not (host == 'linkedin.com' or host.endswith('.linkedin.com'))
                    or not re.fullmatch(r'/jobs/view/(?:[^/?#]*-)?\d+/?', parsed.path)):
                raise ValidationError('Invalid job URL')
        except (ValidationError, ValueError):
            return error('Please provide a valid LinkedIn job posting link.', 400)
    max_jobs = 1 if custom else data.get('max_jobs') if isinstance(data, dict) else None
    if type(max_jobs) is not int or not 1 <= max_jobs <= 2147483647:
        return error('Choose a whole number of jobs between 1 and 2147483647.', 400)
    if not request.user.email:
        return error('Your account needs an email address before starting a job search.', 409)
    existing = MentorRun.objects.filter(user=request.user, status__in=ACTIVE).first()
    if existing:
        if custom != (existing.mode == 'custom') or (custom and existing.input_url != input_url):
            return error('Another job request is already running. Stop it before submitting a new request.', 409)
        return JsonResponse({'success': True, 'run': serialize(reconcile(existing))})
    try:
        with transaction.atomic():
            run = MentorRun.objects.create(user=request.user, max_jobs=max_jobs,
                                           mode='custom' if custom else 'mentor', input_url=input_url)
    except IntegrityError:
        return error('Another job request is already running. Please refresh the page.', 409)
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        return error('Your profile service is unavailable. Please try again later.', 503)

    try:
        key = settings.SUPABASE_SERVICE_ROLE_KEY
        profile = requests.get(
            f'{settings.SUPABASE_URL}/rest/v1/user_info',
            params={'email': f'eq.{request.user.email}', 'select': 'id' if custom else ','.join(['id', *PREFERENCE_LABELS]), 'limit': 2},
            headers={'apikey': key, 'Authorization': f'Bearer {key}'},
            timeout=(5, 15),
        )
        profile.raise_for_status()
        rows = profile.json()
        if len(rows) != 1 or type(rows[0].get('id')) is not int:
            return error('We could not identify your profile. Please check your profile before starting a job search.', 409)
        user_id = rows[0]['id']
        keywords = {} if custom else preference_keywords(rows[0])
        run.mode = 'custom' if custom else 'search' if keywords else 'mentor'
        run.profile_id = user_id
        run.save(update_fields=['profile_id', 'mode'])
    except (requests.RequestException, ValueError, TypeError, KeyError):
        logger.warning('Mentor profile lookup failed for Django user %s', request.user.pk)
        return error('We could not load your profile. Please try again later.', 502)

    route = run.mode.upper()
    webhook_url = getattr(settings, f'N8N_GATEWAY_URL_{route}')
    if not webhook_url:
        return error('Job search is unavailable. Please try again later.', 503)
    # The webhook works without the optional execution-status API.
    if settings.N8N_API_KEY:
        workflow_id = settings.N8N_SEARCH_WORKFLOW_ID if run.mode in ('search', 'custom') else settings.N8N_MENTOR_WORKFLOW_ID
        try:
            workflow = api_get('/workflows/' + workflow_id)
            if not workflow.get('active'):
                return error('The job search workflow is unavailable.', 503)
        except (requests.RequestException, ValueError):
            return error('We could not connect to the job search service.', 503)
    headers = {**cloudflare_headers(webhook_url), 'Content-Type': 'application/json'}
    secret = getattr(settings, f'N8N_GATEWAY_SECRET_HEADER_VALUE_{route}')
    if secret:
        headers[getattr(settings, f'N8N_GATEWAY_SECRET_HEADER_NAME_{route}')] = secret
    payload = {'user_id': user_id, 'max_jobs': max_jobs, 'request_id': str(run.pk)}
    if custom:
        payload.pop('max_jobs')
        payload['input'] = input_url
    elif keywords:
        payload['keywords'] = keywords
    try:
        # Never retry a workflow start: a lost acknowledgement may still mean it ran.
        response = requests.post(
            webhook_url,
            json=[payload],
            headers=headers, timeout=(5, 30), allow_redirects=False,
        )
    except requests.RequestException:
        run.status = 'unknown'
        run.message = ('We could not confirm the start. We are checking its status. ' if settings.N8N_API_KEY
                       else 'We could not confirm whether the search started. Please check n8n before trying again. ') + SUPPORT
        run.save(update_fields=['status', 'message'])
        return JsonResponse({'success': True, 'run': serialize(run)}, status=202)
    if not 200 <= response.status_code < 300:
        logger.warning('Mentor start returned HTTP %s', response.status_code)
        return error('Job search did not confirm the start. Please try again later.', 502)
    try:
        acknowledgement = response.json()
    except ValueError:
        acknowledgement = None
    if isinstance(acknowledgement, dict) and (
        acknowledgement.get('success') is False or acknowledgement.get('error')
    ):
        return error('Job search could not start. Please try again later.', 502)
    # A reconciliation from another device may already have observed a terminal state.
    MentorRun.objects.filter(pk=run.pk, status='starting').update(
        status='running', message=("Your job link was accepted. We'll notify you when it's complete. You can close this window." if custom
                                  else 'We are seeking the proper jobs for you.' if settings.N8N_API_KEY
                                  else "We'll notify you when your job search is complete. You can close this window."))
    run.refresh_from_db()
    return JsonResponse({'success': True, 'run': serialize(run)})


@require_GET
def mentor_status(request):
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Please sign in again.'}, status=401)
    run = MentorRun.objects.filter(user=request.user).first()
    response = JsonResponse({'run': serialize(reconcile(run) if run else None)})
    response['Cache-Control'] = 'no-store'
    return response


@require_POST
def mentor_acknowledge(request):
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Please sign in again.'}, status=401)
    try:
        run_id = json.loads(request.body)['id']
        MentorRun.objects.filter(pk=run_id, user=request.user, status__in=['failed', 'completed']).update(acknowledged=True)
    except (ValueError, KeyError, TypeError, ValidationError):
        return JsonResponse({'error': 'Invalid request.'}, status=400)
    return JsonResponse({'success': True})


@require_POST
def mentor_stop(request):
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Please sign in again.'}, status=401)
    try:
        run_id = json.loads(request.body)['id']
        run = MentorRun.objects.filter(pk=run_id, user=request.user).first()
    except (ValueError, KeyError, TypeError, ValidationError):
        return JsonResponse({'error': 'Invalid request.'}, status=400)
    if not run:
        return JsonResponse({'error': 'Search request not found.'}, status=404)
    # Django-only stop: release this user's active request and persist dismissal.
    # TODO: Connect n8n execution cancellation here when its API is integrated.
    # This currently sends no cancellation to n8n; its workflow may keep running.
    MentorRun.objects.filter(pk=run.pk, status__in=ACTIVE).update(
        status='stopped', acknowledged=True, message='')
    run.refresh_from_db()
    return JsonResponse({'success': True, 'run': serialize(run)})
