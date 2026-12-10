"""Minimal, idempotent workflow edit: only add request metadata to row creates."""
from copy import deepcopy

TABLES = ('jobs_processed','search_history')
REQUIRED = {'Create a row','save_custom_jd','save_custom_linkedin','update_search_history'}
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
        raise ValueError('Workflow result writes lack request correlation')
    if route and not any(
        node.get('type') == 'n8n-nodes-base.webhook'
        and node.get('parameters', {}).get('httpMethod') == 'POST'
        and node.get('parameters', {}).get('path', '').strip('/') == route
        for node in workflow['nodes']
    ):
        raise ValueError('The workflow does not expose the requested webhook')


def correlated_workflow(workflow):
    result = deepcopy(workflow)
    changed = []
    for node in result['nodes']:
        params = node.get('parameters',{})
        if node['type'] != 'n8n-nodes-base.supabase' or params.get('tableId') not in TABLES or params.get('operation','create') != 'create':
            continue
        fields = params.setdefault('fieldsUi',{}).setdefault('fieldValues',[])
        previous = next((field for field in fields if field.get('fieldId') == 'request_id'),None)
        if previous and previous.get('fieldValue') != EXPRESSION:
            raise ValueError('Unexpected request correlation; manual review required')
        if not previous:
            fields.append({'fieldId':'request_id','fieldValue':EXPRESSION})
            changed.append(node['name'])
    creates = {node['name'] for node in result['nodes'] if any(field.get('fieldId')=='request_id' for field in node.get('parameters',{}).get('fieldsUi',{}).get('fieldValues',[]))}
    if not REQUIRED.issubset(creates):
        raise ValueError('Required result-write nodes are missing')
    return result, changed
