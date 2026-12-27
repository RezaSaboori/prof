"""Persist resume intake and reconcile analysis independently of the browser."""
from datetime import timedelta
from uuid import uuid4

import requests
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.core.n8n import cloudflare_headers
from ..models import ResumeOnboarding
from .event_log import flush_event, queue_event
from .execution_binding import acknowledged_execution_id
from .mentor_tracking import api_get
from .webhook_dispatch import definitely_not_sent

ACTIVE = ('queued', 'dispatching', 'processing', 'uncertain', 'completing')
INTAKE_FLAGS = {'resume_analysis': False, 'resume_confirmation': False}
REVIEW_SECTIONS = ('personal', 'education', 'certifications', 'experience', 'skills')
MAX_ATTEMPTS = 3
POLL_DELAY = timedelta(seconds=5)
TERMINAL_GRACE = timedelta(seconds=15)
LEASE = timedelta(seconds=90)


def supabase(method, table, **kwargs):
    url = settings.SUPABASE_URL
    key = settings.SUPABASE_SERVICE_ROLE_KEY
    if not url or not key:
        raise requests.RequestException('Profile service unavailable')
    result = requests.request(
        method, f'{url.rstrip("/")}/rest/v1/{table}',
        headers={'apikey': key, 'Authorization': f'Bearer {key}',
                 'Prefer': 'return=representation'},
        timeout=(3, 8), allow_redirects=False, **kwargs,
    )
    result.raise_for_status()
    if not 200 <= result.status_code < 300:
        raise requests.RequestException('Profile service returned an unexpected response')
    return result.json()


def profile_for(user):
    rows = supabase('GET', 'user_info', params={
        'email': f'eq.{user.email}', 'select': 'id,resume_analysis,resume_confirmation', 'limit': 2,
    })
    if len(rows) > 1:
        raise ValueError('Multiple profiles for this account')
    return rows[0] if rows else {}


def flags(user):
    profile = profile_for(user)
    return {key: profile.get(key) is True for key in ('resume_analysis', 'resume_confirmation')}


class ReviewNotReady(ValueError):
    pass


@transaction.atomic
def confirm_section(user, section):
    run, _ = ResumeOnboarding.objects.select_for_update().get_or_create(user=user)
    try:
        profile = profile_for(user)
    except ValueError as exc:
        raise requests.RequestException('Profile review could not be verified') from exc
    if profile.get('resume_analysis') is not True:
        raise ReviewNotReady('Wait for resume analysis before confirming.')

    confirmed = profile.get('resume_confirmation') is True
    was_confirmed = confirmed
    if not confirmed and set(REVIEW_SECTIONS).issubset(run.reviewed_sections):
        run.reviewed_sections = []
    reviewed = [key for key in REVIEW_SECTIONS if key in run.reviewed_sections or key == section]
    ready = len(reviewed) == len(REVIEW_SECTIONS)
    if ready and not confirmed:
        if type(profile.get('id')) is not int:
            raise requests.RequestException('Profile review could not be verified')
        rows = supabase(
            'PATCH', 'user_info',
            params={'id': f'eq.{profile["id"]}', 'resume_analysis': 'eq.true'},
            json={'resume_confirmation': True},
        )
        if len(rows) != 1 or rows[0].get('resume_confirmation') is not True:
            raise requests.RequestException('Resume confirmation could not be verified')
        confirmed = True
    if confirmed:
        reviewed = list(REVIEW_SECTIONS)
    run.reviewed_sections = reviewed
    if confirmed and ready and not was_confirmed:
        run.confirmed_at = timezone.now()
        run.notice_seen_at = None
        run.content = ''
    run.save(update_fields=['reviewed_sections', 'confirmed_at', 'notice_seen_at', 'content'])
    return {'reviewed_sections': reviewed, 'resume_confirmation': confirmed}


