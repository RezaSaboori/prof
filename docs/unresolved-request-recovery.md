# Unresolved request recovery and deployment

## User experience and business policy

An unresolved operation must not hold the user's interactive task slot forever.
Django preserves the request, saves a diagnostic report under repository-root
`logs/`, and moves it to `recovering`. The existing worker completes idempotent
wallet settlement and then marks it `archived`. Archived requests are acknowledged
and do not prevent a new request. They are never automatically dispatched again.

Unlocated requests with status `unknown`, no execution ID and an age over five
minutes are archived after reconciliation. Five minutes is Prof's current policy,
not an external standard. An explicit acknowledgement of a failed cancellation
notice also moves its unresolved request into this recovery path. Known running
executions are not automatically discarded merely because they run for five
minutes. Dismissing an unresolved cancellation is a request to stop blocking the
user, not proof that the external process was killed.

The wallet RPC captures only already verified completed results and releases the
unused reservation. Closing the old reservation also satisfies Supabase's
one-open-wallet-request constraint. A settled request is never reopened to charge
for a late result. Existing result-trigger behavior marks those late outputs paid
without another charge. This explicitly accepts the cost of late work so the user
can move on. It cannot undo external messages or third-party API calls.

If Supabase is unavailable, `recovering` stays outside the interactive active-task
constraint and the worker retries settlement. Wallet admission can still reject
new paid work until it can close the old hold; the UI must not fabricate a refund
or pretend a financially unavailable service can accept paid work.

## Reports and failure handling

Reports use UUID filenames, structured JSON, a fixed state-field allowlist and
the queued diagnostic event payloads produced by the backend. No credentials,
documents, input URLs, email addresses or raw exception strings are serialized.
Creation uses a flushed temporary file and an atomic no-overwrite hard link in
the same directory; retrying recovery preserves the original incident snapshot.
If creating the report fails, recovery does not discard the request. Monitor such
errors; disk exhaustion must not silently erase the only evidence.

Reports describe the state before recovery. Current financial/state outcomes
remain in Django, the Supabase wallet ledger, and diagnostic events. The report's
`remote_stop_confirmed: false` is intentional: archiving does not assert a kill.

## Deployment requirements

- Run the web service and reconciliation worker against the same Django database.
  The local development `runserver` starts its worker automatically. Production
  requires the existing supervised worker service and restart policy.
- Mount `logs/` on persistent storage shared by web/worker replicas. Do not rely
  on an ephemeral container filesystem. The filesystem must support atomic hard
  links within the directory. Test write permissions as the service account.
- Keep logs outside public static/media hosting and Git. Restrict access to
  application/support accounts; export to protected central storage if needed.
- Set an explicit retention policy based on support and privacy requirements.
  Monitor disk usage, archived-request rates, pending `recovering` age, event
  delivery backlog, worker heartbeat and settlement errors. Alert operators on
  persistent recovery failures instead of requiring repeated user Reload clicks.
- Do not delete the original request or wallet history to clear a UI. Do not
  replay an uncertain webhook merely because it was archived.

## Research basis

Microsoft's compensating-transaction pattern recommends preserving recovery
metadata, making compensation idempotent, bounding unsuccessful recovery and
escalating exhausted work into a dead-letter/manual-intervention path. Prof uses
the existing worker and request rows rather than adding a second queue service.
https://learn.microsoft.com/en-us/azure/architecture/patterns/compensating-transaction

AWS describes bounded retry/backoff and the risk of multiplying work through
retries across layers. Archiving here isolates a failure; it is not permission to
replay its external side effects.
https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/

OWASP recommends excluding sensitive data, restricting log access, sanitizing
structured event data and testing storage/permission failures. JSON encoding and
the report allowlist implement these principles; deployment still owns access
control, retention and monitoring.
https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
