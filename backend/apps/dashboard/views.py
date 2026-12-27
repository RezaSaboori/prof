from decimal import Decimal
import requests
import logging
import json
from urllib3.util.retry import Retry
from requests.adapters import HTTPAdapter
from apps.core.frontend import frontend_response
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from django.views.decorators.csrf import ensure_csrf_cookie
from django.contrib.auth.decorators import login_required
from django.conf import settings
from django.db import transaction
import os
from django.views.decorators.http import require_POST
from django.conf import settings

from apps.dashboard.services import (
    company_research_service,
    job_applicants_service,
    job_date_posted_service,
    job_document_revision_service,
    job_qualification_service,
    logo_service,
    resume_onboarding,
    score_rationale_service,
)
from apps.dashboard.services.search_preferences import PREFERENCE_LABELS
from .models import ResumeOnboarding

logger = logging.getLogger(__name__)

# ── Module-level Session with retry + connection pooling ──────────────────────
# One session is reused across all requests (keep-alive, connection pool).
# Retry only on transient errors: connection resets, timeouts, 502/503/504.
# backoff_factor=0.5 means: 0.5s, 1s, 2s between attempts (exponential).
_retry_strategy = Retry(
    total=3,
    connect=3,
    read=3,
    backoff_factor=0.5,
    status_forcelist=[502, 503, 504],
    allowed_methods=["GET", "POST", "HEAD"],
    raise_on_status=False,
)
_http_adapter = HTTPAdapter(
    max_retries=_retry_strategy,
    pool_connections=10,
    pool_maxsize=20,
)
_session = requests.Session()
_session.mount("https://", _http_adapter)
_session.mount("http://",  _http_adapter)


def _supabase_headers():
    return {
        'apikey':        settings.SUPABASE_SERVICE_ROLE_KEY,
        'Authorization': f'Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}',
        'Content-Type':  'application/json',
    }


@login_required
def index(request):
    return frontend_response(request, page='dashboard')


@login_required
def profile(request):
    return frontend_response(request, page='profile')


PROFILE_PERSONAL_COLUMNS = {
    'name': 'name',
    'phone': 'subheader3',
    'email': 'email',
    'linkedin': 'subheader2',
    'location': 'subheader4',
}


def _profile_education(records):
    def order(record):
        try:
            year = int(record['start_year'])
        except (TypeError, ValueError):
            return (True, 0, record['id'])
        return (False, year, record['id'])

    for record in records:
        honors = record.get('honors')
        try:
            tags = json.loads(honors) if honors else []
        except ValueError:
            tags = None
        record['honors'] = tags if isinstance(tags, list) else [honors]
    return sorted(records, key=order)