@transaction.atomic
def status(user, run=None, *, profile_flags=None):
    if run is None:
        run = ResumeOnboarding.objects.select_for_update().filter(user=user).first()
    if profile_flags is None:
        try:
            profile_flags = flags(user)
        except requests.RequestException:
            if not run or run.phase not in (*ACTIVE, 'failed', 'cancelled'):
                raise
            profile_flags = INTAKE_FLAGS
    if run and profile_flags is not INTAKE_FLAGS:
        # A complete set marks a closed review, including external approvals.
        complete = set(REVIEW_SECTIONS).issubset(run.reviewed_sections)
        if profile_flags['resume_confirmation'] != complete:
            run.reviewed_sections = list(REVIEW_SECTIONS) if profile_flags['resume_confirmation'] else []
            run.save(update_fields=['reviewed_sections'])
    result = dict(profile_flags)
    submitted = run and run.draft_id and run.phase in (*ACTIVE, 'failed', 'cancelled')
    exhausted = run and run.phase == 'failed' and run.attempts >= MAX_ATTEMPTS
    result.update(
        reviewed_sections=run.reviewed_sections if run else [],
        phase=run.phase if run else 'idle',
        error='analysis_failed' if exhausted else (run.error if run else ''),
        retry_id=(str(run.draft_id) if run and run.phase == 'failed' and run.content
                  and not exhausted else None),
        draft=({'id': str(run.draft_id), 'filename': run.filename, 'size': run.file_size}
               if run and run.source == 'pdf' and (submitted or run.phase == 'draft')
               else None),
        submission=({'id': str(run.draft_id), 'source': run.source,
                     'text': run.content if run.source == 'write' else None}
                    if submitted else None),
        notice_pending=bool(result['resume_confirmation'] and run and run.confirmed_at
                            and not run.notice_seen_at),
    )
    return result


def save_original(run, profile):
    body = {'original_resume': run.content}
    if profile:
        rows = supabase('PATCH', 'user_info', params={'id': f'eq.{profile["id"]}'}, json=body)
    else:
        rows = supabase('POST', 'user_info', json={'email': run.user.email, **body})
    if len(rows) != 1 or type(rows[0].get('id')) is not int:
        raise ValueError('Profile write could not be verified')
    return rows[0]['id']


def send_to_gateway(payload):
    url = settings.N8N_PREPROCESSING_URL
    if not (url and settings.N8N_API_KEY and settings.N8N_RESUME_WORKFLOW_ID
            and settings.N8N_GATEWAY_SECRET_HEADER_VALUE and settings.RESUME_EXECUTION_TRACKING):
        return 'failed', 'send_failed', ''
    headers = cloudflare_headers(url)
    secret = settings.N8N_GATEWAY_SECRET_HEADER_VALUE
    if secret:
        headers[settings.N8N_GATEWAY_SECRET_HEADER_NAME] = secret
    try:
        response = requests.post(url, json=[payload], headers=headers, timeout=(5, 25),
                                 allow_redirects=False)
    except requests.RequestException as exc:
        return ('failed', 'send_failed', '') if definitely_not_sent(exc) else (
            'uncertain', 'delivery_unknown', '',
        )
    if 200 <= response.status_code < 300:
        try:
            execution_id = acknowledged_execution_id(
                response.json(), payload['run_id'], payload['user_id'], settings.N8N_RESUME_WORKFLOW_ID,
                event_id=payload['event_id'],
            )
        except ValueError:
            execution_id = None
        if execution_id:
            return 'processing', '', execution_id
    if response.status_code in (400, 401, 403, 404, 405, 422):
        return 'failed', 'send_failed', ''
    return 'uncertain', 'delivery_unknown', ''


