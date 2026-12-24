import json
import uuid
from datetime import timedelta
from io import StringIO
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch
import requests
from django.test import TestCase, RequestFactory, override_settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.utils import timezone
from .models import MentorRun, WorkflowWorkerState
from .tests import ready_workflow
from .services import workflow_billing as billing
from .services.mentor_tracking import reconcile, serialize, cancel_run
from .services.workflow_correlation import correlated_workflow
from .views_mentor import start_mentor, mentor_acknowledge, mentor_stop, mentor_stop_preview


@override_settings(SUPABASE_URL='https://db.invalid',SUPABASE_SERVICE_ROLE_KEY='test',N8N_API_KEY='test',
 N8N_GATEWAY_URL_SEARCH='https://workflow.invalid/search')
class WorkflowBillingTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('wallet',email='wallet@invalid.test')
        self.factory = RequestFactory()
        report_dir = TemporaryDirectory()
        self.addCleanup(report_dir.cleanup)
        reports = override_settings(REPO_ROOT=Path(report_dir.name))
        reports.enable(); self.addCleanup(reports.disable)
        delivery = patch('apps.dashboard.management.commands.reconcile_workflows.flush_events', return_value=0)
        delivery.start(); self.addCleanup(delivery.stop)
        WorkflowWorkerState.objects.create(name='workflow')

    def request(self,body):
        request = self.factory.post('/',json.dumps(body),content_type='application/json')
        request.user = self.user
        return request

    def make_run(self,**kwargs):
        defaults=dict(user=self.user,max_jobs=3,profile_id=7,status='running',mode='search',execution_id='123',
            settlement_state='reserved',unit_price_cents=200,reserved_cents=600,expires_at=timezone.now()+timedelta(hours=24))
        return MentorRun.objects.create(**{**defaults,**kwargs})

    def receipt(self,run,*,settled=True,results=None):
        return dict(unit_cents=run.unit_price_cents,reserved_cents=run.reserved_cents,captured_cents=200 if settled else 0,
            released_cents=400 if settled else 0,expires_at=run.expires_at.isoformat(),result_ids=results or [42],
            settled_at=timezone.now().isoformat() if settled else None)

    def test_dispatch_requires_credentials_and_recent_worker(self):
        self.assertTrue(billing.dispatch_available())
        for override in ({'SUPABASE_URL':''},{'SUPABASE_SERVICE_ROLE_KEY':''},{'N8N_API_KEY':''}):
            with override_settings(**override): self.assertFalse(billing.dispatch_available())
        WorkflowWorkerState.objects.update(heartbeat_at=timezone.now()-timedelta(minutes=2))
        self.assertFalse(billing.dispatch_available())

    @patch('apps.dashboard.views_mentor.requests.post')
    def test_unavailable_dispatch_never_starts_a_workflow(self,post):
        with override_settings(N8N_API_KEY=''):
            self.assertEqual(start_mentor(self.request({'max_jobs':3})).status_code,503)
        post.assert_not_called()
        self.assertFalse(MentorRun.objects.exists())

    @patch('apps.dashboard.views_mentor.api_get',return_value=ready_workflow())
    @patch('apps.dashboard.views_mentor.requests.get')
    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.services.workflow_billing.wallet')
    def test_insufficient_funds_never_dispatches(self,wallet,post,get,api):
        get.return_value.json.return_value=[{'id': 7, 'resume_confirmation': True}]
        wallet.side_effect=billing.WalletRejected('insufficient_funds')
        response=start_mentor(self.request({'max_jobs':3}))
        self.assertEqual(response.status_code,402)
        self.assertEqual(json.loads(response.content)['code'],'insufficient_funds')
        self.assertEqual(MentorRun.objects.get().status,'failed')
        post.assert_not_called()

    @patch('apps.dashboard.views_mentor.api_get',return_value=ready_workflow())
    @patch('apps.dashboard.views_mentor.requests.get')
    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.services.workflow_billing.reserve')
    def test_lost_reservation_response_keeps_lock_without_dispatch(self,reserve,post,get,api):
        get.return_value.json.return_value=[{'id': 7, 'resume_confirmation': True}]
        def lose(run):
            run.settlement_state='reserving';run.save();raise billing.WalletUnavailable()
        reserve.side_effect=lose
        response=start_mentor(self.request({'max_jobs':3}))
        self.assertEqual(response.status_code,202)
        self.assertEqual(MentorRun.objects.get().status,'unknown')
        post.assert_not_called()

    @patch('apps.dashboard.services.workflow_billing.wallet')
    @patch('apps.dashboard.services.mentor_tracking.api_get',return_value={'status':'success'})
    def test_completion_settles_verified_results_once(self,api,wallet):
        run=self.make_run();wallet.return_value=self.receipt(run)
        reconcile(run,force=True)
        self.assertEqual(run.status,'completed')
        self.assertEqual(run.result_ids,[42])
        self.assertEqual(run.captured_cents,200)
        self.assertEqual(run.released_cents,400)
        reconcile(run,force=True)
        wallet.assert_called_once_with(7,'settle',p_request_id=str(run.pk))

    @patch('apps.dashboard.services.workflow_billing.wallet',side_effect=billing.WalletUnavailable())
    @patch('apps.dashboard.services.mentor_tracking.api_get',return_value={'status':'success'})
    def test_settlement_outage_retains_lock_and_never_invents_refund(self,api,wallet):
        run=self.make_run();reconcile(run,force=True)
        self.assertEqual(run.status,'settling');self.assertEqual(run.settlement_state,'pending')
        self.assertEqual(serialize(run)['released_cents'],0)
        from django.db import IntegrityError
        with self.assertRaises(IntegrityError):
            # The database constraint protects admission while settlement is pending.
            from django.db import transaction
            with transaction.atomic(): self.make_run()

    @patch('apps.dashboard.services.workflow_billing.wallet')
    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_cutoff_settles_even_when_execution_service_is_down(self,api,wallet):
        run=self.make_run(expires_at=timezone.now()-timedelta(seconds=1));wallet.return_value=self.receipt(run)
        reconcile(run,force=True)
        self.assertEqual(run.status,'expired');self.assertEqual(run.settlement_state,'settled')
        api.assert_not_called()

    @patch('apps.dashboard.services.workflow_billing.wallet')
    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_legacy_requests_expire_without_retroactive_charges(self,api,wallet):
        run=self.make_run(status='unknown',settlement_state='legacy',expires_at=None,created_at=timezone.now()-timedelta(hours=25))
        reconcile(run,force=True)
        self.assertEqual(run.status,'expired');wallet.assert_not_called();api.assert_not_called()

    @patch('apps.dashboard.services.workflow_billing.wallet', side_effect=billing.WalletUnavailable())
    def test_notice_acknowledgement_moves_uncertainty_to_background_recovery(self, wallet):
        attempt=uuid.uuid4();run=self.make_run(status='unknown',cancellation_attempt=attempt,cancellation_error='not_confirmed')
        response=mentor_acknowledge(self.request({'id':str(run.pk),'notice':str(attempt)}))
        self.assertEqual(response.status_code,200);run.refresh_from_db()
        self.assertEqual(run.status,'recovering');self.assertTrue(run.presentation_reset)
        self.assertTrue(run.acknowledged)

    def test_stale_notice_and_cross_owner_ack_are_rejected(self):
        run=self.make_run(cancellation_attempt=uuid.uuid4())
        self.assertEqual(mentor_acknowledge(self.request({'id':str(run.pk),'notice':str(uuid.uuid4())})).status_code,409)
        other=get_user_model().objects.create_user('other')
        request=self.request({'id':str(run.pk)});request.user=other
        self.assertEqual(mentor_acknowledge(request).status_code,404)

    def test_completion_ack_requires_corresponding_loaded_results(self):
        run=self.make_run(status='completed',settlement_state='settled',result_ids=[42,43])
        self.assertEqual(mentor_acknowledge(self.request({'id':str(run.pk),'loaded_result_ids':[42]})).status_code,409)
        self.assertEqual(mentor_acknowledge(self.request({'id':str(run.pk),'loaded_result_ids':[42,43]})).status_code,200)

    def test_prepare_next_request_preserves_unread_completion(self):
        run=self.make_run(status='completed',settlement_state='settled',result_ids=[42])
        response=mentor_acknowledge(self.request({'id':str(run.pk),'prepare_only':True}))
        self.assertEqual(response.status_code,200);run.refresh_from_db()
        self.assertTrue(run.presentation_reset);self.assertFalse(run.acknowledged)

    @patch('apps.dashboard.views_mentor.api_get',return_value=ready_workflow())
    @patch('apps.dashboard.views_mentor.requests.get')
    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.services.workflow_billing.wallet')
    def test_repeating_a_start_uuid_after_completion_never_dispatches_again(self,wallet,post,get,api):
        run=self.make_run(status='completed',settlement_state='settled')
        response=start_mentor(self.request({'max_jobs':3,'request_id':str(run.pk)}))
        self.assertEqual(response.status_code,200);post.assert_not_called();wallet.assert_not_called()

    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_processing_service_auth_failure_has_a_distinct_safe_error(self,api,post):
        run=self.make_run();response=requests.Response();response.status_code=403
        failure=requests.HTTPError('private upstream details',response=response)
        post.side_effect=failure;api.side_effect=failure
        response=mentor_stop(self.request({'id':str(run.pk),'attempt':str(uuid.uuid4())}))
        self.assertEqual(response.status_code,503)
        body=json.loads(response.content)
        self.assertEqual(body['code'],'service_auth');self.assertNotIn('private upstream',body['error'])

    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    @patch('apps.dashboard.services.mentor_tracking.api_get',return_value={'status':'success'})
    @patch('apps.dashboard.services.workflow_billing.wallet')
    def test_completed_result_wins_over_an_old_cancellation_error(self,wallet,api,post):
        run=self.make_run(cancellation_error='not_confirmed');wallet.return_value=self.receipt(run);post.return_value.status_code=200
        response=mentor_stop(self.request({'id':str(run.pk),'attempt':str(uuid.uuid4())}))
        self.assertEqual(response.status_code,200)
        self.assertEqual(json.loads(response.content)['run']['status'],'completed')

    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    @patch('apps.dashboard.services.mentor_tracking.api_get',return_value={'status':'running'})
    def test_duplicate_stop_attempt_does_not_repeat_cancellation(self,api,post):
        run=self.make_run();attempt=str(uuid.uuid4())
        response=mentor_stop(self.request({'id':str(run.pk),'attempt':attempt}))
        self.assertEqual(response.status_code,503)
        response=mentor_stop(self.request({'id':str(run.pk),'attempt':attempt}))
        self.assertEqual(response.status_code,503);post.assert_called_once()

    @patch('apps.dashboard.services.workflow_billing.wallet')
    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    @patch('apps.dashboard.services.mentor_tracking.api_get',return_value={'status':'canceled'})
    def test_confirmed_cancellation_settles_partial_results(self,api,post,wallet):
        post.return_value.status_code=200
        run=self.make_run();wallet.return_value=self.receipt(run)
        cancel_run(run)
        self.assertEqual(run.status,'stopped');self.assertEqual(run.result_ids,[42]);self.assertEqual(run.captured_cents,200)

    @patch('apps.dashboard.management.commands.reconcile_workflows.reconcile')
    def test_worker_reconciles_without_a_browser_and_releases_lease(self,check):
        run=self.make_run();call_command('reconcile_workflows',once=True,stdout=StringIO())
        check.assert_called_once();run.refresh_from_db();self.assertIsNone(run.lease_until)

    @patch('apps.dashboard.services.mentor_tracking.api_get')
    def test_stale_poll_cannot_revive_a_settling_request(self,api):
        run=self.make_run()
        def status(*args,**kwargs):
            MentorRun.objects.filter(pk=run.pk).update(status='settling',outcome='stopped')
            return {'status':'running'}
        api.side_effect=status
        with patch('apps.dashboard.services.workflow_billing.wallet',side_effect=billing.WalletUnavailable()):
            reconcile(run,force=True)
        self.assertEqual(run.status,'settling');self.assertEqual(run.outcome,'stopped')

    @patch('apps.dashboard.services.workflow_billing.wallet',side_effect=billing.WalletUnavailable())
    def test_stop_preview_outage_does_not_guess_financial_amounts(self,wallet):
        run=self.make_run()
        self.assertEqual(mentor_stop_preview(self.request({'id':str(run.pk)})).status_code,503)

    def test_workflow_correlation_changes_only_create_metadata(self):
        tables = {'create_jobs_processed': 'jobs_processed', 'save_custom_jd': 'jobs_processed',
                  'save_custom_linkedin': 'jobs_processed', 'update_search_history': 'search_history'}
        original={'nodes':[{'name':name,'type':'n8n-nodes-base.supabase','parameters':{'tableId':table,'fieldsUi':{'fieldValues':[]}}} for name, table in tables.items()], 'connections':{'same':True}}
        changed,nodes=correlated_workflow(original)
        self.assertEqual(nodes,list(tables));self.assertEqual(changed['connections'],original['connections'])
        self.assertFalse(original['nodes'][0]['parameters']['fieldsUi']['fieldValues'])
        self.assertEqual(correlated_workflow(changed)[1],[])

    @patch('apps.dashboard.services.mentor_tracking.requests.post')
    @patch('apps.dashboard.services.workflow_billing.wallet')
    def test_undispatched_request_cancels_locally_and_settles(self, wallet, post):
        run = self.make_run(execution_id='')
        wallet.return_value = self.receipt(run)
        cancel_run(run)
        self.assertEqual(run.status, 'stopped')
        self.assertEqual(run.outcome, 'stopped')
        post.assert_not_called()

    @patch('apps.dashboard.views_mentor.api_get', return_value=ready_workflow())
    @patch('apps.dashboard.views_mentor.requests.get')
    @patch('apps.dashboard.views_mentor.requests.post')
    @patch('apps.dashboard.services.workflow_billing.reserve')
    def test_cancellation_before_dispatch_prevents_webhook_send(self, reserve, post, get, api):
        get.return_value.json.return_value = [{'id': 7, 'resume_confirmation': True}]
        def cancel_before_dispatch(run):
            MentorRun.objects.filter(pk=run.pk).update(status='stopped', outcome='stopped')
        reserve.side_effect = cancel_before_dispatch
        response = start_mentor(self.request({'max_jobs': 1}))
        self.assertEqual(response.status_code, 200)
        post.assert_not_called()

    @patch('apps.dashboard.views_mentor.api_get', return_value=ready_workflow())
    @patch('apps.dashboard.views_mentor.requests.get')
    @patch('apps.dashboard.views_mentor.dispatch')
    @patch('apps.dashboard.services.workflow_billing.wallet')
    def test_definite_non_delivery_releases_reservation_instead_of_unknown(self, wallet, dispatch, get, api):
        from .services.webhook_dispatch import DispatchNotSent
        get.return_value.json.return_value = [{'id': 7, 'resume_confirmation': True}]
        dispatch.side_effect = DispatchNotSent()
        def receipt(profile, operation, **kwargs):
            return dict(unit_cents=200, reserved_cents=200, captured_cents=0,
                        released_cents=200 if operation == 'settle' else 0,
                        result_ids=[], expires_at=(timezone.now()+timedelta(hours=24)).isoformat(),
                        settled_at=timezone.now().isoformat() if operation == 'settle' else None)
        wallet.side_effect = receipt
        response = start_mentor(self.request({'max_jobs': 1}))
        self.assertEqual(response.status_code, 503)
        run = MentorRun.objects.get()
        self.assertEqual(run.status, 'failed')
        self.assertEqual(run.settlement_state, 'settled')
        self.assertEqual(run.released_cents, 200)
        self.assertEqual(run.captured_cents, 0)