@login_required
@require_http_methods(['GET'])
def api_user_info_get(request):
    """Proxy GET — fetch user_info row for the logged-in user."""
    email = request.user.email
    params = {'email': f'eq.{email}', 'limit': 1}
    preferences_only = request.GET.get('scope') == 'search-preferences'
    if preferences_only:
        params['select'] = ','.join(PREFERENCE_LABELS)
    try:
        resp = _session.get(
            f'{settings.SUPABASE_URL}/rest/v1/user_info',
            params=params,
            headers=_supabase_headers(),
            timeout=(5, 15),  # (connect timeout, read timeout)
        )
        if not resp.ok:
            logger.error(f'Supabase GET error {resp.status_code}: {resp.text}')
            return JsonResponse(
                {'error': f'Supabase {resp.status_code}', 'detail': resp.text},
                status=502,
            )
        rows = resp.json()
        if not rows:
            return JsonResponse({}, safe=False)

        row = rows[0]

        # Parse JSON-string columns into real Python objects
        JSON_COLUMNS = [
            'education', 'certifications', 'experiences', 'skills',
            'blocked_industries', 'work_style', 'blocked_companies',
            'blocked_titles', 'blocked_details',
        ]
        for col in JSON_COLUMNS:
            val = row.get(col)
            if isinstance(val, str):
                try:
                    row[col] = json.loads(val)
                except (json.JSONDecodeError, ValueError):
                    row[col] = []

        # Rename 'experiences' → 'experience' to match what the JS expects
        if not preferences_only:
            row['experience'] = row.pop('experiences', [])
            row.update({field: row.get(column) for field, column in PROFILE_PERSONAL_COLUMNS.items()})
            if row.get('id') is not None:
                education_response = _session.get(
                    f'{settings.SUPABASE_URL}/rest/v1/user_educations',
                    params={
                        'user_id': f"eq.{row['id']}",
                        'select': 'id,degree,major,institution,start_year,end_year,graduated,gpa,honors,activities',
                        'order': 'id.asc',
                    },
                    headers=_supabase_headers(),
                    timeout=(5, 15),
                )
                education_response.raise_for_status()
                education_records = education_response.json()
                if education_records:
                    row['education'] = _profile_education(education_records)
                    row['education_from_table'] = True

        return JsonResponse(row, safe=False)

    except requests.exceptions.Timeout:
        logger.error('Supabase GET timed out for %s', email)
        return JsonResponse({'error': 'timeout'}, status=504)
    except requests.exceptions.ConnectionError as e:
        logger.error('Supabase GET connection error for %s: %s', email, e)
        return JsonResponse({'error': 'connection_error'}, status=502)
    except requests.RequestException as e:
        logger.error('user_info GET failed: %s', e)
        return JsonResponse({'error': str(e)}, status=502)


@login_required
@require_http_methods(['GET'])
def api_user_info_personal_get(request):
    """
    PHASE-1 FAST ENDPOINT — returns only scalar (non-JSON) columns.

    Architecture note — Two-phase profile load:
    ┌─────────────────────────────────────────────────────────────────┐
    │  The full user_info row is ~58 KB of serialised JSON arrays.    │
    │  Fetching it in one call causes 15-45 s timeouts on cold        │
    │  Supabase connections (free/small tier wakes the instance).     │
    │                                                                 │
    │  Solution: split into two sequential API calls:                 │
    │   • /api/user-info/personal/  → scalar columns only (~200 B)    │
    │     → populated immediately; user sees live data in < 1 s       │
    │   • /api/user-info/           → full row with JSON arrays       │
    │     → called right after Phase 1 resolves; fills in the rest    │
    │                                                                 │
    │  PostgREST column-select: ?select=col1,col2 avoids transferring │
    │  large jsonb columns over the wire at all, not just in Django.  │
    └─────────────────────────────────────────────────────────────────┘

    To extend: if you add a new scalar column to the user_info table,
    add its mapping to PROFILE_PERSONAL_COLUMNS.
    If you add a new JSON/array column, it belongs in api_user_info_get.
    """
    # Only these lightweight scalar columns are fetched.
    # PostgREST's ?select= param tells Supabase to project on the DB side —
    # the large jsonb columns are never read from disk or sent over the wire.
    email = request.user.email
    try:
        resp = _session.get(
            f'{settings.SUPABASE_URL}/rest/v1/user_info',
            params={
                'email':  f'eq.{email}',
                'select': ','.join(PROFILE_PERSONAL_COLUMNS.values()),
                'limit':  1,
            },
            headers=_supabase_headers(),
            timeout=(5, 8),   # tighter timeout — this call must be fast
        )
        if not resp.ok:
            logger.error('Supabase personal GET error %s: %s', resp.status_code, resp.text)
            return JsonResponse(
                {'error': f'Supabase {resp.status_code}', 'detail': resp.text},
                status=502,
            )
        rows = resp.json()
        return JsonResponse({
            field: rows[0].get(column) for field, column in PROFILE_PERSONAL_COLUMNS.items()
        } if rows else {})

    except requests.exceptions.Timeout:
        logger.error('Supabase personal GET timed out for %s', email)
        return JsonResponse({'error': 'timeout'}, status=504)
    except requests.exceptions.ConnectionError as e:
        logger.error('Supabase personal GET connection error for %s: %s', email, e)
        return JsonResponse({'error': 'connection_error'}, status=502)
    except requests.RequestException as e:
        logger.error('user_info personal GET failed: %s', e)
        return JsonResponse({'error': str(e)}, status=502)


