# Resume analysis handoff

Dashboard Home always reads the two Supabase flags. Django saves PDF-converted
Markdown or typed text to `user_info.original_resume` and sends it as `resume`
in the existing `Resume_Uploaded` webhook. After n8n accepts the webhook, the
Django worker waits at least 10 seconds and sets `resume_analysis=true`.
Info’s shows the actual saved profile. Confirmation still belongs to Django.

- **In n8n** — Read `resume` and `id`, save the extracted profile, then set
  `resume_analysis=true` as the final write. When supplied, record the execution
  ID on the matching `events.event_id` and retain the original webhook input
  so Django can verify it.
- **In Prof** — Configure `N8N_RESUME_WORKFLOW_ID` and enable
  `RESUME_EXECUTION_TRACKING` once those writes are verified. That switches
  Django from the timer to execution tracking. Then remove the timer and its
  direct flag write from `services/resume_onboarding.py`. React keeps reading
  the same status API.

Cancellation retires the Django submission and queues a `resume.analysis.cancelled`
event, linked to the analysis event when one exists. Django stops polling,
retrying, and running the temporary timer. A workflow already delivered to n8n
continues until n8n handles this cancellation event.
