"""Route Start to Search for saved preferences, otherwise Mentor."""
import json
import logging
import re
import uuid
from urllib.parse import urlsplit

import requests
from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.http import require_POST
from django.views.decorators.http import require_GET
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from .models import MentorRun
from .services.mentor_tracking import ACTIVE, SUPPORT, api_get, reconcile, serialize, cancel_run, CancellationUnconfirmed
from .services.search_preferences import PREFERENCE_LABELS, preference_keywords
from apps.core.n8n import cloudflare_headers
from .services import workflow_billing as billing
from .services.cancellation_notice import cancellation_message
from .services.event_log import record_event
from .services.workflow_correlation import validate_dispatch_workflow
from .services.webhook_dispatch import dispatch, DispatchNotSent, failure_details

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
            record_event(run, 'request', 'failed', details={'http_status': status})
            run.status = 'settling' if run.settlement_state not in ('legacy','settled') else 'failed'
            run.outcome = 'failed'
            run.message = message
            run.save(update_fields=['status', 'outcome', 'message'])
            if run.status == 'settling':
                reconcile(run, force=True)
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
    # Expire/reconcile an existing hold before admitting another request.
    existing = MentorRun.objects.filter(user=request.user, status__in=ACTIVE).first()
    if existing:
        existing = reconcile(existing)
        if existing.status not in ACTIVE:
            existing = None
    if existing:
        if custom != (existing.mode == 'custom') or (custom and existing.input_url != input_url):
            return error('Another job request is already running. Stop it before submitting a new request.', 409)
        return JsonResponse({'success': True, 'run': serialize(reconcile(existing))})
    if not billing.dispatch_available():
        return JsonResponse({'error': 'Processing is temporarily unavailable. Please try again shortly.',
                             'code': 'processing_unavailable'}, status=503)
    try:
        request_id = uuid.UUID(data['request_id']) if data.get('request_id') else uuid.uuid4()
    except (ValueError, TypeError, AttributeError):
        return error('Invalid request reference.', 400)
    previous = MentorRun.objects.filter(pk=request_id).first()
    if previous:
        if previous.user_id != request.user.pk or previous.max_jobs != max_jobs or previous.input_url != input_url:
            return error('This request reference has already been used.', 409)
        return JsonResponse({'success': True, 'run': serialize(reconcile(previous))})
    try:
        with transaction.atomic():
            run = MentorRun.objects.create(id=request_id, user=request.user, max_jobs=max_jobs,
                                           mode='custom' if custom else 'mentor', input_url=input_url)
    except IntegrityError:
        return error('Another job request is already running. Please refresh the page.', 409)
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        return error('Your profile service is unavailable. Please try again later.', 503)

    try:
        key = settings.SUPABASE_SERVICE_ROLE_KEY
        profile = requests.get(
            f'{settings.SUPABASE_URL}/rest/v1/user_info',
            params={'email': f'eq.{request.user.email}',
                    'select': ','.join(['id', 'resume_confirmation', *(() if custom else PREFERENCE_LABELS)]),
                    'limit': 2},
            headers={'apikey': key, 'Authorization': f'Bearer {key}'},
            timeout=(5, 15),
        )
        profile.raise_for_status()
        rows = profile.json()
        if len(rows) != 1 or type(rows[0].get('id')) is not int:
            return error('We could not identify your profile. Please check your profile before starting a job search.', 409)
        if rows[0].get('resume_confirmation') is not True:
            run.delete()
            return JsonResponse({'code': 'resume_confirmation_required',
                                 'error': 'Confirm your information before starting a job request.'}, status=409)
        user_id = rows[0]['id']
        keywords = {} if custom else preference_keywords(rows[0])
        # Both Find Jobs paths use the current document-producing engine. The
        # retired mentor engine remains readable for already-running requests.
        run.mode = 'custom' if custom else 'search'
        run.profile_id = user_id
        run.save(update_fields=['profile_id', 'mode'])
        record_event(run, 'profile.lookup', 'succeeded', service='supabase')
    except (requests.RequestException, ValueError, TypeError, KeyError):
        logger.warning('Mentor profile lookup failed for Django user %s', request.user.pk)
        return error('We could not load your profile. Please try again later.', 502)

    route = run.mode.upper()
    webhook_url = getattr(settings, f'N8N_GATEWAY_URL_{route}')
    if not webhook_url:
        return error('Job search is unavailable. Please try again later.', 503)
    # Check correlation on the published workflow before reserving any credit.
    if settings.N8N_API_KEY:
        workflow_id = settings.N8N_SEARCH_WORKFLOW_ID if run.mode in ('search', 'custom') else settings.N8N_MENTOR_WORKFLOW_ID
        try:
            workflow = api_get('/workflows/' + workflow_id)
            if not workflow.get('active'):
                return error('The job search workflow is unavailable.', 503)
            validate_dispatch_workflow(workflow, run.mode)
            record_event(run, 'workflow.verify', 'succeeded', service='n8n',
                         details={'workflow_id': workflow_id, 'version_id': workflow['versionId']})
        except (requests.RequestException, ValueError) as exc:
            record_event(run, 'workflow.verify', 'failed', service='n8n',
                         details={'error_code': 'correlation_invalid' if isinstance(exc, ValueError) else 'api_unavailable'})
            return error('We could not connect to the job search service.', 503)
    headers = {**cloudflare_headers(webhook_url), 'Content-Type': 'application/json'}
    secret = getattr(settings, f'N8N_GATEWAY_SECRET_HEADER_VALUE_{route}')
    if secret:
        headers[getattr(settings, f'N8N_GATEWAY_SECRET_HEADER_NAME_{route}')] = secret
    payload = {'user_id': user_id, 'max_jobs': max_jobs, 'request_id': str(run.pk)}
    if custom:
        payload.pop('max_jobs')
        payload['input'] = input_url
    else:
        payload['keywords'] = keywords or 'Find opportunities aligned with my resume, skills, and preferences.'
    try:
        billing.reserve(run)
    except billing.WalletRejected as exc:
        run.settlement_state = 'settled'
        run.save(update_fields=['settlement_state'])
        message = ('There isn’t enough available credit for this request. Add funds to continue.'
                   if exc.code == 'insufficient_funds' else 'Another request still holds reserved credit. Retry its status check.')
        response = error(message, 402 if exc.code == 'insufficient_funds' else 409)
        content = json.loads(response.content)
        content['code'] = exc.code
        return JsonResponse(content, status=response.status_code)
    except billing.WalletUnavailable:
        # A reservation timeout may have committed. Keep the lock; recovery uses
        # the same UUID and releases the reservation without dispatching work.
        run.status = 'unknown'
        run.message = 'Your wallet reservation could not be confirmed. Retry the status check.'
        run.save(update_fields=['status','message'])
        return JsonResponse({'run': serialize(run)}, status=202)
    attempted_at = timezone.now()
    if not MentorRun.objects.filter(pk=run.pk, status='starting', dispatch_attempted_at__isnull=True).update(
            dispatch_attempted_at=attempted_at):
        run.refresh_from_db()
        return JsonResponse({'success': True, 'run': serialize(reconcile(run, force=True))})
    run.dispatch_attempted_at = attempted_at
    record_event(run, 'webhook.dispatch', 'processing', service='n8n')
    try:
        # Only connection-establishment timeouts are retried. A lost
        # acknowledgement still requires reconciliation, never blind replay.
        response = dispatch(run, webhook_url, payload, headers)
    except DispatchNotSent:
        # All bounded attempts failed before a connection was established.
        # This is a definite non-start; settle the hold rather than leaving
        # the user in an uncertain processing state.
        return error('We could not start your request. Please try again.', 503)
    except requests.RequestException as exc:
        record_event(run, 'webhook.dispatch', 'unknown', service='n8n',
                     details={'error_code': 'response_lost', **failure_details(exc)})
        run.status = 'unknown'
        run.message = 'The start could not be confirmed. Retry the status check before starting another request.'
        run.save(update_fields=['status', 'message'])
        return JsonResponse({'success': True, 'run': serialize(run)}, status=202)
    if not 200 <= response.status_code < 300:
        record_event(run, 'webhook.dispatch', 'unknown', service='n8n', details={'http_status': response.status_code})
        logger.warning('Mentor start returned HTTP %s', response.status_code)
        # A proxy error can follow a successfully accepted dispatch.
        run.status = 'unknown'
        run.message = 'The start could not be confirmed. Retry the status check before starting another request.'
        run.save(update_fields=['status','message'])
        return JsonResponse({'success': True, 'run': serialize(run)}, status=202)
    try:
        acknowledgement = response.json()
    except ValueError:
        acknowledgement = None
    if isinstance(acknowledgement, dict) and (
        acknowledgement.get('success') is False or acknowledgement.get('error')
    ):
        return error('Job search could not start. Please try again later.', 502)
    from .services.execution_binding import bind_acknowledgement
    try:
        bound = bind_acknowledgement(run, acknowledgement)
    except ValueError:
        record_event(run, 'execution.bind', 'unknown', service='n8n', details={'error_code': 'ownership_mismatch'})
        MentorRun.objects.filter(pk=run.pk, status__in=('starting', 'running')).update(
            status='unknown', message='Your request started, but its tracking could not be verified. Please refresh.')
        run.refresh_from_db()
        return JsonResponse({'success': True, 'run': serialize(run)}, status=202)
    if not bound:
        record_event(run, 'execution.bind', 'unknown', service='n8n', details={'error_code': 'execution_id_missing'})
    # A reconciliation from another device may already have observed a terminal state.
    MentorRun.objects.filter(pk=run.pk, status='starting').update(
        status='running', message='Your request is processing. Your results will appear in Jobs.')
    run.refresh_from_db()
    record_event(run, 'webhook.dispatch', 'succeeded', service='n8n', details={'http_status': response.status_code})
    return JsonResponse({'success': True, 'run': serialize(run)})


