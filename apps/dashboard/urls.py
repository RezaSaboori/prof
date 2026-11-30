from django.urls import path
from . import views
from .views_mentor import start_mentor, start_custom, mentor_status, mentor_acknowledge, mentor_stop
from .views_payments import (
    create_balance_checkout_session_view,
    stripe_webhook,
)
from .views_webhook import (
    trigger_webhook, trigger_webhook_mode1, trigger_webhook_mode2, trigger_webhook_mode3,
    webhook_resume_uploaded, webhook_information_confirmed,
)

app_name = 'dashboard'

urlpatterns = [
    path('api/mentor/start/', start_mentor, name='mentor_start'),
    path('api/jobs/custom/start/', start_custom, name='custom_start'),
    path('api/mentor/status/', mentor_status, name='mentor_status'),
    path('api/mentor/acknowledge/', mentor_acknowledge, name='mentor_acknowledge'),
    path('api/mentor/stop/', mentor_stop, name='mentor_stop'),
    path('', views.index, name='index'),
    path('infos/', views.infos, name='infos'),
    path('jobs/', views.jobs, name='jobs'),

    # ── User-info API ────────────────────────────────────────────────────────
    # IMPORTANT: 'personal/' MUST be listed before the bare 'api/user-info/'
    # route. Django matches patterns top-to-bottom and 'api/user-info/' would
    # swallow the 'personal/' request if it came first (prefix match).
    #
    # Two-phase load architecture:
    #   • api/user-info/personal/ → Phase 1: scalar fields only (~200 B, fast)
    #   • api/user-info/          → Phase 2: full row with JSON array columns
    #   • api/user-info/save/     → Upsert (PATCH or POST) the full row
    path('api/user-info/personal/', views.api_user_info_personal_get, name='api_user_info_personal_get'),
    path('api/user-info/',          views.api_user_info_get,          name='api_user_info_get'),
    path('api/user-info/save/',     views.api_user_info_save,         name='api_user_info_save'),

    path('webhook/trigger/',             trigger_webhook,              name='webhook_trigger'),
    path('webhook/trigger/mode1/',       trigger_webhook_mode1,        name='webhook_trigger_mode1'),
    path('webhook/trigger/mode2/',       trigger_webhook_mode2,        name='webhook_trigger_mode2'),
    path('webhook/trigger/mode3/',       trigger_webhook_mode3,        name='webhook_trigger_mode3'),
    path('webhook/resume-uploaded/',     webhook_resume_uploaded,      name='webhook_resume_uploaded'),
    path('webhook/information-confirmed/', webhook_information_confirmed, name='webhook_information_confirmed'),

    path('api/upload-resume/',    views.api_upload_resume,    name='api_upload_resume'),
    path('api/resume-status/',    views.api_resume_status,    name='api_resume_status'),
    path('api/resume-status/set/', views.api_set_resume_status, name='api_set_resume_status'),

    path('api/balance/',          views.api_balance_get,      name='api_balance_get'),
    path(
        'api/stripe/checkout/',
        create_balance_checkout_session_view,
        name='stripe_create_checkout',
    ),
    path(
        'api/stripe/webhook/',
        stripe_webhook,
        name='stripe_webhook',
    ),

    path('api/company-logo/',     views.api_company_logo,     name='api_company_logo'),

    path(
        'api/jobs/document/state/',
        views.api_job_document_state,
        name='api_job_document_state',
    ),
    path(
        'api/jobs/document/revision/',
        views.api_job_document_revision_create,
        name='api_job_document_revision_create',
    ),
    path(
        'api/jobs/document/revision/cleanup/',
        views.api_job_document_revision_cleanup,
        name='api_job_document_revision_cleanup',
    ),
    path(
        'api/jobs/document/revision/dismiss/',
        views.api_job_document_revision_dismiss,
        name='api_job_document_revision_dismiss',
    ),
    path(
        'api/jobs/document/revision/notice/ack/',
        views.api_job_document_revision_notice_ack,
        name='api_job_document_revision_notice_ack',
    ),
    path(
        'api/jobs/document/save/',
        views.api_job_document_save,
        name='api_job_document_save',
    ),
    path(
        'api/jobs/unlock/',
        views.api_job_unlock,
        name='api_job_unlock',
    ),
    path(
        'api/jobs/decline/',
        views.api_job_decline,
        name='api_job_decline',
    ),
]
