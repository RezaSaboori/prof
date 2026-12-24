"""Prepare immediate, owner-correlated acknowledgements without changing job data."""
from copy import deepcopy
from uuid import uuid5, NAMESPACE_URL

ACK_BODY = "={{ { success: true, request_id: $json.body[0].request_id, user_id: $json.body[0].user_id, execution_id: String($execution.id), workflow_id: $workflow.id } }}"
ID_ONLY_BODY = "={{ { success: true, execution_id: String($execution.id) } }}"
PREVIOUS_ACK_BODY = ACK_BODY.replace('String($execution.id)', '$execution.id')


def immediate_responder(workflow, trigger):
    outputs = workflow.get('connections', {}).get(trigger['name'], {}).get('main', [])
    if len(outputs) != 1 or len(outputs[0]) != 1 or outputs[0][0].get('index') != 0:
        raise ValueError('Webhook must lead directly to a single response node')
    name = outputs[0][0].get('node')
    node = next((node for node in workflow['nodes'] if node['name'] == name), {})
    if (node.get('type') != 'n8n-nodes-base.respondToWebhook' or node.get('disabled')
            or node.get('parameters', {}).get('respondWith') != 'json'):
        raise ValueError('Webhook must lead directly to an enabled JSON response node')
    return node


def tracked_workflow(workflow):
    result = deepcopy(workflow)
    changed = []
    nodes = result['nodes']
    connections = result.setdefault('connections', {})
    for trigger in list(nodes):
        params = trigger.get('parameters', {})
        if (trigger.get('type') != 'n8n-nodes-base.webhook' or trigger.get('disabled')
                or params.get('path', '').strip('/') not in ('search', 'custom', 'mentor')):
            continue
        response_mode = params.get('responseMode', 'onReceived')
        targets = {edge['node'] for output in connections.get(trigger['name'], {}).get('main', [])
                   for edge in output or []}
        has_responder = any(node['name'] in targets and node['type'] == 'n8n-nodes-base.respondToWebhook'
                            for node in nodes)
        if response_mode == 'responseNode' or has_responder:
            if response_mode not in ('onReceived', 'responseNode'):
                raise ValueError('Existing webhook response needs manual review')
            responder = immediate_responder(result, trigger)
            response = responder['parameters']
            if response.get('responseBody') in (ID_ONLY_BODY, PREVIOUS_ACK_BODY):
                response['responseBody'] = ACK_BODY
                changed.append(responder['name'])
            elif response.get('responseBody') != ACK_BODY:
                raise ValueError('Unexpected acknowledgement body; review required')
            if response_mode != 'responseNode':
                params['responseMode'] = 'responseNode'
                changed.append(trigger['name'])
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
            if response_mode != 'onReceived':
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
