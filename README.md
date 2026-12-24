# Prof

Django backend with a React + TypeScript frontend built using Vite.

## Repository layout

```text
backend/
  apps/              Django applications and APIs
  prof/              Django settings, URLs, ASGI, and WSGI
  manage.py
  requirements.txt
  .env.example
frontend/
  src/               React application and shared design system
  tests/             Unit and isolated browser tests
  prototypes/        Retained original standalone hero prototype
  package.json
migration/           Supplied design references
```

Local backend data and configuration live in `backend/.env`, `backend/db.sqlite3`, and `backend/media/`. Collected assets go into `backend/staticfiles/`. These files remain ignored by Git. The existing `venv/` stays at the repository root because virtual environments should be recreated rather than relocated.

## Setup

Use Python 3.10+ and Node 22.12+. From the repository root in PowerShell:

```powershell
python -m venv venv
./venv/Scripts/Activate.ps1
pip install -r backend/requirements.txt
```

For a new checkout, copy `backend/.env.example` to `backend/.env` and configure the required integration credentials. Retain your existing `.env` when upgrading. For a new database, run `python backend/manage.py migrate`.

## Development

In one terminal, from the repository root:

```powershell
./venv/Scripts/Activate.ps1
cd backend
python manage.py runserver
```

In a second terminal, from the repository root:

```powershell
cd frontend
npm ci
npm run dev
```

Open [Prof through Django](http://127.0.0.1:8000/). Vite on port 5183 provides development assets and hot reload; Django supplies routes, sessions, CSRF, and bootstrap data.

Keep both servers running while editing `frontend/src/`. React and CSS changes
appear through Vite without a production build or Django restart. See
[live UI editing and troubleshooting](frontend/README.md#live-ui-editing) if the
browser appears to be using an older build.

`backend/.env` supplies `VITE_DEV_SERVER_URL=http://127.0.0.1:5183` and
`WORKFLOW_WORKER_AUTOSTART=true` for local development. With DEBUG enabled,
`runserver` starts one reconciliation child process after startup checks and
stops it on shutdown or reload; no third terminal or worker command is needed.
The child uses the same interpreter, environment and Django database. It runs
every `WORKFLOW_WORKER_INTERVAL` seconds (default 30); heartbeat freshness is
`WORKFLOW_WORKER_MAX_AGE` seconds (default 90). Keep the interval shorter than
the maximum age. If the child fails, its error appears in the backend terminal
and the heartbeat expires; restart Django after resolving the error.
Django checks worker health, credentials and published workflow correlation at runtime; no paid-processing feature flags are required.

## Production assets

With the Python environment activated, from the repository root:

```powershell
cd frontend
npm ci
npm run build
cd ../backend
python manage.py collectstatic --noinput
```

Leave `VITE_DEV_SERVER_URL` unset outside development. Django reads the sibling `frontend/dist/.vite/manifest.json`, and WhiteNoise serves built assets under `/static/frontend/`. Run the WSGI or ASGI service with `backend/` as its working directory, using `prof.wsgi:application` or `prof.asgi:application`.

Set `WORKFLOW_WORKER_AUTOSTART=false` in production and use the supervised
reconciliation service below. Automatic child startup is exclusive to DEBUG
`runserver`; it never runs from WSGI/ASGI startup, migrations or tests.

See [frontend setup and verification](frontend/README.md) for checks, and architecture.

## Maintenance

### Workflow billing rollout

Apply the versioned SQL files in `supabase/migrations/` in order to the intended
Supabase project once, then run `python manage.py migrate` from `backend/`.
The SQL snapshots existing balances into audited cent-denominated opening entries;
existing requests remain unbilled. The Stripe topup RPC keeps its external contract
and now writes the same ledger. All wallet tables and RPCs are service-role only.

From `backend/`, review `python manage.py configure_workflow_tracking` and
`python manage.py configure_workflow_billing`. For an approved deployment, apply
the commands in that order using `--apply`. Deploy the Django code that accepts
both acknowledgement formats before applying tracking changes in n8n. The
updated response returns `run_id` and `execution_id` for requests that send
`run_id`. Use
`configure_workflow_tracking --auto-search` for `/mentor` and
`configure_workflow_tracking --preprocessing` for resume preprocessing.
Preprocessing keeps the same `run_id` across retries. Each dispatch has its
own analysis `event_id`, which Django links to the returned execution in the
event log.
Billing adds request correlation to the four result/history create nodes. The
commands back up the workflow under ignored `.codex/`, read changes back, and
publish without executing a job. Run `python manage.py check_n8n` to verify the
published configuration without triggering webhooks. New requests use the `job_search` workflow's
`/search` and `/custom` routes. Existing mentor requests reconcile against the
`auto_search` workflow. Set `N8N_AUTO_SEARCH_WORKFLOW_ID` for that workflow.

The installed n8n OpenAPI lists execution reads/retry, but does not document the
public execution-stop endpoint. The cancellation adapter requests a stop and then
verifies the execution state; unsupported deployments show the recovery modal and
retain the lock until a verified outcome or settlement cutoff. Confirmed live
cancellation requires an n8n deployment or gateway that supports that endpoint.
No live paid workflow was started or stopped to test this integration.

Run `python manage.py reconcile_workflows --interval 30` as a supervised service
alongside the web service. Adapt `backend/deploy/reconcile-workflows.service.example`
for the server's checkout, environment and service account. All web/worker processes
must share the same Django database. The worker claims durable leases, updates a
heartbeat, and resumes settlement after crashes. `--once` is available for controlled
maintenance. Monitor worker restarts, stale heartbeat and requests with pending
settlement. Do not use a browser tab as the worker.

New paid requests require configured credentials and a recent worker heartbeat.
Before reserving credit Django reads the published workflow and verifies its
request-correlation metadata. Missing or unpublished metadata blocks dispatch
automatically; there are no manual paid-processing or correlation flags.
The reconciliation worker continues recovering existing reservations independently.
Diagnostic events are queued locally and delivered to Supabase by that worker.
Run `python manage.py migrate` after upgrading to create the local event delivery
queue. See [event logging](docs/events.md) for correlation and delivery behavior. Prices
are $2 per completed Find Jobs result and $1 for Take a Job, including both saved
documents. Holds expire after 24 hours; balance/quote/reservation reads also perform
transactional expiry if the worker is unavailable. A database outage is reported
as pending, rather than a falsely confirmed refund. Late results cannot debit a
settled request. Completion appears in the dashboard and Jobs; email delivery is
not part of this release.

`supabase/tests/dashboard_wallet.sql` contains rollback-only synthetic integration
checks. Django and Playwright use mocks/fixtures and never run paid workflows.
See `docs/dashboard-scenarios.md` for card-by-card behavior.

From `backend/`, with the Python environment activated:

```powershell
python manage.py cleanup_company_logos
```

This command evicts company logos unused for 60 days with fewer than five hits. Frequently used logos are retained. Scheduled commands must use `backend/` as their working directory.

## License

MIT

React is the sole application UI. Entry HTML lives in `frontend/templates/`, public assets in `frontend/public/`, and imported assets in `frontend/src/assets/`. Django renders the entry shell for session/CSRF bootstrap; no application page templates or legacy scripts/styles are loaded.
