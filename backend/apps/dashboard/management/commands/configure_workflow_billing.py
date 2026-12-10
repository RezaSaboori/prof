import json
from pathlib import Path
import requests
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from apps.core.n8n import cloudflare_headers
from apps.dashboard.services.workflow_correlation import correlated_workflow


class Command(BaseCommand):
    help = 'Review or apply request correlation only; never executes a workflow.'
    def add_arguments(self,parser):
        parser.add_argument('--apply',action='store_true')
    def handle(self,*args,**options):
        session = requests.Session()
        def read(path):
            url = settings.N8N_API_URL.rstrip('/')+path
            for attempt in range(3):
                try:
                    response = session.get(url,headers={**cloudflare_headers(url),'X-N8N-API-KEY':settings.N8N_API_KEY},timeout=(10,20))
                    response.raise_for_status()
                    return response.json()
                except (requests.RequestException,ValueError) as exc:
                    if attempt == 2:
                        raise CommandError('Could not read workflow metadata; no further edit was attempted.') from exc
        workflow = read('/workflows/'+settings.N8N_SEARCH_WORKFLOW_ID)
        try:
            result,changed = correlated_workflow(workflow)
        except ValueError as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write('Metadata additions: '+(', '.join(changed) or 'already configured'))
        if not options['apply']:
            return
        backup = settings.REPO_ROOT/'.codex'/'workflow-backups'
        backup.mkdir(parents=True,exist_ok=True)
        # The backup may include credential references; keep it in ignored .codex.
        if workflow.get('activeVersionId') and workflow['activeVersionId'] != workflow['versionId']:
            previous = backup/(workflow['id']+'-'+workflow['activeVersionId']+'.json')
            if not previous.exists():
                raise CommandError('Unpublished workflow edits require review before metadata publication.')
            safe,_ = correlated_workflow(json.loads(previous.read_text(encoding='utf-8')))
            if any(safe[key] != result[key] for key in ('nodes','connections','settings')):
                raise CommandError('Unpublished workflow edits differ from this metadata patch.')
        else:
            (backup/(workflow['id']+'-'+workflow['versionId']+'.json')).write_text(json.dumps(workflow),encoding='utf-8')
        # Refuse to overwrite a workflow edited during review.
        if read('/workflows/'+workflow['id'])['versionId'] != workflow['versionId']:
            raise CommandError('Workflow changed during review. Run this command again.')
        url = settings.N8N_API_URL.rstrip('/')+'/workflows/'+workflow['id']
        body = {key:result[key] for key in ('name','nodes','connections','settings')}
        # Returned by this deployment but absent from its public write schema.
        # n8n merges accepted settings into the existing workflow settings.
        body['settings'] = {key:value for key,value in result['settings'].items() if key != 'timeSavedMode'}
        if changed:
            try:
                response = session.put(url,json=body,headers={**cloudflare_headers(url),'X-N8N-API-KEY':settings.N8N_API_KEY},timeout=(10,30))
                if not response.ok:
                    try:
                        detail = response.json().get('message','')
                    except ValueError:
                        detail = ''
                    raise CommandError('Workflow metadata update failed (HTTP '+str(response.status_code)+'). '+str(detail)[:500])
            except requests.RequestException as exc:
                raise CommandError('Metadata update response was lost. Re-run to read back before any further edit.') from exc
        updated = read('/workflows/'+workflow['id'])
        verified,remaining = correlated_workflow(updated)
        if remaining or verified['nodes'] != result['nodes']:
            raise CommandError('Workflow read-back did not match the proposed nodes.')
        if verified['connections'] != result['connections'] or verified['settings'] != result['settings']:
            raise CommandError('Workflow settings or connections changed. Keep paid dispatch disabled and review the backup.')
        if workflow.get('active') and updated.get('activeVersionId') != updated['versionId']:
            publication = session.post(url+'/activate',json={'versionId':updated['versionId']},
                headers={**cloudflare_headers(url),'X-N8N-API-KEY':settings.N8N_API_KEY},timeout=(10,30))
            if not publication.ok:
                raise CommandError('Metadata was saved but publication failed. Dispatch remains unavailable until the published metadata passes verification.')
            updated = read('/workflows/'+workflow['id'])
            if 'activeVersionId' in updated and updated['activeVersionId'] != updated['versionId']:
                raise CommandError('Published version did not match. Dispatch remains unavailable until the published metadata passes verification.')
        self.stdout.write(self.style.SUCCESS('Request correlation verified; no workflow was executed.'))
