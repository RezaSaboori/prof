from copy import deepcopy
from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TestCase
from .models import MentorRun, EventDelivery
from .services.execution_binding import bind_acknowledgement
from .services.workflow_tracking import tracked_workflow
from .services.mentor_tracking import reconcile
from unittest.mock import patch


class ExecutionBindingTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('binding')
        self.run = MentorRun.objects.create(user=self.user, profile_id=7, mode='search', max_jobs=1)
        self.reply = dict(request_id=str(self.run.pk), user_id=7, workflow_id=settings.N8N_SEARCH_WORKFLOW_ID,
                          execution_id='9007199254740993')

    def test_binding_and_event_keep_all_three_identifiers(self):
        self.assertTrue(bind_acknowledgement(self.run, self.reply))
        self.assertEqual(self.run.execution_id, self.reply['execution_id'])
        event = EventDelivery.objects.get().payload
        self.assertEqual((event['run_id'], event['user_id'], event['execution_id']),
                         (str(self.run.pk), 7, self.reply['execution_id']))

    def test_mismatched_user_request_workflow_and_invalid_id_are_rejected(self):
        for key in ('user_id', 'request_id', 'workflow_id', 'execution_id'):
            with self.subTest(key=key), self.assertRaises(ValueError):
                bind_acknowledgement(self.run, {**self.reply, key: 'wrong'})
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