@login_required
@require_http_methods(['POST'])
def api_user_info_save(request):
    """
    Upsert user_info row for the logged-in user.

    Strategy:
      1. GET the existing row by email.
      2. If row exists  → PATCH (partial update) using the row's primary key.
      3. If no row      → POST (insert) the full payload.

    JSON columns (education, skills, etc.) are stored as JSON strings in
    Supabase. Incoming values from the client may be plain Python objects
    (lists/dicts) or already-stringified JSON – both are handled.
    Null/missing fields in the incoming body are NOT overwritten onto
    existing data; only explicitly provided keys are written.
    """
    try:
        body = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse({'error': 'Invalid JSON'}, status=400)
    if not isinstance(body, dict):
        return JsonResponse({'error': 'Invalid profile data.'}, status=400)

    if 'confirm_resume_section' in body:
        section = body['confirm_resume_section']
        if section not in resume_onboarding.REVIEW_SECTIONS or len(body) != 1:
            return JsonResponse({'error': 'Confirm one saved section at a time.'}, status=400)
        try:
            return JsonResponse({'ok': True, **resume_onboarding.confirm_section(request.user, section)})
        except resume_onboarding.ReviewNotReady as exc:
            return JsonResponse({'error': str(exc)}, status=409)
        except requests.RequestException:
            logger.exception('Could not confirm profile section for user %s', request.user.pk)
            return JsonResponse({'error': 'Profile confirmation is temporarily unavailable.'}, status=502)

    if body.get('confirm_resume') is True:
        return JsonResponse({'error': 'Confirm each profile section separately.'}, status=400)

    review_section = body.pop('review_section', None)
    if review_section is None:
        return _save_profile_fields(request, body)

    allowed = {
        'personal': set(PROFILE_PERSONAL_COLUMNS),
        'education': {'education_records', 'removed_education_ids'},
        'certifications': {'certifications'},
        'experience': {'experience'},
        'skills': {'skills'},
    }
    if (
        not isinstance(review_section, str) or review_section not in allowed
        or not body or not body.keys() <= allowed[review_section]
    ):
        return JsonResponse({'error': 'Save one profile section at a time.'}, status=400)
    with transaction.atomic():
        run, _ = ResumeOnboarding.objects.select_for_update().get_or_create(user=request.user)
        response = _save_profile_fields(request, body)
        if response.status_code != 200:
            return response
        if review_section in run.reviewed_sections and not set(resume_onboarding.REVIEW_SECTIONS).issubset(run.reviewed_sections):
            run.reviewed_sections = [key for key in run.reviewed_sections if key != review_section]
            run.save(update_fields=['reviewed_sections'])
        result = json.loads(response.content)
        try:
            result.update(resume_onboarding.confirm_section(request.user, review_section))
        except resume_onboarding.ReviewNotReady as exc:
            result.update(
                reviewed_sections=run.reviewed_sections,
                review_error=f'Changes were saved. {exc}',
            )
        except requests.RequestException:
            logger.exception('Could not confirm saved profile section for user %s', request.user.pk)
            result.update(
                reviewed_sections=run.reviewed_sections,
                review_error='Changes were saved. Profile confirmation is temporarily unavailable.',
            )
        return JsonResponse(result)


