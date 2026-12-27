"""Durable local delivery; diagnostic failures never retry business actions."""
import logging
import uuid
import requests
from django.conf import settings
from django.db import DatabaseError, transaction
from django.utils import timezone
from ..models import EventDelivery

logger = logging.getLogger(__name__)
_session = requests.Session()


def record_event(run, step, status, *, service='django', details=None):
    return queue_event(run.pk, run.profile_id, f'{run.mode}.{step}', status,
                       service=service, execution_id=run.execution_id if service == 'n8n' else None,
                       details=details)


def queue_event(run_id, profile_id, event_type, status, *, service='django',
                execution_id=None, details=None):
    event_id = uuid.uuid4()
    payload = dict(event_id=str(event_id), run_id=str(run_id), user_id=profile_id,
                   event_type=event_type, status=status, service=service,
                   execution_id=execution_id or None,
                   details=details or {}, created_at=timezone.now().isoformat())
    try:
        with transaction.atomic():
            EventDelivery.objects.create(event_id=event_id, payload=payload)
    except DatabaseError:
        logger.warning('Could not queue diagnostic event %s', event_id)
        return None
    return event_id


def flush_events(limit=50):
    return _deliver(list(EventDelivery.objects.order_by('created_at', 'event_id')[:limit]))


def flush_event(event_id):
    """Make a referenced event available before handing its ID to a workflow."""
    event = EventDelivery.objects.filter(pk=event_id).first()
    return event is None or bool(_deliver([event]))


def _deliver(batch):
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        return 0
    if not batch:
        return 0
    key = settings.SUPABASE_SERVICE_ROLE_KEY
    try:
        response = _session.post(
            settings.SUPABASE_URL.rstrip('/') + '/rest/v1/events',
            params={'on_conflict': 'event_id'}, json=[row.payload for row in batch],
            headers={'apikey': key, 'Authorization': f'Bearer {key}',
                     'Prefer': 'resolution=ignore-duplicates,return=minimal'},
            timeout=(3, 5), allow_redirects=False)
        response.raise_for_status()
        if not 200 <= response.status_code < 300:
            raise requests.RequestException('Event delivery rejected')
    except requests.RequestException:
        logger.warning('Diagnostic event delivery unavailable; batch retained for retry')
        return 0
    EventDelivery.objects.filter(event_id__in=[row.event_id for row in batch]).delete()
    return len(batch)


def execution_hint(run):
    """Diagnostic hint only. The caller must verify n8n request ownership."""
    for row in EventDelivery.objects.order_by('-created_at')[:100]:
        p = row.payload
        if (p.get('run_id') == str(run.pk) and p.get('user_id') == run.profile_id
                and p.get('service') == 'n8n' and p.get('execution_id')):
            return str(p['execution_id'])
    key = settings.SUPABASE_SERVICE_ROLE_KEY
    if not settings.SUPABASE_URL or not key:
        return None
    try:
        response = _session.get(settings.SUPABASE_URL.rstrip('/') + '/rest/v1/events',
            params={'run_id': f'eq.{run.pk}', 'user_id': f'eq.{run.profile_id}',
                    'service': 'eq.n8n', 'execution_id': 'not.is.null',
                    'select': 'execution_id', 'order': 'created_at.desc', 'limit': 1},
            headers={'apikey': key, 'Authorization': f'Bearer {key}'},
            timeout=(2, 3), allow_redirects=False)
        response.raise_for_status()
        rows = response.json()
        return str(rows[0]['execution_id']) if rows and isinstance(rows, list) else None
    except (requests.RequestException, ValueError, KeyError, TypeError):
        return None