@require_GET
def mentor_status(request):
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Please sign in again.'}, status=401)
    run = MentorRun.objects.filter(user=request.user).first()
    response = JsonResponse({'run': serialize(reconcile(run, force=request.GET.get('retry') == '1') if run else None)})
    response['Cache-Control'] = 'no-store'
    return response


@require_POST
def mentor_acknowledge(request):
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Please sign in again.'}, status=401)
    try:
        data = json.loads(request.body)
        run_id = data['id']
        run = MentorRun.objects.filter(pk=run_id, user=request.user).first()
        if not run:
            return JsonResponse({'error': 'Request not found.'}, status=404)
        if data.get('notice'):
            # Acknowledge only this cancellation attempt, never the request lock.
            if str(run.cancellation_attempt) != data['notice']:
                return JsonResponse({'error': 'This notice has changed. Please check the latest status.'}, status=409)
            run.cancellation_notice_ack = run.cancellation_attempt
            run.presentation_reset = True
            run.save(update_fields=['cancellation_notice_ack','presentation_reset'])
            if run.status in ('unknown', 'settling') and run.cancellation_error:
                from .services.failure_recovery import archive_unresolved
                run = archive_unresolved(run, 'user_dismissed_unresolved_cancellation')
        elif data.get('prepare_only') and run.status in ('completed','stopped','expired','failed'):
            run.presentation_reset = True
            run.save(update_fields=['presentation_reset'])
        elif run.status in ('failed','completed','stopped','expired'):
            # Completion is acknowledged separately after Jobs has loaded its IDs.
            if run.result_ids and run.status == 'completed':
                loaded = {str(value) for value in data.get('loaded_result_ids', [])}
                if not set(map(str,run.result_ids)).issubset(loaded):
                    return JsonResponse({'error': 'Load the saved results in Jobs first.'}, status=409)
            run.acknowledged = True
            run.presentation_reset = True
            run.save(update_fields=['acknowledged','presentation_reset'])
    except (ValueError, KeyError, TypeError, ValidationError):
        return JsonResponse({'error': 'Invalid request.'}, status=400)
    return JsonResponse({'success': True, 'run': serialize(run)})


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
    # Idempotency also prevents two browser tabs from sending competing stop POSTs.
    try:
        attempt = uuid.UUID(json.loads(request.body).get('attempt', str(uuid.uuid4())))
    except (ValueError, TypeError, AttributeError):
        return JsonResponse({'error': 'Invalid cancellation reference.'}, status=400)
    if run.cancellation_attempt == attempt:
        return _stop_response(run)
    from django.utils import timezone
    from datetime import timedelta
    if run.lease_until and run.lease_until > timezone.now():
        return JsonResponse({'error': 'The request is being checked. Please try again shortly.', 'code': 'check_in_progress', 'run': serialize(run)}, status=409)
    claimed = MentorRun.objects.filter(pk=run.pk, lease_until=run.lease_until).update(
        cancellation_attempt=attempt, cancellation_error='', lease_until=timezone.now()+timedelta(seconds=60))
    if not claimed:
        return JsonResponse({'error': 'The request is being checked. Please try again shortly.', 'code': 'check_in_progress'}, status=409)
    run.refresh_from_db()
    try:
        run = cancel_run(run)
    except CancellationUnconfirmed as exc:
        MentorRun.objects.filter(pk=run.pk, status__in=ACTIVE).update(cancellation_error=exc.code)
        run.refresh_from_db()
    finally:
        MentorRun.objects.filter(pk=run.pk, cancellation_attempt=attempt).update(lease_until=None)
    return _stop_response(run)