def _save_profile_fields(request, body):
    email = request.user.email
    education_records = body.get('education_records')
    removed_ids = body.get('removed_education_ids', [])
    if education_records is not None:
        if (
            not isinstance(education_records, list)
            or not all(isinstance(record, dict) for record in education_records)
            or not isinstance(removed_ids, list)
            or not all(type(record_id) is int for record_id in removed_ids)
        ):
            return JsonResponse({'error': 'Invalid education records.'}, status=400)
        education_records = [
            {
                **record,
                'honors': json.dumps(record['honors'], ensure_ascii=False)
                if isinstance(record.get('honors'), list) else record.get('honors'),
            }
            for record in education_records
        ]

    JSON_COLUMNS_MAP = {
        # body key        : supabase column
        'education':          'education',
        'certifications':     'certifications',
        'experience':         'experiences',   # JS sends 'experience', DB stores 'experiences'
        'skills':             'skills',
        'blocked_industries': 'blocked_industries',
        'work_style':         'work_style',
        'blocked_companies':  'blocked_companies',
        'blocked_titles':     'blocked_titles',
        'blocked_details':    'blocked_details',
    }

    SCALAR_COLUMNS_MAP = {
        field: column for field, column in PROFILE_PERSONAL_COLUMNS.items() if field != 'email'
    }

    def serialize_json_field(val):
        """Ensure JSON-serialisable value becomes a JSON string for Supabase."""
        if val is None:
            return None
        if isinstance(val, str):
            # Already a string – validate it is valid JSON, then return as-is
            try:
                json.loads(val)
                return val
            except (json.JSONDecodeError, ValueError):
                return json.dumps([])
        return json.dumps(val, ensure_ascii=False)

    # ── Step 1: check whether a row already exists ───────────────────────────
    try:
        get_resp = _session.get(
            f'{settings.SUPABASE_URL}/rest/v1/user_info',
            params={'email': f'eq.{email}', 'limit': 1},
            headers=_supabase_headers(),
            timeout=(5, 15),
        )
    except requests.exceptions.Timeout:
        logger.error('Supabase GET timed out for %s (in save)', email)
        return JsonResponse({'error': 'timeout'}, status=504)
    except requests.exceptions.ConnectionError as exc:
        logger.error('Supabase GET connection error for %s (in save): %s', email, exc)
        return JsonResponse({'error': 'connection_error'}, status=502)

    if not get_resp.ok:
        logger.error('Supabase GET error %s (in save): %s', get_resp.status_code, get_resp.text)
        return JsonResponse(
            {'error': f'Supabase {get_resp.status_code}', 'detail': get_resp.text},
            status=502,
        )

    existing_rows = get_resp.json()
    row_exists = bool(existing_rows)

    # ── Step 2: build the payload ─────────────────────────────────────────────
    payload = {}
    # Scalar fields – only include keys that were sent in the request body
    for body_key, db_col in SCALAR_COLUMNS_MAP.items():
        if body_key in body:
            payload[db_col] = body[body_key] or None

    # JSON fields – only include keys that were sent in the request body
    for body_key, db_col in JSON_COLUMNS_MAP.items():
        if body_key in body:
            payload[db_col] = serialize_json_field(body[body_key])

    if not payload and education_records is None:
        return JsonResponse({'ok': True, 'message': 'nothing to update'})

    # ── Step 3: INSERT or PATCH ───────────────────────────────────────────────
    try:
        if row_exists and not payload:
            resp = get_resp
        elif row_exists:
            # PATCH: update only the columns present in payload
            resp = _session.patch(
                f'{settings.SUPABASE_URL}/rest/v1/user_info',
                params={'email': f'eq.{email}'},
                json=payload,
                headers={
                    **_supabase_headers(),
                    'Prefer': 'return=minimal',
                },
                timeout=(5, 15),
            )
        else:
            # INSERT: new row – must include email + provide safe defaults
            # for mandatory JSON columns so they aren't null
            full_payload = {'email': email}

            # defaults for JSON columns (empty list)
            for db_col in JSON_COLUMNS_MAP.values():
                full_payload[db_col] = serialize_json_field([])

            # defaults for scalar columns
            for db_col in SCALAR_COLUMNS_MAP.values():
                full_payload[db_col] = None

            # Add extra fields that live in the table but aren't user-editable
            full_payload['summary'] = False
            full_payload['original_resume'] = ''

            # Override with whatever was actually submitted
            full_payload.update(payload)

            resp = _session.post(
                f'{settings.SUPABASE_URL}/rest/v1/user_info',
                json=full_payload,
                headers={
                    **_supabase_headers(),
                    'Prefer': 'return=minimal',
                },
                timeout=(5, 15),
            )

        if not resp.ok:
            logger.error(
                'Supabase %s error %s for %s: %s',
                'PATCH' if row_exists else 'POST',
                resp.status_code,
                email,
                resp.text,
            )
            return JsonResponse(
                {'error': f'Supabase {resp.status_code}', 'detail': resp.text},
                status=502,
            )

        if education_records is not None:
            education_response = _session.post(
                f'{settings.SUPABASE_URL}/rest/v1/rpc/save_profile_education',
                json={
                    'profile_email': email,
                    'education_records': education_records,
                    'removed_ids': removed_ids,
                },
                headers=_supabase_headers(),
                timeout=(5, 15),
            )
            if education_response.status_code == 404:
                try:
                    missing_save_function = education_response.json().get('code') == 'PGRST202'
                except (ValueError, AttributeError):
                    missing_save_function = False
                if missing_save_function:
                    logger.error('Supabase education save function is missing from the API schema')
                    return JsonResponse({'code': 'education_save_unavailable'}, status=503)
            education_response.raise_for_status()
            return JsonResponse({'ok': True, 'education': _profile_education(education_response.json())})

        return JsonResponse({'ok': True})

    except requests.exceptions.Timeout:
        logger.error('Supabase %s timed out for %s', 'PATCH' if row_exists else 'POST', email)
        return JsonResponse({'error': 'timeout'}, status=504)
    except requests.exceptions.ConnectionError as exc:
        logger.error('Supabase %s connection error for %s: %s', 'PATCH' if row_exists else 'POST', email, exc)
        return JsonResponse({'error': 'connection_error'}, status=502)
    except requests.RequestException as exc:
        logger.error('user_info save failed for %s: %s', email, exc)
        return JsonResponse({'error': str(exc)}, status=502)


