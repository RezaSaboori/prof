"""Reconcile durable requests with n8n; never infer success from webhook HTTP 200."""
import requests
from django.conf import settings
from django.utils import timezone
from datetime import timedelta
from apps.core.n8n import cloudflare_headers

ACTIVE = ('starting', 'running', 'unknown')
SUPPORT = 'Please contact support.'


def api_get(path, **params):
    url = settings.N8N_API_URL.rstrip('/') + path
    response = requests.get(
        url,
        headers={**cloudflare_headers(url), 'X-N8N-API-KEY': settings.N8N_API_KEY}, params=params,
        timeout=(5, 15), allow_redirects=False,
    )
    response.raise_for_status()
    if not 200 <= response.status_code < 300:
        raise requests.RequestException('n8n API did not return a successful response')
    data = response.json()
    if not isinstance(data, dict):
        raise ValueError('Invalid n8n API response')
    return data


def serialize(run):
    if not run:
        return {'status': 'idle'}
    return {'id': str(run.pk), 'status': run.status, 'message': run.message,
            'mode': run.mode,
            'input_url': run.input_url,
            'acknowledged': run.acknowledged, 'supabase_saved': run.supabase_saved}


def webhook_matches(execution, run):
    nodes = (execution.get('workflowData') or {}).get('nodes', [])
    triggers = {n['name'] for n in nodes if n.get('type') == 'n8n-nodes-base.webhook'}
    results = ((execution.get('data') or {}).get('resultData') or {}).get('runData', {})
    for name in triggers:
        for step in results.get(name, []):
            for branch in step.get('data', {}).get('main', []):
                for item in branch or []:
                    body = item.get('json', {}).get('body', [])
                    if isinstance(body, list) and body and str(body[0].get('request_id')) == str(run.pk):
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


def reconcile(run):
    if run.status not in ACTIVE or not settings.N8N_API_KEY:
        return run
    now = timezone.now()
    if run.checked_at and now - run.checked_at < timedelta(seconds=5):
        return run
    # Claim this check across tabs/devices without holding a transaction during network I/O.
    if not type(run).objects.filter(pk=run.pk, checked_at=run.checked_at, status__in=ACTIVE).update(checked_at=now):
        run.refresh_from_db()
        return run
    run.checked_at = now
    try:
        execution = None
        if run.execution_id:
            execution = api_get('/executions/' + run.execution_id, includeData='true')
        else:
            cursor = None
            for _ in range(10):
                workflow_id = settings.N8N_SEARCH_WORKFLOW_ID if run.mode in ('search', 'custom') else settings.N8N_MENTOR_WORKFLOW_ID
                params = {'workflowId': workflow_id, 'includeData': 'true', 'limit': 100}
                if cursor:
                    params['cursor'] = cursor
                page = api_get('/executions', **params)
                for candidate in page.get('data', []):
                    if not candidate.get('data') or not candidate.get('workflowData'):
                        candidate = api_get('/executions/' + str(candidate['id']), includeData='true')
                    if webhook_matches(candidate, run):
                        execution = candidate
                        run.execution_id = str(candidate['id'])
                        break
                cursor = page.get('nextCursor')
                if execution or not cursor:
                    break
        if execution:
            status = execution.get('status')
            if status in ('error', 'canceled', 'crashed'):
                run.status = 'failed'
                run.message = 'The job search stopped because of a workflow error. ' + SUPPORT
            elif status == 'success':
                # Execution success is independent of the save-verification service.
                try:
                    run.supabase_saved = verify_saved(execution, run)
                except (requests.RequestException, ValueError, KeyError, TypeError):
                    run.supabase_saved = None
                run.status = 'completed'
                run.message = ('Your job search completed and its results were saved.' if run.supabase_saved
                               else 'The workflow completed, but saved job results could not be confirmed. ' + SUPPORT)
            else:
                run.status = 'running'
                run.message = 'We are seeking the proper jobs for you.'
        elif now - run.created_at > timedelta(minutes=2):
            run.status = 'unknown'
            run.message = 'We cannot confirm the job search status yet. ' + SUPPORT
    except (requests.RequestException, ValueError, KeyError, TypeError):
        # An unavailable status API is not evidence that the execution failed.
        run.message = 'Your search may still be running, but we cannot check its status right now. ' + SUPPORT
    type(run).objects.filter(pk=run.pk, status__in=ACTIVE).update(
        status=run.status, message=run.message, execution_id=run.execution_id, supabase_saved=run.supabase_saved)
    run.refresh_from_db()
    return run
