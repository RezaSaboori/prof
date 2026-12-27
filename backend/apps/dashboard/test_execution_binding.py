from copy import deepcopy
from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TestCase
from .models import MentorRun, EventDelivery
from .services.execution_binding import bind_acknowledgement
from .services.workflow_correlation import validate_dispatch_workflow
from .services.workflow_tracking import ACK_BODY, ID_ONLY_BODY, tracked_workflow
from .services.mentor_tracking import reconcile
from .tests import ready_workflow
from unittest.mock import patch


class ExecutionBindingTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('binding')
        self.run = MentorRun.objects.create(user=self.user, profile_id=7, mode='search', max_jobs=1)
        self.reply = dict(request_id=str(self.run.pk), user_id=7, workflow_id=settings.N8N_SEARCH_WORKFLOW_ID,
                          execution_id='9007199254740993')

    def test_binding_and_event_keep_all_three_identifiers(self):
        ack = {'run_id': str(self.run.pk), 'execution_id': self.reply['execution_id']}
        self.assertTrue(bind_acknowledgement(self.run, ack))
        self.assertEqual(self.run.execution_id, self.reply['execution_id'])
        event = EventDelivery.objects.get().payload
        self.assertEqual((event['run_id'], event['user_id'], event['execution_id']),
                         (str(self.run.pk), 7, self.reply['execution_id']))

    def test_mismatched_user_request_workflow_and_invalid_id_are_rejected(self):
        for key in ('user_id', 'request_id', 'workflow_id', 'execution_id'):
            with self.subTest(key=key), self.assertRaises(ValueError):
                bind_acknowledgement(self.run, {**self.reply, key: 'wrong'})
        with self.assertRaises(ValueError):
            bind_acknowledgement(self.run, {'run_id': 'another-run', 'execution_id': '42'})
        self.run.refresh_from_db()
        self.assertEqual(self.run.execution_id, '')

    def test_execution_cannot_be_reassigned_to_another_user(self):
        bind_acknowledgement(self.run, self.reply)
        other = get_user_model().objects.create_user('other-binding')
        run = MentorRun.objects.create(user=other, profile_id=8, mode='search', max_jobs=1)
        with self.assertRaises(ValueError):
            bind_acknowledgement(run, {**self.reply, 'request_id': str(run.pk), 'user_id': 8})
        run.refresh_from_db()
        self.assertEqual(run.execution_id, '')

    @patch('apps.dashboard.services.mentor_tracking.api_get', return_value={'status': 'canceled'})
    def test_external_cancellation_is_a_stopped_outcome(self, get):
        self.run.execution_id = '42'; self.run.status = 'running'; self.run.save()
        reconcile(self.run, force=True)
        self.assertEqual(self.run.status, 'stopped')

    def test_early_acknowledgement_preserves_workflow_branches_and_is_idempotent(self):
        workflow = {'nodes': [{'id': 'a', 'name': 'search', 'type': 'n8n-nodes-base.webhook',
                               'parameters': {'path': '/search'}, 'position': [0, 0]}],
                    'connections': {'search': {'main': [[{'node': 'business', 'type': 'main', 'index': 0}]]}},
                    'settings': {}}
        original = deepcopy(workflow)
        updated, changes = tracked_workflow(workflow)
        self.assertTrue(changes)
        self.assertEqual(workflow, original)
        self.assertEqual(updated['connections']['Prof acknowledge search'], original['connections']['search'])
        self.assertEqual(updated['nodes'][0]['parameters']['responseMode'], 'responseNode')
        self.assertTrue(updated['settings']['saveExecutionProgress'])
        self.assertEqual(tracked_workflow(updated)[1], [])

    def test_existing_webhook_responses_gain_ownership_fields_without_rewiring(self):
        workflow = ready_workflow()
        responders = [node for node in workflow['nodes'] if node['type'] == 'n8n-nodes-base.respondToWebhook']
        for node in responders:
            node['parameters']['responseBody'] = ID_ONLY_BODY
        workflow['settings'] = {'saveExecutionProgress': True}

        updated, changes = tracked_workflow(workflow)

        self.assertEqual(changes, ['search reply', 'custom reply'])
        self.assertEqual(updated['connections'], workflow['connections'])
        for route in ('search', 'custom'):
            with self.assertRaisesRegex(ValueError, 'ownership fields'):
                validate_dispatch_workflow(workflow, route)
            validate_dispatch_workflow(updated, route)
        self.assertEqual(updated['nodes'][-1]['parameters']['responseBody'], ACK_BODY)
        self.assertEqual(tracked_workflow(updated)[1], [])

    def test_existing_mentor_response_is_enabled_without_inserting_a_node(self):
        workflow = {
            'nodes': [
                {'name': 'Webhook', 'type': 'n8n-nodes-base.webhook',
                 'parameters': {'path': 'mentor', 'httpMethod': 'POST'}},
                {'name': 'Respond to Webhook1', 'type': 'n8n-nodes-base.respondToWebhook',
                 'parameters': {'respondWith': 'json', 'responseBody': ID_ONLY_BODY}},
            ],
            'connections': {
                'Webhook': {'main': [[{'node': 'Respond to Webhook1', 'type': 'main', 'index': 0}]]},
                'Respond to Webhook1': {'main': [[{'node': 'user_info', 'type': 'main', 'index': 0}]]},
            },
            'settings': {'saveExecutionProgress': True},
        }

        updated, changes = tracked_workflow(workflow)

        self.assertEqual(changes, ['Respond to Webhook1', 'Webhook'])
        self.assertEqual(len(updated['nodes']), 2)
        self.assertEqual(updated['connections'], workflow['connections'])
        self.assertEqual(updated['nodes'][0]['parameters']['responseMode'], 'responseNode')
        self.assertEqual(updated['nodes'][1]['parameters']['responseBody'], ACK_BODY)
        self.assertEqual(tracked_workflow(updated)[1], [])
