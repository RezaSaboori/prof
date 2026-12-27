"""Prepare immediate, owner-correlated acknowledgements without changing job data."""
from copy import deepcopy
from uuid import uuid5, NAMESPACE_URL

ACK_BODY = "={{ $json.body[0].run_id ? { run_id: $json.body[0].run_id, execution_id: String($execution.id) } : { request_id: $json.body[0].request_id, execution_id: String($execution.id) } }}"
REQUEST_ACK_BODY = "={{ { request_id: $json.body[0].request_id, execution_id: String($execution.id) } }}"
LEGACY_ACK_BODY = "={{ { success: true, request_id: $json.body[0].request_id, user_id: $json.body[0].user_id, execution_id: String($execution.id), workflow_id: $workflow.id } }}"
ID_ONLY_BODY = "={{ { success: true, execution_id: String($execution.id) } }}"
LEGACY_ACK_BODIES = (REQUEST_ACK_BODY, LEGACY_ACK_BODY, LEGACY_ACK_BODY.replace('String($execution.id)', '$execution.id'))
PREPROCESSING_ACK_BODY = "={{ $('org_resume1').isExecuted && $('org_resume1').first().json.body[0].run_id ? { run_id: $('org_resume1').first().json.body[0].run_id, execution_id: String($execution.id) } : { request_id: $('resolve_user_id').first().json.event_id, execution_id: String($execution.id) } }}"
PREVIOUS_PREPROCESSING_ACK = "={{ { request_id: $('resolve_user_id').first().json.event_id, execution_id: String($execution.id) } }}"
LEGACY_PREPROCESSING_ACK = "={{ { success: true, user_id: $('resolve_user_id').first().json.user_id, event_id: $('resolve_user_id').first().json.event_id, execution_id: String($execution.id), workflow_id: String($workflow.id) } }}"


def tracked_preprocessing(workflow, route):
    """Keep preprocessing's response after profile lookup and before extraction."""
    result = deepcopy(workflow)
    if not route:
        raise ValueError('Configure the preprocessing webhook URL first')
    nodes = {node['name']: node for node in result['nodes']}
    connections = result['connections']
    triggers = [
        node for node in nodes.values() if node['type'] == 'n8n-nodes-base.webhook'
        and not node.get('disabled') and node['parameters'].get('httpMethod') == 'POST'
        and node['parameters'].get('path', '').strip('/') == route
    ]
    if len(triggers) != 1 or triggers[0]['parameters'].get('responseMode') != 'responseNode':
        raise ValueError('Expected a single preprocessing webhook in response-node mode')
    node = triggers[0]
    if node['name'] != 'org_resume1':
        raise ValueError('Preprocessing trigger name requires review')
    for downstream in ('resolve_user_id', 'get_user_info'):
        outputs = connections.get(node['name'], {}).get('main', [])
        target = nodes.get(downstream)
        if (outputs != [[{'node': downstream, 'type': 'main', 'index': 0}]]
                or not target or target.get('disabled')):
            raise ValueError('Preprocessing response path requires review')
        node = target
    responder = immediate_responder(result, node)
    parameters = responder['parameters']
    if parameters.get('responseBody') == PREPROCESSING_ACK_BODY:
        return result, []
    if parameters.get('responseBody') not in (PREVIOUS_PREPROCESSING_ACK, LEGACY_PREPROCESSING_ACK):
        raise ValueError('Unexpected preprocessing acknowledgement body; review required')
    parameters['responseBody'] = PREPROCESSING_ACK_BODY
    return result, [responder['name']]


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
            if response.get('responseBody') in (ID_ONLY_BODY, *LEGACY_ACK_BODIES):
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
