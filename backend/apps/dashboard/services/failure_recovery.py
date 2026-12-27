"""Archive exhausted uncertainty without deleting its diagnostic or wallet history."""
import json
import os
import tempfile
from pathlib import Path
from django.conf import settings
from django.utils import timezone
from ..models import MentorRun, EventDelivery
from .event_log import record_event


def event_snapshot(payload):
    keys = ('event_id', 'run_id', 'user_id', 'event_type', 'status', 'service',
            'execution_id', 'created_at')
    details = payload.get('details') or {}
    allowed = ('error_code', 'transport_error', 'transport_reason', 'attempt',
               'workflow_id', 'version_id', 'run_status', 'settlement_state',
               'results_verified', 'http_status', 'result_ids')
    return {**{key: payload.get(key) for key in keys},
            'details': {key: details[key] for key in allowed if key in details}}


def archive_unresolved(run, reason):
    if run.status not in ('unknown', 'settling', 'recovering'):
        return run
    directory = Path(settings.REPO_ROOT) / 'logs'
    directory.mkdir(parents=True, exist_ok=True)
    # Explicit allowlist: never serialize the model, HTTP headers, raw exception
    # text, documents, input URLs, emails or credential-bearing settings.
    fields = ('profile_id', 'mode', 'status', 'outcome', 'execution_id',
              'created_at', 'checked_at', 'dispatch_attempted_at', 'expires_at',
              'cancellation_error', 'settlement_state', 'reserved_cents',
              'captured_cents', 'released_cents', 'result_ids')
    report = {'request_id': str(run.pk), 'recorded_at': timezone.now().isoformat(),
              'reason': reason, 'state': {name: getattr(run, name) for name in fields},
              'queued_events': [event_snapshot(payload) for payload in
                                EventDelivery.objects.filter(payload__run_id=str(run.pk))
                                .order_by('-created_at').values_list('payload', flat=True)[:100]],
              'remote_stop_confirmed': False,
              'recovery': 'Close the old hold; late results must not reopen billing.'}
    target = directory / f'{run.pk}.json'
    # Preserve the first failure snapshot across retries and concurrent workers.
    if not target.exists():
        handle, temporary = tempfile.mkstemp(prefix='.failure-', dir=directory)
        try:
            with os.fdopen(handle, 'w', encoding='utf-8') as stream:
                json.dump(report, stream, default=str, indent=2)
                stream.flush()
                os.fsync(stream.fileno())
            try:
                os.link(temporary, target)
            except FileExistsError:
                pass
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
    # Do not let a stale recovery attempt overwrite a concurrent completion.
    claimed = MentorRun.objects.filter(pk=run.pk, status=run.status).update(
        status='recovering', outcome='archived', acknowledged=True,
        presentation_reset=True, cancellation_notice_ack=run.cancellation_attempt,
        message='This request needs review. You can start another request.')
    run.refresh_from_db()
    if not claimed:
        return run
    record_event(run, 'recovery.archive', 'info', details={'reason': reason, 'report': target.name})
    return finish_recovery(run)


def finish_recovery(run):
    from .workflow_billing import settle, WalletUnavailable, WalletRejected
    if run.status != 'recovering':
        return run
    try:
        if run.settlement_state not in ('legacy', 'settled'):
            # Idempotent RPC captures only already verified results and releases
            # the unused hold. It never asserts that an n8n process was killed.
            settle(run)
    except (WalletUnavailable, WalletRejected):
        return run
    if run.settlement_state in ('legacy', 'settled'):
        MentorRun.objects.filter(pk=run.pk, status='recovering').update(status='archived')
        run.refresh_from_db()
    return run
