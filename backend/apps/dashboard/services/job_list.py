"""Shared job-list projection for template and React API."""
import logging
import requests
from django.conf import settings
from . import company_research_service, job_applicants_service, job_date_posted_service, job_qualification_service, score_rationale_service
logger = logging.getLogger(__name__)

def list_jobs(user, session, headers, *, strict=False):
    SELECT_COLS = (
        'id', 'created_at', 'link', 'title', 'company', 'location',
        'qualifications', 'score', 'salary', 'cover_letter', 'resume',
        'paid', 'score_rationale', 'company_research',
        'applicants_number', 'date_posted', 'availability',
    )
    # Django IDs and Supabase profile IDs are different namespaces. Resolve the
    # canonical profile once; never try a potentially unrelated Django ID first.
    jobs_data = []
    try:
        profile = session.get(settings.SUPABASE_URL.rstrip('/')+'/rest/v1/user_info',
            params={'email':f'eq.{user.email}','select':'id','limit':2},headers=headers,timeout=(3,8))
        profile.raise_for_status()
        owners = profile.json()
        if len(owners) != 1:
            raise requests.RequestException('Profile owner could not be verified')
        response = session.get(settings.SUPABASE_URL.rstrip('/')+'/rest/v1/jobs_processed',
            params={'user_id':f"eq.{owners[0]['id']}",'select':','.join(SELECT_COLS),'order':'created_at.desc'},
            headers=headers,timeout=(5,15))
        response.raise_for_status()
        jobs_data = response.json()
    except requests.RequestException:
        if strict:
            raise
        logger.warning('Job list unavailable for Django owner %s',user.pk)

    for job in jobs_data:
        job['score_analysis'] = score_rationale_service.extract_analysis(
            job.pop('score_rationale', None)
        )

        qualifications = job_qualification_service.parse_qualifications(
            job.get('qualifications')
        )
        job['qualifications_title'] = qualifications['title']
        job['qualifications_text'] = qualifications['text']

        job['company_research_content'] = (
            company_research_service.extract_company_research(
                job.pop('company_research', None)
            )
        )

        job['applicants_display'] = (
            job_applicants_service.extract_latest_applicants(
                job.pop('applicants_number', None)
            )
        )

        date_posted = (
            job_date_posted_service.extract_latest_date_posted(
                job.pop('date_posted', None)
            )
        )
        job['date_posted_display'] = date_posted['display']
        job['date_posted_sort'] = date_posted['sort']

        job['is_available'] = (
            job.pop('availability', None) is True
        )

    return jobs_data
