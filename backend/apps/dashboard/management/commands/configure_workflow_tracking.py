"""Review/apply the execution handshake independently of financial metadata."""
import json
from functools import partial
from urllib.parse import urlsplit

import requests
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from apps.core.n8n import cloudflare_headers
from apps.dashboard.services.mentor_tracking import api_get
from apps.dashboard.services.workflow_correlation import tracked_job_search
from apps.dashboard.services.workflow_tracking import tracked_preprocessing, tracked_workflow


class Command(BaseCommand):
    help = 'Review immediate execution acknowledgements; use --apply to save and publish. Never starts jobs.'

    def add_arguments(self, parser):
        parser.add_argument('--apply', action='store_true')
        target = parser.add_mutually_exclusive_group()
        target.add_argument('--auto-search', action='store_true',
                            help='Target the legacy auto_search workflow and its /mentor webhook.')
        target.add_argument('--preprocessing', action='store_true',
                            help='Target the resume preprocessing workflow.')

    def handle(self, *args, **options):
        prepare = tracked_workflow
        if options['preprocessing']:
            workflow_id = settings.N8N_RESUME_WORKFLOW_ID
            route = urlsplit(settings.N8N_PREPROCESSING_URL).path.partition('/webhook/')[2].strip('/')
            prepare = partial(tracked_preprocessing, route=route)
        elif options['auto_search']:
            workflow_id = settings.N8N_AUTO_SEARCH_WORKFLOW_ID
        else:
            workflow_id = settings.N8N_SEARCH_WORKFLOW_ID
            prepare = tracked_job_search
        if not workflow_id:
            raise CommandError('Configure the target workflow ID first.')
        current = api_get('/workflows/' + workflow_id)
        if not current.get('active') or current.get('activeVersionId') != current.get('versionId'):
            raise CommandError('Review unpublished workflow changes before applying execution tracking.')
        try:
            proposed, changes = prepare(current)
        except ValueError as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write('Execution tracking changes: ' + (', '.join(changes) or 'already configured'))
        if not options['apply'] or not changes:
            return
        directory = settings.REPO_ROOT / '.codex' / 'workflow-backups'
        directory.mkdir(parents=True, exist_ok=True)
        (directory / (workflow_id + '-' + current['versionId'] + '-tracking.json')).write_text(
            json.dumps(current), encoding='utf-8')
        if api_get('/workflows/' + workflow_id)['versionId'] != current['versionId']:
            raise CommandError('Workflow changed during review; no update sent.')
        url = settings.N8N_API_URL.rstrip('/') + '/workflows/' + workflow_id
        headers = {**cloudflare_headers(url), 'X-N8N-API-KEY': settings.N8N_API_KEY}
        body = {key: proposed[key] for key in ('name', 'nodes', 'connections', 'settings')}
        body['settings'] = {key: value for key, value in body['settings'].items() if key != 'timeSavedMode'}
        response = requests.put(url, json=body, headers=headers, timeout=(5, 20), allow_redirects=False)
        if not 200 <= response.status_code < 300:
            raise CommandError('Tracking update failed: HTTP ' + str(response.status_code))
        saved = api_get('/workflows/' + workflow_id)
        if prepare(saved)[1] or saved['nodes'] != proposed['nodes'] or saved['connections'] != proposed['connections']:
            raise CommandError('Tracking read-back did not match; review backup before publication.')
        response = requests.post(url + '/activate', json={'versionId': saved['versionId']},
                                 headers=headers, timeout=(5, 20), allow_redirects=False)
        if not 200 <= response.status_code < 300:
            raise CommandError('Tracking saved but not published: HTTP ' + str(response.status_code))
        published = api_get('/workflows/' + workflow_id)
        if published.get('activeVersionId') != saved['versionId']:
            raise CommandError('Publication could not be confirmed.')
        self.stdout.write(self.style.SUCCESS('Execution tracking published. No job was executed.'))