@login_required
@ensure_csrf_cookie
def jobs(request):
    return frontend_response(request, page='jobs')



@login_required
@require_http_methods(['GET'])
def api_balance_get(request):
    """Available credit excludes holds; the RPC also expires overdue holds."""
    from .views_mentor import _profile_id
    from .services.workflow_billing import wallet, WalletUnavailable, WalletRejected
    try:
        value = wallet(_profile_id(request.user),'balance')
        response = JsonResponse({'balance': str(Decimal(value['available_cents'])/100), **value})
        response['Cache-Control'] = 'no-store'
        return response
    except (requests.RequestException, ValueError, WalletUnavailable, WalletRejected):
        return JsonResponse({'error':'Your wallet is temporarily unavailable. Please try again.'},status=503)


@login_required
@require_http_methods(['GET'])
def api_company_logo(request):
    """
    Non-blocking logo endpoint for the progressive loader in dashboard-jobs.js.

    Returns one of:
      {"status": "resolved",    "url": "<logo url>"}
      {"status": "pending",     "url": ""}  — resolution queued, poll again
      {"status": "unavailable", "url": ""}  — no logo; keep the letter fallback
    """
    link = request.GET.get('link', '').strip()
    if not link:
        return JsonResponse({'status': 'unavailable', 'url': ''})

    status, logo_url = logo_service.get_logo(link)
    return JsonResponse({'status': status, 'url': logo_url})


