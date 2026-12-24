"""Read-only connection check, suitable for a Render backend shell."""
import requests
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.dashboard.services.mentor_tracking import api_get
from apps.dashboard.services.workflow_correlation import validate_dispatch_workflow


class Command(BaseCommand):
    help = 'Check n8n API credentials and search workflows without executing them.'

    def handle(self, *args, **options):
        if not settings.N8N_API_KEY:
            raise CommandError('Set N8N_API_KEY in the backend environment.')
        try:
            legacy = api_get('/workflows/' + settings.N8N_AUTO_SEARCH_WORKFLOW_ID)
            workflow = api_get('/workflows/' + settings.N8N_SEARCH_WORKFLOW_ID)
            api_get('/executions', limit=1)
        except requests.HTTPError as error:
            raise CommandError(
                f'n8n returned HTTP {error.response.status_code}; check Cloudflare and n8n credentials.'
            ) from None
        except (requests.RequestException, ValueError):
            raise CommandError('Cannot read n8n API; check backend credentials and connectivity.') from None
        self.stdout.write(f"auto_search: accessible ({'active' if legacy.get('active') else 'inactive'})")
        for route in ('search', 'custom'):
            try:
                validate_dispatch_workflow(workflow, route)
            except ValueError as exc:
                raise CommandError(f'/{route}: {exc}') from exc
            self.stdout.write(f'/{route}: published workflow passed dispatch validation')
        self.stdout.write(self.style.SUCCESS('Execution tracking API is accessible. No workflows were started.'))