def dispatch_attempt(run, now):
    event_id = run.analysis_event_id
    attempt = run.attempts
    if not event_id and attempt >= MAX_ATTEMPTS:
        return {'phase': 'failed', 'error': 'analysis_failed', 'next_check_at': None}
    try:
        profile = profile_for(run.user)
        if profile.get('resume_analysis') is True or profile.get('resume_confirmation') is True:
            return {'phase': 'review', 'next_check_at': None, 'content': ''}
        profile_id = run.profile_id if run.profile_id is not None else save_original(run, profile)
    except (requests.RequestException, ValueError, KeyError, TypeError):
        return {'phase': 'failed', 'error': 'save_failed', 'next_check_at': None}
    owned = ResumeOnboarding.objects.filter(pk=run.pk, phase='queued', lease_until=run.lease_until)
    if not event_id:
        with transaction.atomic():
            if run.profile_id is None:
                upload_event = queue_event(run.pk, profile_id, 'resume.upload', 'succeeded',
                                           details={'source': run.source})
                if not upload_event:
                    return {'next_check_at': now + POLL_DELAY}
            attempt += 1
            event_id = queue_event(run.pk, profile_id, 'resume.analysis', 'queued',
                                   details={'attempt': attempt})
            if not event_id:
                transaction.set_rollback(True)
                return {'next_check_at': now + POLL_DELAY}
            if not owned.update(profile_id=profile_id, attempts=attempt, analysis_event_id=event_id):
                transaction.set_rollback(True)
                return {}
    if settings.RESUME_EXECUTION_TRACKING and not flush_event(event_id):
        return {'next_check_at': now + POLL_DELAY}
    if not owned.update(phase='dispatching', next_check_at=now + LEASE, terminal_seen_at=None):
        return {}
    payload = {'user_id': profile_id, 'run_id': str(run.pk), 'event_id': str(event_id)}
    phase, error, execution_id = send_to_gateway(payload)
    if phase == 'failed' and attempt >= MAX_ATTEMPTS:
        error = 'analysis_failed'
    return {
        'phase': phase, 'error': error, 'analysis_execution_id': execution_id,
        'next_check_at': None if phase == 'failed' else timezone.now() + POLL_DELAY,
    }


def owned_terminal_execution(run):
    if not (settings.RESUME_EXECUTION_TRACKING and settings.N8N_API_KEY
            and settings.N8N_RESUME_WORKFLOW_ID and run.analysis_event_id):
        return False
    execution_id = run.analysis_execution_id
    if not execution_id:
        rows = supabase('GET', 'events', params={
            'event_id': f'eq.{run.analysis_event_id}', 'user_id': f'eq.{run.profile_id}',
            'select': 'execution_id', 'limit': 2,
        })
        execution_id = str(rows[0].get('execution_id', '')) if len(rows) == 1 else ''
    if not execution_id.isascii() or not execution_id.isdigit():
        return False
    execution = api_get(f'/executions/{execution_id}', includeData='true')
    if (str(execution.get('workflowId')) != settings.N8N_RESUME_WORKFLOW_ID
            or str(execution.get('id')) != execution_id
            or execution.get('status') not in ('success', 'error', 'crashed', 'canceled')):
        return False
    data = ((execution.get('data') or {}).get('resultData') or {}).get('runData', {})
    nodes = (execution.get('workflowData') or {}).get('nodes', [])
    for node in nodes:
        if node.get('type') != 'n8n-nodes-base.webhook':
            continue
        for step in data.get(node['name'], []):
            for branch in step.get('data', {}).get('main', []):
                for item in branch or []:
                    body = item.get('json', {}).get('body')
                    if (isinstance(body, list) and len(body) == 1 and isinstance(body[0], dict)
                            and ('run_id' not in body[0] or str(body[0]['run_id']) == str(run.pk))
                            and str(body[0].get('event_id')) == str(run.analysis_event_id)
                            and str(body[0].get('user_id', body[0].get('id'))) == str(run.profile_id)):
                        if execution['status'] == 'success':
                            for write in data.get('update_user_info', []):
                                for output in write.get('data', {}).get('main', []):
                                    if any(str(row.get('json', {}).get('id')) == str(run.profile_id)
                                           for row in output or []):
                                        return 'success'
                        return 'failed'
    return False