@login_required
@require_http_methods(['GET'])
def api_job_document_state(request):
    job_id = request.GET.get('id')
    field = request.GET.get('field')

    if job_id is None or str(job_id).strip() == '':
        return JsonResponse(
            {'error': 'id is required'},
            status=400,
        )

    try:
        state = (
            job_document_revision_service
            .get_document_state(
                _session,
                _supabase_headers(),
                django_user_id=request.user.id,
                email=request.user.email,
                job_id=job_id,
                field=field,
            )
        )

        return JsonResponse({
            'ok': True,
            **state,
        })

    except (
        job_document_revision_service
        .DocumentRevisionError
        
    ) as exc:
        payload = {
            'error': exc.message,
            'code': exc.code,
        }

        if exc.detail:
            payload['detail'] = exc.detail

        return JsonResponse(
            payload,
            status=exc.status,
        )
    except Exception as exc:
        logger.exception(
            'Unexpected document state failure: %s',
            exc,
        )

        return JsonResponse(
            {
                'error':
                    'Document revision failed',
                'code':
                    (
                        job_document_revision_service
                        .REVISION_ERROR_GENERAL
                    ),
            },
            status=500,
        )

@login_required
@require_POST
def api_job_document_revision_create(request):
    try:
        body = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse(
            {'error': 'Invalid JSON'},
            status=400,
        )

    job_id = body.get('id')
    field = body.get('field')
    instruction = body.get('instruction')
    current_revision_id = body.get(
        'current_revision_id'
    )
    current_value = body.get('current_value')

    if job_id is None or str(job_id).strip() == '':
        return JsonResponse(
            {'error': 'id is required'},
            status=400,
        )

    try:
        state = (
            job_document_revision_service
            .create_revision_request(
                _session,
                _supabase_headers(),
                django_user_id=request.user.id,
                email=request.user.email,
                job_id=job_id,
                field=field,
                instruction=instruction,
                current_revision_id=current_revision_id,
                current_value=current_value,
            )
        )

        return JsonResponse({
            'ok': True,
            **state,
        })

    except (
        job_document_revision_service
        .DocumentRevisionError
    ) as exc:
        payload = {
            'error': exc.message,
            'code': exc.code,
        }

        if exc.detail:
            payload['detail'] = exc.detail

        return JsonResponse(
            payload,
            status=exc.status,
        )
    except Exception as exc:
        logger.exception(
            'Unexpected document revision failure: %s',
            exc,
        )

        return JsonResponse(
            {
                'error':
                    'Document revision failed',
                'code':
                    (
                        job_document_revision_service
                        .REVISION_ERROR_GENERAL
                    ),
            },
            status=500,
        )


@login_required
@require_POST
def api_job_document_save(request):
    try:
        body = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse(
            {'error': 'Invalid JSON'},
            status=400,
        )

    job_id = body.get('id')
    field = body.get('field')
    value = body.get('value')
    current_revision_id = body.get(
        'current_revision_id'
    )

    if job_id is None or str(job_id).strip() == '':
        return JsonResponse(
            {'error': 'id is required'},
            status=400,
        )

    try:
        state = (
            job_document_revision_service
            .save_document(
                _session,
                _supabase_headers(),
                django_user_id=request.user.id,
                email=request.user.email,
                job_id=job_id,
                field=field,
                value=value,
                current_revision_id=current_revision_id,
            )
        )

        return JsonResponse({
            'ok': True,
            **state,
        })

    except (
        job_document_revision_service
        .DocumentRevisionError
    ) as exc:
        payload = {
            'error': exc.message,
            'code': exc.code,
        }

        if exc.detail:
            payload['detail'] = exc.detail

        return JsonResponse(
            payload,
            status=exc.status,
        )