def _stop_response(run):
    failed = run.status in ('starting','running','unknown')
    code = (run.cancellation_error or 'not_confirmed') if failed else 'settlement_pending' if run.status == 'settling' else ''
    message = cancellation_message(run,code) if code else ''
    return JsonResponse({'success': not code, 'code': code, 'error': message if code else '', 'run': serialize(run)}, status=503 if code else 200)


def _profile_id(user):
    key = settings.SUPABASE_SERVICE_ROLE_KEY
    response = requests.get(settings.SUPABASE_URL.rstrip('/')+'/rest/v1/user_info',
        params={'email': f'eq.{user.email}', 'select': 'id', 'limit': 2},
        headers={'apikey': key,'Authorization': f'Bearer {key}'},timeout=(3,8))
    response.raise_for_status()
    rows = response.json()
    if len(rows) != 1:
        raise ValueError('Ambiguous profile')
    return rows[0]['id']


@require_GET
def mentor_quote(request):
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Please sign in again.'}, status=401)
    try:
        quantity = int(request.GET.get('quantity','1'))
        if not 1 <= quantity <= 2147483647:
            raise ValueError('Invalid quantity')
        quote = billing.wallet(_profile_id(request.user),'quote',p_mode=request.GET.get('mode','find'),p_quantity=quantity)
        quote['processing_available'] = billing.dispatch_available()
        response = JsonResponse(quote)
        response['Cache-Control'] = 'no-store'
        return response
    except (ValueError, requests.RequestException, billing.WalletUnavailable, billing.WalletRejected):
        return JsonResponse({'error': 'Your request price and wallet could not be verified. Please try again.'},status=503)


@require_POST
def mentor_stop_preview(request):
    if not request.user.is_authenticated:
        return JsonResponse({'error': 'Please sign in again.'}, status=401)
    try:
        run = MentorRun.objects.get(pk=json.loads(request.body)['id'], user=request.user)
        receipt = (billing.wallet(run.profile_id,'inspect',p_request_id=str(run.pk))
                   if run.settlement_state != 'legacy' else None)
        response = JsonResponse({'run':serialize(run),'preview': receipt})
        response['Cache-Control'] = 'no-store'
        return response
    except (MentorRun.DoesNotExist, ValueError, KeyError, TypeError, ValidationError):
        return JsonResponse({'error':'Request not found.'},status=404)
    except (billing.WalletUnavailable, billing.WalletRejected):
        return JsonResponse({'error':'The reserved amount could not be verified. Retry before confirming cancellation.'},status=503)
