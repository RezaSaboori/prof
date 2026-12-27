"""Exercise startup/cleanup without launching workers or external workflows."""
import subprocess
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings
from django.core.management import get_commands
from .management.commands.runserver import Command, StaticRunserver


@override_settings(DEBUG=True, WORKFLOW_WORKER_AUTOSTART=True, WORKFLOW_WORKER_INTERVAL=30)
class WorkerStartupTests(SimpleTestCase):
    def test_command_is_selected(self):
        self.assertEqual(get_commands()['runserver'], 'apps.dashboard')

    @staticmethod
    def serve(command, **options):
        command.get_handler(**options)
        command.get_handler(**options)

    @patch.object(StaticRunserver, 'get_handler')
    @patch('apps.dashboard.management.commands.runserver.subprocess.Popen')
    def test_starts_once_and_stops_on_exit(self, popen, handler):
        popen.return_value.poll.return_value = None
        with patch.object(StaticRunserver, 'inner_run', self.serve):
            Command().inner_run()
        popen.assert_called_once()
        self.assertEqual(popen.call_args.args[0][-3:], ['reconcile_workflows', '--interval', '30'])
        popen.return_value.terminate.assert_called_once()
        popen.return_value.wait.assert_called_once_with(timeout=5)

    @patch.object(StaticRunserver, 'get_handler')
    @patch('apps.dashboard.management.commands.runserver.subprocess.Popen')
    def test_disabled_or_non_debug_never_starts(self, popen, handler):
        for config in ({'DEBUG': False}, {'WORKFLOW_WORKER_AUTOSTART': False}):
            with override_settings(**config), patch.object(StaticRunserver, 'inner_run', self.serve):
                Command().inner_run()
        popen.assert_not_called()

    @patch.object(StaticRunserver, 'get_handler')
    @patch('apps.dashboard.management.commands.runserver.atexit.register')
    @patch('apps.dashboard.management.commands.runserver.subprocess.Popen')
    def test_autoreloader_exit_registers_idempotent_cleanup(self, popen, register, handler):
        command = Command()
        command._workflow_worker = None
        popen.return_value.poll.return_value = None
        command.get_handler()
        register.assert_called_once_with(command._stop_worker)
        command._stop_worker()
        command._stop_worker()
        popen.return_value.terminate.assert_called_once()

    @patch.object(StaticRunserver, 'get_handler')
    @patch('apps.dashboard.management.commands.runserver.subprocess.Popen')
    def test_reload_exit_cleans_up_and_kills_unresponsive_worker(self, popen, handler):
        popen.return_value.poll.return_value = None
        popen.return_value.wait.side_effect = [subprocess.TimeoutExpired('worker', 5), None]
        def reloading(command, **options):
            command.get_handler(**options)
            raise SystemExit(3)
        with patch.object(StaticRunserver, 'inner_run', reloading), self.assertRaises(SystemExit):
            Command().inner_run()
        popen.return_value.kill.assert_called_once()
