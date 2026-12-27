"""Authenticated resume onboarding endpoints."""
import json
import logging
import tempfile
from pathlib import Path
from uuid import UUID, uuid4

import pymupdf4llm
import requests
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .models import ResumeOnboarding
from .services import resume_onboarding as resume

logger = logging.getLogger(__name__)
MAX_PDF_BYTES = 10 * 1024 * 1024
MAX_TEXT_LENGTH = 50_000


def error(message, code):
    return JsonResponse({'error': message}, status=code)


def locked_run(user):
    run, _ = ResumeOnboarding.objects.select_for_update().get_or_create(user=user)
    return run


def read_body(request):
    try:
        value = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return {}
    return value if isinstance(value, dict) else {}


def stage_pdf(file):
    # Close before conversion so PyMuPDF can reopen the file on Windows.
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / 'resume.pdf'
        with path.open('wb') as stream:
            for chunk in file.chunks():
                stream.write(chunk)
        text = pymupdf4llm.to_markdown(str(path)).strip()
    if not text or len(text) > MAX_TEXT_LENGTH:
        raise ValueError('PDF has no usable text or exceeds the extracted text limit')
    return text


@login_required
@never_cache
@require_http_methods(['GET', 'POST', 'DELETE'])
def onboarding(request, action='status'):
    try:
        if action == 'status' and request.method == 'GET':
            return JsonResponse(resume.status(request.user))
        if action == 'draft' and request.method in ('POST', 'DELETE'):
            return draft(request)
        if action == 'send' and request.method == 'POST':
            return submit(request)
        if action == 'cancel' and request.method == 'POST':
            return cancel(request)
        if action == 'notice' and request.method == 'POST':
            claimed = ResumeOnboarding.objects.filter(
                user=request.user, confirmed_at__isnull=False, notice_seen_at__isnull=True,
            ).update(notice_seen_at=timezone.now())
            return JsonResponse({'claimed': bool(claimed)})
        return error('Method not allowed.', 405)
    except (requests.RequestException, ValueError, KeyError, TypeError):
        logger.warning('Resume onboarding service unavailable for user %s', request.user.pk)
        return error('We couldn’t check your resume right now. Please try again.', 503)


def draft(request):
    text = ''
    filename = ''
    file_size = None
    if request.method == 'POST':
        file = request.FILES.get('resume')
        if not file or Path(file.name).suffix.lower() != '.pdf':
            return error('Choose a PDF file for your resume.', 415)
        if file.size > MAX_PDF_BYTES:
            return error('This PDF exceeds the 10 MB limit.', 413)
        try:
            text = stage_pdf(file)
        except Exception:
            return error('We couldn’t read this PDF. Try another file or write your resume.', 422)
        filename = file.name
        file_size = file.size
    profile_flags = resume.flags(request.user)
    with transaction.atomic():
        run = locked_run(request.user)
        if run.phase in (*resume.ACTIVE, 'review') or run.attempts:
            return error('This resume has already been sent. Check its status before editing.', 409)
        if profile_flags['resume_analysis'] or profile_flags['resume_confirmation']:
            return error('Your resume has already been analyzed.', 409)
        if request.method == 'DELETE' and request.GET.get('id') != str(run.draft_id):
            return error('This draft has changed. Refresh and try again.', 409)
        run.phase = 'draft' if text else 'idle'
        run.source = 'pdf' if text else ''
        run.draft_id = uuid4() if text else None
        run.filename = filename
        run.file_size = file_size
        run.content = text
        run.error = ''
        run.save()
    return JsonResponse(resume.status(request.user, run, profile_flags=profile_flags))


def submit(request):
    body = read_body(request)
    try:
        draft_id = UUID(str(body.get('id')))
    except (ValueError, TypeError):
        return error('Refresh your resume draft and try again.', 400)
    retry = body.get('retry') is True
    profile_flags = resume.INTAKE_FLAGS if retry else resume.flags(request.user)
    with transaction.atomic():
        run = locked_run(request.user)
        if run.cancelled_submission_id == draft_id:
            return error('This submission was cancelled. Send your current draft to start again.', 409)
        if retry and (run.phase == 'review' or run.confirmed_at):
            return JsonResponse(resume.status(request.user, run))
        if run.phase in (*resume.ACTIVE, 'review') or run.confirmed_at:
            return JsonResponse(resume.status(request.user, run, profile_flags=profile_flags))
        if profile_flags['resume_analysis'] or profile_flags['resume_confirmation']:
            return JsonResponse(resume.status(request.user, run, profile_flags=profile_flags))
        if run.phase == 'failed' and run.attempts >= resume.MAX_ATTEMPTS:
            return error('Resume analysis reached three attempts. Return to your saved draft to continue.', 409)
        source = body.get('source')
        if retry:
            if run.phase != 'failed' or run.draft_id != draft_id or not run.content:
                return error('This analysis cannot be retried right now.', 409)
            run.draft_id = uuid4()
        elif run.phase == 'failed':
            return error('Use Retry to send the existing resume again.', 409)
        elif source == 'pdf' and run.source == 'pdf' and run.draft_id == draft_id:
            pass
        elif source == 'write':
            text = body.get('text')
            if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT_LENGTH:
                return error('Enter your resume in 50,000 characters or fewer.', 400)
            run.source = source
            run.filename = ''
            run.file_size = None
            run.content = text.strip()
            run.draft_id = draft_id
        else:
            return error('Choose a PDF or write your resume before sending.', 400)
        resume.enqueue(run, retry=retry)
    return JsonResponse(resume.status(request.user, run, profile_flags=profile_flags), status=202)


def cancel(request):
    try:
        submission_id = UUID(str(read_body(request).get('id')))
    except (ValueError, TypeError):
        return error('Refresh your resume status and try again.', 400)
    with transaction.atomic():
        run = ResumeOnboarding.objects.select_for_update().filter(user=request.user).first()
        if not run or not resume.cancel_submission(run, submission_id):
            return error('This analysis has already changed or is finishing. Check its status.', 409)
        return JsonResponse(resume.status(request.user, run, profile_flags=resume.INTAKE_FLAGS))
