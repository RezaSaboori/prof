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
    user_id = user.id
    email = user.email
    jobs_data = []

    logger.info(f'Jobs view: Django user_id={user_id}, email={email}')

    try:
        # First try with Django user ID
        resp = session.get(
            f'{settings.SUPABASE_URL}/rest/v1/jobs_processed',
            params={
                'user_id': f'eq.{user_id}',
                'select': ','.join(SELECT_COLS),
                'order': 'created_at.desc',
            },
            headers=headers,
            timeout=(10, 20),
        )

        if resp.ok:
            jobs_data = resp.json()
            logger.info(f'Found {len(jobs_data)} jobs for user_id={user_id}')

            # If no jobs found with Django user ID, try looking up by user_info table
            if not jobs_data:
                logger.info(f'No jobs found with user_id={user_id}, trying email-based lookup')

                # Get the user_info row to find the associated user_id in jobs_processed
                info_resp = session.get(
                    f'{settings.SUPABASE_URL}/rest/v1/user_info',
                    params={'email': f'eq.{email}', 'select': 'id', 'limit': 1},
                    headers=headers,
                    timeout=(5, 10),
                )

                if strict:
                    info_resp.raise_for_status()
                if info_resp.ok and info_resp.json():
                    user_info_id = info_resp.json()[0].get('id')
                    logger.info(f'Found user_info id={user_info_id}, retrying jobs query')

                    # Retry with user_info table ID
                    retry_resp = session.get(
                        f'{settings.SUPABASE_URL}/rest/v1/jobs_processed',
                        params={
                            'user_id': f'eq.{user_info_id}',
                            'select': ','.join(SELECT_COLS),
                            'order': 'created_at.desc',
                        },
                        headers=headers,
                        timeout=(10, 20),
                    )

                    if strict:
                        retry_resp.raise_for_status()
                    if retry_resp.ok:
                        jobs_data = retry_resp.json()
                        logger.info(f'Found {len(jobs_data)} jobs with user_info id={user_info_id}')
        else:
            logger.error(f'Supabase jobs fetch error {resp.status_code}: {resp.text}')
            if strict:
                resp.raise_for_status()

    except requests.exceptions.Timeout:
        logger.error('Supabase jobs GET timed out for user %s', user_id)
        if strict:
            raise
    except requests.exceptions.ConnectionError as e:
        logger.error('Supabase jobs GET connection error for user %s: %s', user_id, e)
        if strict:
            raise
    except requests.RequestException as e:
        logger.error('jobs GET failed for user %s: %s', user_id, e)
        if strict:
            raise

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
