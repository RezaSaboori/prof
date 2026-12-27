import json
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from .models import MentorRun
from .services.failure_recovery import archive_unresolved, finish_recovery
from .services.workflow_billing import WalletUnavailable


class FailureRecoveryTests(TestCase):
    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        setting = override_settings(REPO_ROOT=Path(self.directory.name))
        setting.enable(); self.addCleanup(setting.disable)
        self.user = get_user_model().objects.create_user('recovery-archive')
        self.run = MentorRun.objects.create(user=self.user, max_jobs=1, status='unknown',
            profile_id=7, settlement_state='reserved', reserved_cents=200,
            dispatch_attempted_at=timezone.now())

    def settled(self, run):
        run.settlement_state = 'settled'
        run.released_cents = 200
        run.save(update_fields=['settlement_state', 'released_cents'])

    @patch('apps.dashboard.services.workflow_billing.settle')
    def test_archive_logs_and_frees_active_slot_after_settlement(self, settle):
        settle.side_effect = self.settled
        archive_unresolved(self.run, 'unlocated')
        self.assertEqual(self.run.status, 'archived')
        self.assertEqual(self.run.released_cents, 200)
        report = json.loads((Path(self.directory.name)/'logs'/f'{self.run.pk}.json').read_text())
        self.assertEqual(report['state']['status'], 'unknown')
        self.assertFalse(report['remote_stop_confirmed'])
        self.assertNotIn('input_url', report['state'])
        MentorRun.objects.create(user=self.user, max_jobs=1, status='starting')

    @patch('apps.dashboard.services.workflow_billing.settle')
    def test_wallet_failure_keeps_durable_recovery_without_interactive_lock(self, settle):
        settle.side_effect = WalletUnavailable()
        archive_unresolved(self.run, 'unlocated')
        self.assertEqual(self.run.status, 'recovering')
        self.assertEqual(self.run.released_cents, 0)
        settle.side_effect = self.settled
        finish_recovery(self.run)
        self.assertEqual(self.run.status, 'archived')

    @patch('apps.dashboard.services.failure_recovery.tempfile.mkstemp', side_effect=OSError('disk full'))
    def test_report_failure_does_not_discard_request(self, write):
        with self.assertRaises(OSError):
            archive_unresolved(self.run, 'unlocated')
        self.run.refresh_from_db()
        self.assertEqual(self.run.status, 'unknown')

    @patch('apps.dashboard.services.workflow_billing.settle')
    @patch('apps.dashboard.services.mentor_tracking.api_get', return_value={'data': []})
    def test_old_unknown_request_is_automatically_archived(self, api, settle):
        from .services.mentor_tracking import reconcile
        settle.side_effect = self.settled
        MentorRun.objects.filter(pk=self.run.pk).update(created_at=timezone.now()-timedelta(minutes=6))
        self.run.refresh_from_db()
        reconcile(self.run, force=True)
        self.assertEqual(self.run.status, 'archived')
