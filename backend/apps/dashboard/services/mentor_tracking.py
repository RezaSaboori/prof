"""Reconcile durable requests with n8n; never infer success from webhook HTTP 200."""
import time
import requests
from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from datetime import timedelta
from apps.core.n8n import cloudflare_headers
from .cancellation_notice import cancellation_message
from .event_log import record_event

PROCESSING = ('starting', 'running', 'unknown')
ACTIVE = (*PROCESSING, 'settling')
SUPPORT = 'Please contact support.'


def api_get(path, _deadline=None, **params):
    """Retry only idempotent status reads, never workflow starts."""
    url = settings.N8N_API_URL.rstrip('/') + path
    attempts = 3 if path.startswith('/executions') else 1
    for attempt in range(attempts):
        remaining = (_deadline - time.monotonic()) if _deadline is not None else 18
        if remaining <= 0:
            raise requests.Timeout('Status lookup budget exhausted')
        try:
            workflow_read = path.startswith('/workflows/')
            response = requests.get(
                url, headers={**cloudflare_headers(url), 'X-N8N-API-KEY': settings.N8N_API_KEY},
                params=params, timeout=(min(5 if workflow_read else 2, remaining / 2),
                                        min(10 if workflow_read else 4, remaining / 2)), allow_redirects=False)
            response.raise_for_status()
            if not 200 <= response.status_code < 300:
                raise requests.RequestException('Unsuccessful status response')
            data = response.json()
            if not isinstance(data, dict):
                raise ValueError('Invalid status response')
            return data
        except (requests.RequestException, ValueError) as error:
            response = getattr(error, 'response', None)
            code = response.status_code if response is not None else None
            transient = code is None or code in (404, 408, 429, 500, 502, 503, 504)
            if not transient or attempt == attempts - 1:
                raise
            delay = 0.2 * (2 ** attempt)
            if _deadline is not None and time.monotonic() + delay >= _deadline:
                raise
            time.sleep(delay)


def serialize(run):
    if not run:
        return {'status': 'idle'}
    return {'id': str(run.pk), 'status': run.status, 'message': run.message,
            'mode': run.mode,
            'input_url': run.input_url,
            'acknowledged': run.acknowledged, 'supabase_saved': run.supabase_saved,
            'presentation_reset': run.presentation_reset,
            'result_ids': run.result_ids, 'result_count': len(run.result_ids),
            'settlement_state': run.settlement_state,
            'reserved_cents': run.reserved_cents, 'captured_cents': run.captured_cents,
            'released_cents': run.released_cents,
            'expires_at': run.expires_at.isoformat() if run.expires_at else None,
            'cancellation_attempt': str(run.cancellation_attempt) if run.cancellation_attempt else None,
            'cancellation_error': run.cancellation_error,
            'cancellation_message': cancellation_message(run,run.cancellation_error) if run.cancellation_error else '',
            'cancellation_notice_ack': str(run.cancellation_notice_ack) if run.cancellation_notice_ack else None}


def webhook_matches(execution, run):
    nodes = (execution.get('workflowData') or {}).get('nodes', [])
    triggers = {n['name'] for n in nodes if n.get('type') == 'n8n-nodes-base.webhook'}
    results = ((execution.get('data') or {}).get('resultData') or {}).get('runData', {})
    for name in triggers:
        for step in results.get(name, []):
            for branch in step.get('data', {}).get('main', []):
                for item in branch or []:
                    body = item.get('json', {}).get('body', [])
                    if (isinstance(body, list) and body and isinstance(body[0], dict)
                            and str(body[0].get('run_id', body[0].get('request_id'))) == str(run.pk)):
                        return str(body[0].get('user_id')) == str(run.profile_id)
    return False


def verify_saved(execution, run):
    """Read back IDs produced by executed Supabase write nodes in this execution."""
    results = execution.get('data', {}).get('resultData', {}).get('runData', {})
    verified = False
    key = settings.SUPABASE_SERVICE_ROLE_KEY
    for node in execution.get('workflowData', {}).get('nodes', []):
        params = node.get('parameters', {})
        if node.get('type') != 'n8n-nodes-base.supabase' or params.get('operation', 'create') not in ('create', 'update'):
            continue
        table = params.get('tableId')
        if table not in ('search_history', 'jobs_processed'):
            continue
        for step in results.get(node['name'], []):
            for branch in step.get('data', {}).get('main', []):
                for item in branch or []:
                    written = item.get('json', {})
                    row_id = written.get('id')
                    if row_id is None:
                        continue
                    response = requests.get(
                        f'{settings.SUPABASE_URL}/rest/v1/{table}',
                        params={'id': f'eq.{row_id}', 'user_id': f'eq.{run.profile_id}', 'select': '*', 'limit': 1},
                        headers={'apikey': key, 'Authorization': f'Bearer {key}'}, timeout=(5, 15),
                    )
                    response.raise_for_status()
                    rows = response.json()
                    if not rows:
                        return False
                    fields = set(written) - {'id', 'user_id', 'created_at'}
                    if fields and all(rows[0].get(field) == written[field] for field in fields):
                        verified = True
                    else:
                        return False
    return True if verified else None