@login_required
@require_POST
def api_job_document_revision_cleanup(
    request,
):
    try:
        body = json.loads(
            request.body
        )
    except json.JSONDecodeError:
        return JsonResponse(
            {
                'error':
                    'Invalid JSON',
            },
            status=400,
        )

    job_id = body.get('id')
    field = body.get('field')

    if (
        job_id is None or
        str(job_id).strip() == ''
    ):
        return JsonResponse(
            {
                'error':
                    'id is required',
            },
            status=400,
        )

    try:
        state = (
            job_document_revision_service
            .discard_processing_revision(
                _session,
                _supabase_headers(),
                django_user_id=
                    request.user.id,
                email=
                    request.user.email,
                job_id=job_id,
                field=field,
            )
        )

        return JsonResponse({
            'ok': True,
            **state,
        })

    except (
        job_document_revision_service
        .DocumentRevisionError
    ) as exc:
        payload = {
            'error': exc.message,
            'code': exc.code,
        }

        if exc.detail:
            payload['detail'] = (
                exc.detail
            )

        return JsonResponse(
            payload,
            status=exc.status,
        )

    except Exception as exc:
        logger.exception(
            (
                'Unexpected document '
                'revision cleanup '
                'failure: %s'
            ),
            exc,
        )

        return JsonResponse(
            {
                'error':
                    'Document revision failed',
                'code':
                    (
                        job_document_revision_service
                        .REVISION_ERROR_GENERAL
                    ),
            },
            status=500,
        )


@login_required
@require_POST
def api_job_document_revision_dismiss(
    request,
):
    try:
        body = json.loads(
            request.body
        )
    except json.JSONDecodeError:
        return JsonResponse(
            {
                'error':
                    'Invalid JSON',
            },
            status=400,
        )

    job_id = body.get('id')
    field = body.get('field')

    if (
        job_id is None or
        str(job_id).strip() == ''
    ):
        return JsonResponse(
            {
                'error':
                    'id is required',
            },
            status=400,
        )

    try:
        state = (
            job_document_revision_service
            .dismiss_unsaved_revision(
                _session,
                _supabase_headers(),
                django_user_id=
                    request.user.id,
                email=
                    request.user.email,
                job_id=job_id,
                field=field,
            )
        )

        return JsonResponse({
            'ok': True,
            **state,
        })

    except (
        job_document_revision_service
        .DocumentRevisionError
    ) as exc:
        payload = {
            'error': exc.message,
            'code': exc.code,
        }

        if exc.detail:
            payload['detail'] = (
                exc.detail
            )

        return JsonResponse(
            payload,
            status=exc.status,
        )


@login_required
@require_POST
def api_job_document_revision_notice_ack(
    request,
):
    try:
        body = json.loads(
            request.body
        )
    except json.JSONDecodeError:
        return JsonResponse(
            {
                'error':
                    'Invalid JSON',
            },
            status=400,
        )

    job_id = body.get('id')
    field = body.get('field')
    revision_id = body.get(
        'revision_id'
    )

    if (
        job_id is None or
        str(job_id).strip() == ''
    ):
        return JsonResponse(
            {
                'error':
                    'id is required',
            },
            status=400,
        )

    if (
        revision_id is None or
        str(revision_id).strip() == ''
    ):
        return JsonResponse(
            {
                'error':
                    'revision_id is required',
            },
            status=400,
        )

    try:
        state = (
            job_document_revision_service
            .acknowledge_revision_notice(
                _session,
                _supabase_headers(),
                django_user_id=
                    request.user.id,
                email=
                    request.user.email,
                job_id=job_id,
                field=field,
                revision_id=
                    revision_id,
            )
        )

        return JsonResponse({
            'ok': True,
            **state,
        })

    except (
        job_document_revision_service
        .DocumentRevisionError
    ) as exc:
        payload = {
            'error': exc.message,
            'code': exc.code,
        }

        if exc.detail:
            payload['detail'] = (
                exc.detail
            )

        return JsonResponse(
            payload,
            status=exc.status,
        )


