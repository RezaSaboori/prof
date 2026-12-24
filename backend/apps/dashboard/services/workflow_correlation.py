"""Minimal, idempotent workflow edit: only add request metadata to row creates."""
from copy import deepcopy
from .workflow_tracking import ACK_BODY, PREVIOUS_ACK_BODY, immediate_responder

TABLES = ('jobs_processed','search_history')
REQUIRED = {
    'create_jobs_processed': 'jobs_processed',
    'save_custom_jd': 'jobs_processed',
    'save_custom_linkedin': 'jobs_processed',
    'update_search_history': 'search_history',
}
EXPRESSION = "={{ $if($('custom').isExecuted, $('custom').first().json.body[0].request_id, $('search').first().json.body[0].request_id) || null }}"


def validate_dispatch_workflow(workflow, route=None):
    """Verify the active snapshot rather than trusting an environment assertion."""
    if (not workflow.get('active') or not workflow.get('versionId')
            or workflow.get('activeVersionId') != workflow['versionId']):
        raise ValueError('The workflow must have its current version published')
    try:
        _, missing = correlated_workflow(workflow)
    except (KeyError, TypeError) as exc:
        raise ValueError('Workflow metadata is incomplete') from exc
    if missing:
        raise ValueError('Workflow result writes lack request correlation: ' + ', '.join(missing))
    if not route:
        return
    triggers = [
        node for node in workflow['nodes']
        if node.get('type') == 'n8n-nodes-base.webhook'
        and not node.get('disabled')
        and node.get('parameters', {}).get('httpMethod') == 'POST'
        and node.get('parameters', {}).get('path', '').strip('/') == route
    ]
    if len(triggers) != 1:
        raise ValueError('The workflow does not expose the requested webhook')
    trigger = triggers[0]
    if trigger['parameters'].get('responseMode') != 'responseNode':
        raise ValueError('The webhook does not use a response node')
    responder = immediate_responder(workflow, trigger)
    if responder['parameters'].get('responseBody') not in (ACK_BODY, PREVIOUS_ACK_BODY):
        raise ValueError('The webhook response lacks execution ownership fields')


def correlated_workflow(workflow):
    result = deepcopy(workflow)
    changed = []
    creates = {}
    for node in result['nodes']:
        params = node.get('parameters',{})
        if node['type'] != 'n8n-nodes-base.supabase' or params.get('tableId') not in TABLES or params.get('operation','create') != 'create':
            continue
        if node.get('disabled'):
            continue
        creates[node['name']] = params['tableId']
        fields = params.setdefault('fieldsUi',{}).setdefault('fieldValues',[])
        previous = next((field for field in fields if field.get('fieldId') == 'request_id'),None)
        if previous and previous.get('fieldValue') != EXPRESSION:
            raise ValueError('Unexpected request correlation; manual review required')
        if not previous:
            fields.append({'fieldId':'request_id','fieldValue':EXPRESSION})
            changed.append(node['name'])
    if not REQUIRED.items() <= creates.items():
        raise ValueError('Required result-write nodes are missing')
    return result, changed