def _reconcile(run, force=False):
    if run.status not in PROCESSING:
        return run
    if not settings.N8N_API_KEY:
        type(run).objects.filter(pk=run.pk, status__in=PROCESSING).update(
            status='unknown', message='We cannot check progress right now. Please reload.')
        run.refresh_from_db()
        return run
    now = timezone.now()
    if not force and run.checked_at and now - run.checked_at < timedelta(seconds=5):
        return run
    # Claim this check across tabs/devices without holding a transaction during network I/O.
    if not type(run).objects.filter(pk=run.pk, checked_at=run.checked_at, status__in=PROCESSING).update(checked_at=now):
        run.refresh_from_db()
        return run
    run.checked_at = now
    deadline = time.monotonic() + 12
    def fetch(path, **params):
        return api_get(path, _deadline=deadline, **params)
    try:
        execution = None
        if run.execution_id:
            execution = fetch('/executions/' + run.execution_id, includeData='true')
        else:
            from .execution_binding import expected_workflow
            seen = set()
            # Default history omits in-flight executions on the deployed n8n.
            for execution_status in ('running', 'waiting', None):
                cursor = None
                for _ in range(10):
                    params = {'workflowId': expected_workflow(run), 'limit': 100}
                    if execution_status:
                        params['status'] = execution_status
                    if cursor:
                        params['cursor'] = cursor
                    page = fetch('/executions', **params)
                    for candidate in page.get('data', []):
                        execution_id = str(candidate['id'])
                        if execution_id in seen:
                            continue
                        seen.add(execution_id)
                        started = parse_datetime(candidate.get('startedAt') or '')
                        if started and timezone.is_aware(started) and started < run.created_at - timedelta(seconds=30):
                            continue
                        if not candidate.get('data') or not candidate.get('workflowData'):
                            candidate = fetch('/executions/' + execution_id, includeData='true')
                        if webhook_matches(candidate, run):
                            execution = candidate
                            run.execution_id = execution_id
                            break
                    cursor = page.get('nextCursor')
                    if execution or not cursor:
                        break
                if execution:
                    break
        if execution:
            status = execution.get('status')
            if status == 'canceled':
                run.status = 'stopped'
                run.message = 'Your request was stopped.'
            elif status in ('error', 'crashed'):
                run.status = 'failed'
                run.message = 'The job search stopped because of a workflow error. ' + SUPPORT
            elif status == 'success':
                # Execution success is independent of the save-verification service.
                try:
                    run.supabase_saved = None if run.settlement_state != 'legacy' else verify_saved(execution, run)
                except (requests.RequestException, ValueError, KeyError, TypeError):
                    run.supabase_saved = None
                run.status = 'completed'
                run.message = ('Your job search completed and its results were saved.' if run.supabase_saved
                               else 'The workflow completed, but saved job results could not be confirmed. ' + SUPPORT)
            else:
                run.status = 'running'
                run.message = 'Your job is being processed.' if run.mode == 'custom' else 'Finding jobs that match your preferences.'
        elif now - run.created_at > timedelta(minutes=2):
            run.status = 'unknown'
            run.message = 'We cannot check progress right now. Please reload.'
    except (requests.RequestException, ValueError, KeyError, TypeError):
        # An unavailable status API is not evidence that the execution failed.
        run.status = 'unknown'
        run.message = 'We cannot check progress right now. Please reload.'
    outcome = ''
    if run.status in ('completed', 'failed', 'stopped') and run.settlement_state != 'legacy':
        outcome = run.status
        run.status = 'settling'
    type(run).objects.filter(pk=run.pk, checked_at=now, status__in=PROCESSING).update(
        status=run.status, outcome=outcome, message=run.message, execution_id=run.execution_id, supabase_saved=run.supabase_saved,
        cancellation_error='' if outcome or run.status not in ACTIVE else run.cancellation_error)
    run.refresh_from_db()
    return run


def reconcile(run, force=False):
    from .failure_recovery import archive_unresolved, finish_recovery
    if run.status == 'recovering':
        return finish_recovery(run)
    before = (run.status, run.execution_id, run.settlement_state, run.supabase_saved)
    result = _reconcile_run(run, force)
    if (result.status == 'unknown' and not result.execution_id
            and timezone.now() - result.created_at > timedelta(minutes=5)):
        return archive_unresolved(result, 'execution_unlocated_after_recovery_window')
    after = (result.status, result.execution_id, result.settlement_state, result.supabase_saved)
    if before != after:
        status = ('succeeded' if result.status == 'completed' else
                  'failed' if result.status in ('failed', 'expired') else
                  'cancelled' if result.status == 'stopped' else
                  'unknown' if result.status == 'unknown' else 'processing')
        record_event(result, 'execution.check', status, service='n8n',
                     details={'run_status': result.status, 'settlement_state': result.settlement_state,
                              'results_verified': result.supabase_saved})
    return result


