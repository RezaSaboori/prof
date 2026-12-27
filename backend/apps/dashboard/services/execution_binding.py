"""Bind authenticated dispatch replies to immutable, server-owned requests."""
from django.conf import settings
from django.db import IntegrityError, transaction
from ..models import MentorRun
from .event_log import record_event


def expected_workflow(run):
    return settings.N8N_SEARCH_WORKFLOW_ID if run.mode in ('search', 'custom') else settings.N8N_AUTO_SEARCH_WORKFLOW_ID


def acknowledged_execution_id(reply, run_id, user_id, workflow_id, *, event_id=None):
    if not isinstance(reply, dict) or not reply.get('execution_id'):
        return None
    execution_id = str(reply['execution_id'])
    if (len(execution_id) > 100 or not execution_id.isascii() or not execution_id.isdigit()
            or ('run_id' in reply and str(reply['run_id']) != str(run_id))
            or ('request_id' in reply and str(reply['request_id']) != str(event_id or run_id))
            or ('event_id' in reply and (event_id is None or str(reply['event_id']) != str(event_id)))
            or not ('run_id' in reply or 'request_id' in reply or 'event_id' in reply)
            or ('success' in reply and reply['success'] is not True)
            or ('user_id' in reply and str(reply['user_id']) != str(user_id))
            or ('workflow_id' in reply and str(reply['workflow_id']) != str(workflow_id))):
        raise ValueError('Invalid execution ownership acknowledgement')
    return execution_id


def bind_acknowledgement(run, reply):
    execution_id = acknowledged_execution_id(reply, run.pk, run.profile_id, expected_workflow(run))
    if not execution_id:
        return False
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
