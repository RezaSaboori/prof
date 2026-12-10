"""Prepare immediate, owner-correlated acknowledgements without changing job data."""
from copy import deepcopy
from uuid import uuid5, NAMESPACE_URL

ACK_BODY = "={{ { success: true, request_id: $json.body[0].request_id, user_id: $json.body[0].user_id, execution_id: $execution.id, workflow_id: $workflow.id } }}"


def tracked_workflow(workflow):
    result = deepcopy(workflow)
    changed = []
    nodes = result['nodes']
    connections = result.setdefault('connections', {})
    for trigger in list(nodes):
        params = trigger.get('parameters', {})
        if trigger.get('type') != 'n8n-nodes-base.webhook' or params.get('path', '').strip('/') not in ('search', 'custom', 'mentor'):
            continue
        name = 'Prof acknowledge ' + trigger['name']
        existing = next((node for node in nodes if node['name'] == name), None)
        wanted = {'respondWith': 'json', 'responseBody': ACK_BODY, 'options': {}}
        if existing:
            if existing.get('type') != 'n8n-nodes-base.respondToWebhook' or existing.get('parameters') != wanted:
                raise ValueError('Unexpected acknowledgement node; review required')
            if connections.get(trigger['name']) != {'main': [[{'node': name, 'type': 'main', 'index': 0}]]}:
                raise ValueError('Acknowledgement is not the first workflow step')
        else:
            if params.get('responseMode', 'onReceived') != 'onReceived':
                raise ValueError('Existing webhook response needs manual review')
            position = trigger.get('position', [0, 0])
            nodes.append({'id': str(uuid5(NAMESPACE_URL, name)), 'name': name,
                          'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.4,
                          'position': [position[0] + 160, position[1]], 'parameters': wanted})
            connections[name] = deepcopy(connections.get(trigger['name'], {}))
            connections[trigger['name']] = {'main': [[{'node': name, 'type': 'main', 'index': 0}]]}
            changed.append(name)
        if params.get('responseMode') != 'responseNode':
            params['responseMode'] = 'responseNode'
            changed.append(trigger['name'])
    settings = result.setdefault('settings', {})
    if settings.get('saveExecutionProgress') is not True:
        settings['saveExecutionProgress'] = True
        changed.append('saveExecutionProgress')
    return result, changed
