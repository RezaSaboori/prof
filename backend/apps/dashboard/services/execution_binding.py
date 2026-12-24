"""Bind authenticated dispatch replies to immutable, server-owned requests."""
from django.conf import settings
from django.db import IntegrityError, transaction
from ..models import MentorRun
from .event_log import record_event


def expected_workflow(run):
    return settings.N8N_SEARCH_WORKFLOW_ID if run.mode in ('search', 'custom') else settings.N8N_AUTO_SEARCH_WORKFLOW_ID


def bind_acknowledgement(run, reply):
    if not isinstance(reply, dict) or not reply.get('execution_id'):
        return False
    execution_id = str(reply['execution_id'])
    if (not execution_id.isascii() or not execution_id.isdigit()
            or str(reply.get('request_id')) != str(run.pk)
            or str(reply.get('user_id')) != str(run.profile_id)
            or str(reply.get('workflow_id')) != expected_workflow(run)):
        raise ValueError('Invalid execution ownership acknowledgement')
    try:
        with transaction.atomic():
            current = MentorRun.objects.select_for_update().get(pk=run.pk)
            if current.execution_id and current.execution_id != execution_id:
                raise ValueError('A request cannot change its execution')
            if not current.execution_id:
                current.execution_id = execution_id
                current.save(update_fields=['execution_id'])
    except IntegrityError as exc:
        raise ValueError('Execution already belongs to a different request') from exc
    run.refresh_from_db()
    record_event(run, 'execution.bound', 'succeeded', service='n8n',
                 details={'workflow_id': expected_workflow(run)})
    return True