def _reconcile_run(run, force=False):
    from .workflow_billing import expire, settle, WalletUnavailable, WalletRejected
    try:
        run = expire(run)
        if run.status == 'settling':
            settle(run)
            if run.settlement_state == 'settled':
                type(run).objects.filter(pk=run.pk, status='settling').update(status=run.outcome or 'failed')
                run.refresh_from_db()
            return run
        if (run.status in ('starting','unknown') and run.settlement_state in ('reserved','reserving')
                and not run.dispatch_attempted_at and timezone.now()-run.created_at > timedelta(minutes=2)):
            run.status = 'settling'
            run.outcome = 'failed'
            run.message = 'Your request did not start. Unused reserved credit will be released.'
            run.save(update_fields=['status','outcome','message'])
            return _reconcile_run(run, force=True)
        run = _reconcile(run, force)
        if run.status == 'settling':
            return _reconcile_run(run, force=True)
    except (WalletUnavailable, WalletRejected):
        # Financial uncertainty retains the request lock and is recovered by the worker.
        run.refresh_from_db()
    return run


class CancellationUnconfirmed(Exception):
    def __init__(self, code='service_unavailable'):
        self.code = code
        super().__init__(code)


def cancel_run(run):
    """Cancel one owner-scoped execution and verify its terminal status."""
    from .workflow_billing import expire, WalletUnavailable, WalletRejected
    try:
        run = expire(run)
    except (WalletUnavailable, WalletRejected) as exc:
        raise CancellationUnconfirmed('settlement_pending') from exc
    if run.status == 'settling':
        return reconcile(run, force=True)
    if run.status not in ACTIVE:
        return run
    record_event(run, 'cancel', 'processing', service='n8n')
    # Atomically fence off a new, undispatched request. Missing diagnostic
    # records are never used as proof: the durable dispatch marker is the gate.
    if run.settlement_state != 'legacy' and not run.execution_id:
        claimed = type(run).objects.filter(pk=run.pk, status__in=PROCESSING,
                    dispatch_attempted_at__isnull=True).update(
                        status='settling', outcome='stopped', message='Your request was stopped.')
        if claimed:
            run.refresh_from_db()
            result = reconcile(run, force=True)
            record_event(result, 'cancel.local', 'cancelled')
            return result
    if not run.execution_id:
        if run.dispatch_attempted_at:
            from .event_log import execution_hint
            hint = execution_hint(run)
            if hint:
                try:
                    candidate = api_get('/executions/' + hint, includeData='true')
                    if webhook_matches(candidate, run):
                        type(run).objects.filter(pk=run.pk, execution_id='').update(execution_id=hint)
                        run.refresh_from_db()
                except (requests.RequestException, ValueError, KeyError, TypeError):
                    pass
        run = reconcile(run, force=True)
    if run.status not in ACTIVE:
        return run
    try:
        if not settings.N8N_API_KEY or not run.execution_id:
            raise CancellationUnconfirmed('execution_not_found')
        url = settings.N8N_API_URL.rstrip('/') + '/executions/' + run.execution_id + '/stop'
        # Cancellation is not retried automatically: an acknowledgement may be lost.
        try:
            response = requests.post(url, headers={**cloudflare_headers(url), 'X-N8N-API-KEY': settings.N8N_API_KEY}, timeout=(2, 8), allow_redirects=False)
            response.raise_for_status()
            if not 200 <= response.status_code < 300:
                raise requests.RequestException('Cancellation rejected')
        except requests.RequestException as failure:
            code = failure.response.status_code if failure.response is not None else None
            stop_code = ('service_auth' if code in (401,403) else
                         'stop_unsupported' if code in (404,405) else 'service_unavailable')
        else:
            stop_code = 'not_confirmed'
        execution = api_get('/executions/' + run.execution_id, includeData='true')
        if execution.get('status') == 'canceled':
            record_event(run, 'cancel.remote', 'cancelled', service='n8n')
            type(run).objects.filter(pk=run.pk, status__in=(*PROCESSING, 'failed') if run.settlement_state == 'legacy' else PROCESSING).update(
                status='stopped' if run.settlement_state == 'legacy' else 'settling', outcome='stopped',
                acknowledged=run.settlement_state == 'legacy', cancellation_error='',
                message='Your request was stopped.')
            run.refresh_from_db()
            return reconcile(run, force=True)
        if execution.get('status') in ('success', 'error', 'crashed'):
            return reconcile(run, force=True)
        raise CancellationUnconfirmed(stop_code)
    except (requests.RequestException, ValueError, KeyError, TypeError, CancellationUnconfirmed) as error:
        response = getattr(error, 'response', None)
        status_code = response.status_code if response is not None else None
        code = error.code if isinstance(error, CancellationUnconfirmed) else 'service_auth' if status_code in (401,403) else 'service_unavailable'
        record_event(run, 'cancel.remote', 'unknown', service='n8n', details={'error_code': code})
        type(run).objects.filter(pk=run.pk, status__in=('starting','running','unknown')).update(
            status='unknown', cancellation_error=code, message=cancellation_message(run, code))
        run.refresh_from_db()
        # A concurrent completion/settlement always wins over cancellation uncertainty.
        if run.status not in ('starting','running','unknown'):
            return reconcile(run, force=True)
        raise CancellationUnconfirmed(code) from error
