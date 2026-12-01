"""Local-only browser fixture. Never connects to Supabase, Stripe or n8n."""
import json
import os
import sys
from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / 'backend'))
sys.path.insert(0, str(REPO_ROOT / 'venv' / 'Lib' / 'site-packages'))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'prof.settings')
import django
django.setup()
from django.conf import settings
from django.contrib.auth.models import User
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.csrf import csrf_protect
from django.core.management import call_command

PROFILE = {'name': 'Jane Doe', 'phone': '+1 555 0100', 'linkedin': 'https://linkedin.com/in/jane', 'website': '', 'location': 'San Francisco', 'skills': ['Python', 'SQL'], 'education': [], 'certifications': [], 'experience': [], 'work_style': ['Remote'], 'blocked_industries': [], 'blocked_companies': [], 'blocked_titles': [], 'blocked_details': []}
JOBS = [{'id': 42, 'title': 'Senior Software Engineer', 'company': 'Example Company', 'location': 'Remote', 'score': 95, 'paid': 1, 'is_available': True, 'salary': '$180,000–$220,000', 'date_posted_display': 'Today', 'date_posted_sort': '2026-12-01', 'qualifications_title': 'The opportunity', 'qualifications_text': 'Build useful software with a thoughtful team.', 'score_analysis': '## Strong match\nYour Python experience aligns with the role.', 'resume': '# Jane Doe\nSoftware engineer.', 'cover_letter': 'Dear hiring team,\nI would love to join your team.'}, {'id': 43, 'title': 'Platform Engineer', 'company': 'Another Company', 'location': 'London', 'score': 88, 'paid': 0, 'is_available': True, 'salary': '$160,000', 'qualifications_text': 'Reliable systems.'}]
RUN = {'status': 'idle'}
DOCUMENTS = {}
RESUME_STATUS = 3
INITIAL_PROFILE = json.loads(json.dumps(PROFILE))
INITIAL_JOBS = json.loads(json.dumps(JOBS))

class FixturePin:
    def __init__(self, get_response): self.get_response = get_response
    def __call__(self, request):
        request.session['site_pin_verified'] = request.COOKIES.get('prof_fixture_pin') == '1'
        return self.get_response(request)

class FixtureUser:
    def __init__(self, get_response): self.get_response = get_response
    def __call__(self, request):
        if request.COOKIES.get('prof_fixture_authenticated') == '1':
            request.user = User(id=123, username='jane', first_name='Jane', email='jane@example.com')
        return self.get_response(request)

@csrf_protect
def fixture_api(request, rest):
    global RUN, RESUME_STATUS
    if rest == 'fixture/reset/':
        PROFILE.clear(); PROFILE.update(json.loads(json.dumps(INITIAL_PROFILE)))
        JOBS[:] = json.loads(json.dumps(INITIAL_JOBS))
        DOCUMENTS.clear(); RUN = {'status': 'idle'}; RESUME_STATUS = 3
        return JsonResponse({'ok': True})
    body = json.loads(request.body or '{}') if request.content_type == 'application/json' else {}
    if rest == 'jobs/': return JsonResponse({'jobs': JOBS})
    if rest in ('user-info/', 'user-info/personal/'): return JsonResponse(PROFILE)
    if rest == 'user-info/save/': PROFILE.update(body); return JsonResponse({'ok': True})
    if rest == 'balance/': return JsonResponse({'balance': '25.00'})
    if rest == 'stripe/checkout/': return JsonResponse({'error': 'Fixture payment unavailable.'}, status=503)
    if rest == 'resume-status/': return JsonResponse({'original_resume_status': RESUME_STATUS})
    if rest == 'resume-status/set/': RESUME_STATUS = body['original_resume_status']; return JsonResponse({'ok': True})
    if rest == 'upload-resume/': return JsonResponse({'status': 'ok'})
    if rest == 'company-logo/': return JsonResponse({'url': ''})
    if rest == 'mentor/status/': return JsonResponse({'run': RUN})
    if rest in ('mentor/start/', 'jobs/custom/start/'):
        RUN = {'id': 'fixture-run', 'status': 'running', 'mode': 'custom' if rest.startswith('jobs') else 'mentor', 'input_url': body.get('input', ''), 'message': 'Seeking the right jobs for you.', 'acknowledged': False}
        return JsonResponse({'success': True, 'run': RUN})
    if rest == 'mentor/stop/': RUN = {**RUN, 'status': 'stopped', 'acknowledged': True}; return JsonResponse({'success': True, 'run': RUN})
    if rest == 'mentor/acknowledge/': RUN['acknowledged'] = True; return JsonResponse({'success': True})
    if rest in ('jobs/unlock/', 'jobs/decline/'):
        for job in JOBS:
            if str(job['id']) == str(body['id']): job['paid'] = 1 if rest == 'jobs/unlock/' else 2
        return JsonResponse({'ok': True})
    if rest.startswith('jobs/document/'):
        job_id, field = str(body.get('id', request.GET.get('id'))), body.get('field', request.GET.get('field'))
        job = next(j for j in JOBS if str(j['id']) == job_id)
        key = (job_id, field)
        if key not in DOCUMENTS:
            DOCUMENTS[key] = {'job_id': job_id, 'field': field, 'saved_value': job.get(field, ''), 'saved_revision_id': 1, 'latest_revision_id': 1, 'open_revision_id': 1, 'latest_status': 'ready', 'latest_dismissed': False, 'processing': False, 'revisions': [{'id': 1, 'version': 1, 'content': job.get(field, ''), 'metadata': {'status': 'ready'}}]}
        state = DOCUMENTS[key]
        if rest.endswith('save/'):
            state['saved_value'] = body['value']; state['saved_revision_id'] = body.get('current_revision_id') or 1
            job[field] = body['value']
        elif rest.endswith('/revision/'):
            rid = len(state['revisions']) + 1
            state['revisions'].append({'id': rid, 'version': rid, 'content': body['current_value'] + '\nRevised for this role.', 'metadata': {'status': 'ready'}})
            state['latest_revision_id'] = state['open_revision_id'] = rid
        elif rest.endswith('/dismiss/'):
            state['open_revision_id'] = state['saved_revision_id']; state['latest_dismissed'] = True
        return JsonResponse({'ok': True, **state})
    return JsonResponse({'success': True})

if __name__ == '__main__':
    settings.SESSION_ENGINE = 'django.contrib.sessions.backends.signed_cookies'
    settings.MIDDLEWARE.insert(settings.MIDDLEWARE.index('apps.core.middleware.SitePinMiddleware'), '__main__.FixturePin')
    settings.MIDDLEWARE.insert(settings.MIDDLEWARE.index('apps.core.middleware.FrontendApiMiddleware'), '__main__.FixtureUser')
    import prof.urls
    prof.urls.urlpatterns[0:0] = [path('dashboard/api/<path:rest>', fixture_api), path('dashboard/webhook/<path:rest>', fixture_api)]
    from apps.dashboard.services import job_list
    job_list.list_jobs = lambda *args: JOBS
    call_command('runserver', '127.0.0.1:18763', use_reloader=False)