def check_analysis(run, now):
    next_check = {'next_check_at': now + POLL_DELAY}
    profile = profile_for(run.user)
    if profile.get('resume_analysis') is True or profile.get('resume_confirmation') is True:
        return {'phase': 'review', 'next_check_at': None, 'error': '', 'content': ''}
    terminal = owned_terminal_execution(run)
    if terminal == 'success':
        if profile.get('id') != run.profile_id:
            return next_check
        # Commit and cancellation serialize here. A cancelled lease cannot write the flag.
        committed = ResumeOnboarding.objects.filter(
            pk=run.pk, phase=run.phase, lease_until=run.lease_until,
        ).update(phase='completing')
        if not committed:
            return {}
        rows = supabase('PATCH', 'user_info', params={'id': f'eq.{run.profile_id}'},
                        json={'resume_analysis': True})
        if len(rows) == 1 and rows[0].get('resume_analysis') is True:
            return {'phase': 'review', 'next_check_at': None, 'error': '', 'content': ''}
        return next_check
    if not terminal:
        if run.phase == 'dispatching':
            return {**next_check, 'phase': 'uncertain', 'error': 'delivery_unknown'}
        return next_check
    if not run.terminal_seen_at:
        return {**next_check, 'terminal_seen_at': now}
    if now - run.terminal_seen_at < TERMINAL_GRACE:
        return next_check
    if run.attempts >= MAX_ATTEMPTS:
        return {'phase': 'failed', 'error': 'analysis_failed', 'next_check_at': None}
    return {'phase': 'queued', 'next_check_at': now, 'error': '', 'analysis_event_id': None,
            'analysis_execution_id': ''}


def reconcile_due():
    now = timezone.now()
    available = ResumeOnboarding.objects.filter(
        phase__in=ACTIVE, next_check_at__lte=now,
    ).filter(Q(lease_until__isnull=True) | Q(lease_until__lte=now))
    for pk in list(available.order_by('next_check_at').values_list('pk', flat=True)[:20]):
        lease = timezone.now() + LEASE
        if not available.filter(pk=pk).update(lease_until=lease):
            continue
        run = ResumeOnboarding.objects.select_related('user').get(pk=pk)
        changes = {}
        try:
            if run.phase == 'queued':
                changes = dispatch_attempt(run, timezone.now())
            else:
                changes = check_analysis(run, timezone.now())
        except (requests.RequestException, ValueError, KeyError, TypeError):
            changes = {'next_check_at': timezone.now() + POLL_DELAY}
        finally:
            claimed = ResumeOnboarding.objects.filter(pk=pk, lease_until=lease)
            execution_id = changes.get('analysis_execution_id')
            if execution_id:
                with transaction.atomic():
                    # The dispatch persisted its event before calling the webhook.
                    event_id, profile_id = claimed.values_list('analysis_event_id', 'profile_id').first() or (None, None)
                    if claimed.update(**changes, lease_until=None):
                        queue_event(pk, profile_id, 'resume.execution.bound', 'succeeded',
                                    service='n8n', execution_id=execution_id,
                                    details={'analysis_event_id': str(event_id)})
            else:
                claimed.update(**changes, lease_until=None)


def enqueue(run, *, retry=False):
    now = timezone.now()
    if not retry:
        run.attempts = 0
    run.analysis_event_id = None
    run.analysis_execution_id = ''
    run.terminal_seen_at = None
    run.error = ''
    run.phase = 'queued'
    run.next_check_at = now
    run.save()


def cancel_submission(run, submission_id):
    """Retire Django work and persist a correlated event in the same transaction."""
    if run.phase == 'cancelled' and run.cancelled_submission_id == submission_id:
        return True
    if run.draft_id != submission_id or run.phase not in (*ACTIVE, 'failed'):
        return False
    now = timezone.now()
    eligible = ResumeOnboarding.objects.filter(pk=run.pk, draft_id=submission_id,
                                                phase__in=(*ACTIVE, 'failed')).exclude(
        phase='completing', lease_until__gt=now,
    )
    changed = eligible.update(
        phase='cancelled', cancelled_submission_id=submission_id, draft_id=uuid4(),
        lease_until=None, next_check_at=None, terminal_seen_at=None,
        attempts=0, error='', profile_id=None, analysis_event_id=None, analysis_execution_id='',
    )
    if not changed:
        return False
    event_id = queue_event(run.pk, run.profile_id, 'resume.analysis.cancelled', 'cancelled',
                           details={'submission_id': str(submission_id),
                                    'analysis_event_id': str(run.analysis_event_id) if run.analysis_event_id else None,
                                    'django_user_id': run.user_id})
    if not event_id:
        raise requests.RequestException('Cancellation event could not be recorded')
    run.refresh_from_db()
    return True
