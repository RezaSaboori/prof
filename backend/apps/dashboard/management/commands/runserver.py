"""Start the optional local reconciliation process with the serving process."""
import atexit
import os
import subprocess
import sys

from django.conf import settings
from django.contrib.staticfiles.management.commands.runserver import Command as StaticRunserver


class Command(StaticRunserver):
    def inner_run(self, *args, **options):
        # Django's autoreloader calls inner_run only in the serving process.
        # Starting here, rather than AppConfig.ready(), avoids spawning workers
        # for migrations, tests, production web workers or the reloader parent.
        self._workflow_worker = None
        try:
            return super().inner_run(*args, **options)
        finally:
            self._stop_worker()
            atexit.unregister(self._stop_worker)

    def _stop_worker(self):
        worker = self._workflow_worker
        self._workflow_worker = None
        if worker is not None and worker.poll() is None:
            worker.terminate()
            try:
                worker.wait(timeout=5)
            except subprocess.TimeoutExpired:
                worker.kill()
                worker.wait()

    def get_handler(self, *args, **options):
        handler = super().get_handler(*args, **options)
        # get_handler runs after Django's startup checks. The subprocess uses
        # the same interpreter, environment, settings and database as runserver.
        if settings.DEBUG and settings.WORKFLOW_WORKER_AUTOSTART and self._workflow_worker is None:
            self._workflow_worker = subprocess.Popen(
                [sys.executable, '-u', str(settings.BASE_DIR / 'manage.py'),
                 'reconcile_workflows', '--interval', str(settings.WORKFLOW_WORKER_INTERVAL)],
                cwd=settings.BASE_DIR,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0,
            )
            # Autoreload can exit its main thread while inner_run is still in
            # a daemon thread; its finally block alone cannot clean up then.
            atexit.register(self._stop_worker)
            self.stdout.write('Started local workflow reconciliation worker.')
        return handler
