"""Run under a process supervisor; durable leases allow multiple workers."""
import signal
import threading
from datetime import timedelta
from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.db.models import Q
from django.utils import timezone
from django.conf import settings
from apps.dashboard.models import MentorRun, WorkflowWorkerState
from apps.dashboard.services.mentor_tracking import ACTIVE, reconcile
from apps.dashboard.services.event_log import flush_events
from apps.dashboard.services.resume_onboarding import reconcile_due


class Command(BaseCommand):
    help = 'Reconcile job requests and wallet settlement independently of browsers.'

    def add_arguments(self, parser):
        parser.add_argument('--once', action='store_true')
        parser.add_argument('--interval', type=int, default=settings.WORKFLOW_WORKER_INTERVAL)

    def handle(self, *args, **options):
        exiting = threading.Event()
        def stop(*_):
            exiting.set()
        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        while not exiting.is_set():
            close_old_connections()
            if not options['once']:
                WorkflowWorkerState.objects.update_or_create(name='workflow',defaults={'heartbeat_at':timezone.now()})
            ids = MentorRun.objects.filter(status__in=(*ACTIVE, 'recovering')).order_by('created_at').values_list('pk',flat=True)
            for run_id in list(ids):
                if exiting.is_set():
                    break
                now = timezone.now()
                claimed = MentorRun.objects.filter(pk=run_id).filter(Q(lease_until__isnull=True)|Q(lease_until__lte=now)).update(lease_until=now+timedelta(seconds=90))
                if not claimed:
                    continue
                try:
                    reconcile(MentorRun.objects.get(pk=run_id),force=True)
                except Exception:
                    # Preserve the request/hold and continue other owners. Network
                    # failures are handled in services; unexpected bugs are logged.
                    import logging
                    logging.getLogger(__name__).exception('Workflow reconciliation failed: %s',run_id)
                finally:
                    MentorRun.objects.filter(pk=run_id,lease_until=now+timedelta(seconds=90)).update(lease_until=None)
                    if not options['once']:
                        WorkflowWorkerState.objects.filter(name='workflow').update(heartbeat_at=timezone.now())
            reconcile_due()
            flush_events()
            if options['once']:
                break
            exiting.wait(max(1,options['interval']))
