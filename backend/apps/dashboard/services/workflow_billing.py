"""Service-role wallet boundary. All monetary mutations are atomic Supabase RPCs."""
from datetime import timedelta
import requests
from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from ..models import MentorRun, WorkflowWorkerState
from .event_log import record_event


class WalletUnavailable(Exception):
    pass


class WalletRejected(Exception):
    def __init__(self, code):
        self.code = code


def wallet(profile_id, operation, **kwargs):
    key = settings.SUPABASE_SERVICE_ROLE_KEY
    try:
        response = requests.post(
            settings.SUPABASE_URL.rstrip('/') + '/rest/v1/rpc/workflow_wallet',
            json={'p_profile_id': profile_id, 'p_operation': operation, **kwargs},
            headers={'apikey': key, 'Authorization': f'Bearer {key}'},
            timeout=(3, 10), allow_redirects=False)
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict) or not 200 <= response.status_code < 300:
            raise ValueError('Invalid wallet response')
        if data.get('error'):
            raise WalletRejected(data['error'])
        return data
    except (requests.RequestException, ValueError, TypeError) as exc:
        raise WalletUnavailable('Your wallet could not be verified. Please try again.') from exc


def dispatch_available():
    return (bool(settings.N8N_API_KEY and settings.SUPABASE_URL and settings.SUPABASE_SERVICE_ROLE_KEY)
            and WorkflowWorkerState.objects.filter(name='workflow', heartbeat_at__gte=
                timezone.now()-timedelta(seconds=settings.WORKFLOW_WORKER_MAX_AGE)).exists())


def apply_receipt(run, receipt):
    """A retried/late response never regresses a settled receipt."""
    settled = bool(receipt.get('settled_at'))
    values = dict(unit_price_cents=receipt['unit_cents'], reserved_cents=receipt['reserved_cents'],
                  captured_cents=receipt['captured_cents'], released_cents=receipt['released_cents'],
                  expires_at=parse_datetime(receipt['expires_at']), result_ids=receipt['result_ids'],
                  settlement_state='settled' if settled else 'reserved')
    query = MentorRun.objects.filter(pk=run.pk)
    if not settled:
        query = query.exclude(settlement_state='settled')
    query.update(**values)
    run.refresh_from_db()
    return run


def reserve(run):
    # Persist intent before the cross-database call. A timeout may have committed;
    # the worker recovers by the same UUID, and never redispatches the webhook.
    MentorRun.objects.filter(pk=run.pk).update(settlement_state='reserving')
    run.settlement_state = 'reserving'
    record_event(run, 'wallet.reserve', 'processing', service='supabase')
    try:
        receipt = wallet(run.profile_id, 'reserve', p_request_id=str(run.pk),
                         p_mode='take' if run.mode == 'custom' else 'find', p_quantity=run.max_jobs)
    except (WalletUnavailable, WalletRejected) as exc:
        record_event(run, 'wallet.reserve', 'failed' if isinstance(exc, WalletRejected) else 'unknown',
                     service='supabase', details={'error_code': exc.code if isinstance(exc, WalletRejected) else 'wallet_unavailable'})
        raise
    result = apply_receipt(run, receipt)
    record_event(run, 'wallet.reserve', 'succeeded', service='supabase')
    return result


def settle(run, *, inspect=False):
    if run.settlement_state == 'legacy':
        return run
    try:
        if run.settlement_state == 'reserving':
            # Resolve an ambiguous reservation first, idempotently. A pre-dispatch
            # crash has no results and is released, never dispatched by recovery.
            reserve(run)
        receipt = wallet(run.profile_id, 'inspect' if inspect else 'settle', p_request_id=str(run.pk))
        apply_receipt(run, receipt)
        if not inspect and run.outcome == 'completed' and run.settlement_state == 'settled':
            # The wallet RPC returns only result IDs correlated by the ledger;
            # n8n execution success alone is not proof of saved output.
            run.supabase_saved = bool(run.result_ids)
            run.message = ('Your job search completed and its results were saved.' if run.supabase_saved else
                           'The workflow completed, but saved job results could not be confirmed. Please contact support.')
            run.save(update_fields=['supabase_saved', 'message'])
            record_event(run, 'results.verify', 'succeeded' if run.supabase_saved else 'failed',
                         service='supabase', details={'result_ids': [str(x) for x in run.result_ids]})
        if not inspect:
            record_event(run, 'wallet.settle', 'succeeded' if run.settlement_state == 'settled' else 'processing',
                         service='supabase', details={'result_ids': [str(x) for x in run.result_ids],
                                                     'captured_cents': run.captured_cents,
                                                     'released_cents': run.released_cents})
    except WalletRejected as exc:
        record_event(run, 'wallet.settle', 'failed', service='supabase', details={'error_code': exc.code})
        if exc.code in ('insufficient_funds', 'active_request') and run.settlement_state == 'reserving':
            MentorRun.objects.filter(pk=run.pk).update(status='failed', settlement_state='settled',
                message='This request did not start. Your wallet was not charged.')
            run.refresh_from_db()
            return run
        raise
    except WalletUnavailable:
        record_event(run, 'wallet.settle', 'unknown', service='supabase', details={'error_code': 'wallet_unavailable'})
        if not inspect and run.settlement_state != 'reserving':
            MentorRun.objects.filter(pk=run.pk).exclude(settlement_state='settled').update(settlement_state='pending')
            run.refresh_from_db()
        raise
    return run


def expire(run):
    if run.settlement_state == 'legacy':
        # Old requests have no hold and are never retroactively charged. They
        # still need a finite recovery window rather than a permanent UI lock.
        if run.status in ('starting','running','unknown') and timezone.now() >= run.created_at+timedelta(hours=24):
            MentorRun.objects.filter(pk=run.pk,status__in=['starting','running','unknown']).update(
                status='expired',acknowledged=False,
                message='The request verification window ended. Check Jobs for completed results. No wallet credit was reserved for this request.')
            run.refresh_from_db()
        return run
    if run.settlement_state == 'settled' and run.status not in ('starting','running','unknown','settling'):
        return run
    if run.expires_at and timezone.now() >= run.expires_at and run.settlement_state != 'legacy':
        settle(run)
        # Unlock only after the authoritative ledger confirms settlement.
        MentorRun.objects.filter(pk=run.pk, status__in=['starting','running','unknown','settling']).update(
            status='expired', acknowledged=False, message='The verification window ended. Completed results are in Jobs; unused reserved credit has been released.')
        run.refresh_from_db()
    return run