@login_required
@require_POST
def api_job_unlock(request):
    """Legacy unlock remains free; request-paid cards are unlocked by completion."""
    from .views_mentor import _profile_id
    try:
        job_id = json.loads(request.body)['id']
        owner = _profile_id(request.user)
        params = {'id':f'eq.{job_id}','user_id':f'eq.{owner}'}
        response = _session.get(settings.SUPABASE_URL.rstrip('/')+'/rest/v1/jobs_processed',
            params={**params,'select':'id,paid,request_id','limit':1},headers=_supabase_headers(),timeout=(3,8))
        response.raise_for_status()
        rows = response.json()
        if not rows:
            return JsonResponse({'error':'Job not found.'},status=404)
        if rows[0].get('paid') == 1:
            return JsonResponse({'ok':True})
        if rows[0].get('request_id'):
            return JsonResponse({'error':'The application documents are still processing. Please check this request’s status.'},status=409)
        response = _session.patch(settings.SUPABASE_URL.rstrip('/')+'/rest/v1/jobs_processed',params=params,
            json={'paid':1},headers=_supabase_headers(),timeout=(3,8))
        response.raise_for_status()
        return JsonResponse({'ok':True})
    except (ValueError,KeyError,TypeError):
        return JsonResponse({'error':'Invalid job reference.'},status=400)
    except requests.RequestException:
        return JsonResponse({'error':'Your job could not be unlocked. Please try again.'},status=503)


@login_required
@require_POST
def api_job_decline(request):
    try:
        body = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse({'error': 'Invalid JSON'}, status=400)

    job_id = body.get('id')
    if job_id is None or str(job_id).strip() == '':
        return JsonResponse({'error': 'id is required'}, status=400)

    def patch_declined(uid):
        return _session.patch(
            f'{settings.SUPABASE_URL}/rest/v1/jobs_processed',
            params={
                'id': f'eq.{job_id}',
                'user_id': f'eq.{uid}',
                'paid': 'eq.0',
            },
            json={'paid': 2},
            headers={**_supabase_headers(), 'Prefer': 'return=representation'},
            timeout=(5, 15),
        )

    user_id = request.user.id
    email = request.user.email

    try:
        resp = patch_declined(user_id)

        if not resp.ok:
            logger.error(
                'Supabase decline error %s for user %s: %s',
                resp.status_code,
                user_id,
                resp.text,
            )
            return JsonResponse(
                {
                    'error': f'Supabase {resp.status_code}',
                    'detail': resp.text,
                },
                status=502,
            )

        if not resp.json():
            info_resp = _session.get(
                f'{settings.SUPABASE_URL}/rest/v1/user_info',
                params={
                    'email': f'eq.{email}',
                    'select': 'id',
                    'limit': 1,
                },
                headers=_supabase_headers(),
                timeout=(5, 10),
            )

            if info_resp.ok and info_resp.json():
                user_info_id = info_resp.json()[0].get('id')
                resp = patch_declined(user_info_id)

                if not resp.ok:
                    logger.error(
                        'Supabase decline error %s for user_info %s: %s',
                        resp.status_code,
                        user_info_id,
                        resp.text,
                    )
                    return JsonResponse(
                        {
                            'error': f'Supabase {resp.status_code}',
                            'detail': resp.text,
                        },
                        status=502,
                    )

            if not resp.json():
                return JsonResponse(
                    {'error': 'job not found or no longer locked'},
                    status=404,
                )

        return JsonResponse({'ok': True})

    except requests.exceptions.Timeout:
        logger.error('Supabase decline timed out for user %s', user_id)
        return JsonResponse({'error': 'timeout'}, status=504)
    except requests.exceptions.ConnectionError as exc:
        logger.error(
            'Supabase decline connection error for user %s: %s',
            user_id,
            exc,
        )
        return JsonResponse({'error': 'connection_error'}, status=502)
    except requests.RequestException as exc:
        logger.error('job decline failed for user %s: %s', user_id, exc)
        return JsonResponse({'error': str(exc)}, status=502)

@login_required
@require_http_methods(['GET'])
def api_jobs(request):
    from .services.job_list import list_jobs
    try:
        jobs_data = list_jobs(request.user, _session, _supabase_headers(), strict=True)
    except requests.RequestException:
        return JsonResponse({'error': 'Your jobs could not be loaded. Please try again later.'}, status=502)
    response = JsonResponse({'jobs': jobs_data})
    response['Cache-Control'] = 'no-store'
    return response
