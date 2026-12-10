# Event logging for application development

`public.events` is the append-only diagnostic log for Prof. Use it to trace individual operations across Django, n8n, and Supabase, including concurrent requests, uncertain responses, retries, and result verification. Existing workflow records and the wallet ledger remain authoritative for business state and money.

## Current deployment

The live Supabase schema was inspected on 2026-12-02. The table, constraints, indexes, RLS, and role permissions described below exist. The table contained no rows at inspection. Django now records job profile lookup, published workflow verification, dispatch outcomes, wallet operations, execution-state changes and ledger result verification. The local `EventDelivery` model is a delivery queue; it does not add another Supabase table. The reconciliation worker sends batches of up to 50 records each cycle and removes acknowledged records. Failed or ambiguous deliveries retain the same event IDs for retry with `ON CONFLICT DO NOTHING` semantics.

The same inspection confirmed that `jobs_processed.user_id` and `job_document_revisions.user_id` are now `bigint`, with validated foreign keys to `user_info.id`. There were no orphan owners or mismatched revision/job owners. The wallet result trigger compares bigint owners. Existing bigint primary keys remain valid; do not convert them to UUIDs merely for consistency.

## Columns

- `event_id uuid NOT NULL PRIMARY KEY DEFAULT gen_random_uuid()`: identifies one observation. Generate it in the producer before delivery when delivery may be retried.
- `run_id uuid NULL`: correlates observations for an overall request. For job requests, reuse `MentorRun.id`, already sent to n8n as `request_id`. It has no default and no foreign key. Leave it null for events without a request, such as a service diagnostic.
- `user_id bigint NULL REFERENCES public.user_info(id) ON DELETE SET NULL`: the Supabase profile ID, resolved server-side. It is not the Django authentication user ID. Null is appropriate for system events or failed identity resolution. Profile deletion can clear this value while preserving the diagnostic record.
- `event_type text NOT NULL`: a nonblank, specific operation name, for example `search.webhook.dispatch`, `custom.results.verify`, or `resume_chat.message`.
- `status text NOT NULL DEFAULT 'info'`: one of `info`, `processing`, `succeeded`, `failed`, `cancelled`, or `unknown`.
- `service text NULL`: the service involved, normally `django`, `n8n`, or `supabase`. When present, it must be nonblank. The schema deliberately permits additional service names.
- `execution_id text NULL`: the external execution identifier, such as an n8n execution ID. When present it must be nonblank and `service` must also be present. It is not unique: several observations can describe the same execution.
- `details jsonb NOT NULL DEFAULT '{}'::jsonb`: a JSON object with event-specific context. Arrays, scalar values, and JSON null are rejected at the top level.
- `created_at timestamptz NOT NULL DEFAULT clock_timestamp()`: database recording time. This is arrival time, not necessarily the actual order of distributed execution.

There is no separate debug run, destination, or result table. `run_id` is a correlation value, not a reference to `wallet_requests`: logging must also work before reservation, after a failed reservation, and for non-wallet operations.

## Event semantics

Append a new row for each observation. Do not update a processing row to succeeded: preserve both observations with separate event IDs. A failure followed by a successful retry remains visible in the history.

- `info`: a diagnostic observation without an operation outcome.
- `processing`: the recorded step has started or is known to remain active.
- `succeeded`: that particular step has completed and its stated success condition was verified.
- `failed`: a confirmed failure of that step.
- `cancelled`: cancellation was confirmed, rather than merely requested.
- `unknown`: the outcome is uncertain, for example after losing a webhook acknowledgement.

A webhook dispatch succeeding means acceptance, not completed job generation. An execution succeeding does not by itself prove required rows were saved. Record result verification separately. Do not derive authoritative run state from whichever event happens to arrive last.

Recommended job event families are `search.*`, `custom.*`, and legacy `mentor.*`, with steps such as `profile.lookup`, `wallet.quote`, `wallet.reserve`, `webhook.dispatch`, `execution.check`, `results.verify`, and `wallet.settle`. Chat integrations can use `resume_chat.*` and `letter_chat.*` when implemented. Event names are an application convention, not a database enum.

## Correlation and concurrent users

Create or resolve the overall request UUID before emitting request-related events. Carry the same `run_id` through Django and n8n as `request_id`. Never generate a fresh run UUID for every step or match executions by latest timestamp or user ID alone.

When n8n accepts a dispatch, capture its execution ID through a verified acknowledgement/callback or the existing API reconciliation. Match both request UUID and resolved profile ID. Do not trust a callback solely because it contains a valid UUID; authenticate it and verify ownership against the durable request.

The events table does not enforce consistent ownership across a shared run UUID because it has no run table. The backend must enforce that association. A foreign key proves that a profile exists, not that the caller owns it.

Two simultaneous users have different request UUIDs. Events from one user or request must never be attached to another user's run. If multiple n8n instances are introduced, include `destination_instance` in `details`; execution IDs may overlap across instances.

## Details conventions

Include only fields relevant to the observation. Use stable names:

```json
{
  "source": "django_worker",
  "operation_id": "b5d66092-a03e-4e84-9dd3-78db23165bd9",
  "attempt": 1,
  "workflow_id": "example-workflow-id",
  "http_status": 200,
  "duration_ms": 340,
  "results": [{"table": "jobs_processed", "id": "101"}]
}
```

`operation_id` groups observations for the same logical step, and `attempt` distinguishes retries. A polling operation may have multiple checks; record useful transitions and failures rather than logging every unchanged poll indefinitely. Optional `occurred_at` should be an ISO 8601 timestamp when delayed delivery makes the original observation time useful.

For failures, use `error_code`, a sanitized `message`, and optional n8n `node`. Result IDs should be strings so numeric and UUID identifiers share one representation without JavaScript integer precision loss. Result pointers are diagnostic, not foreign keys; allowlist any target table used for lookup and verify row ownership. Never turn arbitrary table names from JSON into dynamic SQL.

Webhook transport failures also record `transport_error` (the Requests exception class), `transport_reason` (the wrapped urllib3 reason class, when available), and `attempt`. Never log the exception string: it may contain request URLs or other sensitive transport context. `not_sent` identifies a connection-establishment failure proven to precede HTTP delivery; `delivery_unknown` does not establish whether an execution started. Exhausted proven non-delivery fails the request and reconciles/releases its wallet hold. Generic connection resets and read timeouts remain uncertain and are never automatically reposted. Older `response_lost` events without these fields cannot be retrospectively classified as proven non-delivery.

Do not store authorization headers, secrets, signed download URLs, full resumes, full generated documents, or full chat contents. Keep context small and useful for debugging.

## Producer and delivery contract

Django owns user authorization and database writes. React must not receive the service-role key. Prefer authenticated n8n-to-Django callbacks for reporting workflow observations; validate callback authentication and correlation before recording them.

Use parameterized inserts, including the producer-generated event ID:

```sql
insert into public.events (
  event_id, run_id, user_id, event_type,
  status, service, execution_id, details
)
values (
  :event_id, :run_id, :user_id, :event_type,
  :status, :service, :execution_id, :details
)
on conflict (event_id) do nothing;
```

The `:names` are application bind parameters, not literal SQL Editor syntax. Reuse an event ID only when redelivering the exact same observation. Start and completion observations get different event IDs. Do not use upserts that update rows: the application role has no update permission.

Deduplicating logs does not deduplicate business operations. An uncertain webhook response must not trigger an automatic paid-workflow retry. Reconcile first. Logging failures must not convert completed business work into a failure or cause that work to run again. Delivery is bounded to one batch per worker cycle, with connection/read timeouts of 3/5 seconds and no immediate retry. A log in the same transaction as failed business work can itself be rolled back. Monitor queue size and delivery warnings; persistent schema/permission errors retain the batch and require operator repair. The queue is not an immutable audit ledger.

## Access and indexes

RLS is enabled with no browser policies. Effective privileges at inspection were:

- `service_role`: SELECT and INSERT; no UPDATE or DELETE.
- `anon` and `authenticated`: no SELECT, INSERT, UPDATE, or DELETE.
- The database owner retains administrative access. Append-only is an application permission contract, not tamper-proof storage.

An informational RLS-with-no-policy finding is expected for this server-only table. Do not add a public policy to silence it. Django must filter any developer/support/user-facing endpoint appropriately; service-role access bypasses RLS.

Indexes are `events_pkey`, `events_run_timeline_idx` on `(run_id, created_at, event_id)` for non-null runs, `events_user_timeline_idx` on `(user_id, created_at DESC)` for non-null users, and `events_execution_idx` on `(service, execution_id, created_at)` for non-null executions. Do not make execution IDs unique. Add JSON or other indexes only after a measured query need.

## Diagnostic queries

```sql
-- Bind the run UUID to inspect its observations.
select created_at, event_type, status, service, execution_id, details
from public.events
where run_id = :run_id
order by created_at, event_id;

-- Bind the service and external execution identifier.
select created_at, run_id, event_type, status, details
from public.events
where service = :service and execution_id = :execution_id
order by created_at, event_id;
```

## Implementation and verification checklist

1. Capture the deployed event schema and owner-type repair in reviewed, versioned Supabase migrations. Current repository wallet migrations still contain the original text-owner comparison; do not assume they reproduce the repaired live schema. Review fresh-environment and existing-environment migration behavior separately.
2. The backend logging helper and worker delivery are implemented. An authenticated n8n callback API is not implemented; execution discovery uses the n8n API and matches request UUID plus profile ID. Any future callback must preserve that validation. Keep requests out of shared React primitives.
3. Job lifecycle instrumentation is implemented. Quote-only polling and unchanged execution polls are not logged. Extend to chats only when their application flows are implemented.
4. Test two users concurrently, multiple runs, repeated log delivery, lost acknowledgements, incorrect callback ownership, null/system context, and large external IDs. Verify invalid statuses, nonexistent profile IDs, non-object details, and execution IDs without services are rejected in an isolated test database.
5. Test effective browser/server permissions. Verify integration without launching live paid workflows or payment actions.
6. Define a retention period before sustained production logging. Purge with a separately authorized maintenance role: the application service role cannot DELETE. Consider time indexing or partitioning only when volume warrants it.

There are no manual paid-processing or correlation feature flags. Django validates the published workflow correlation before reservation and requires credentials and a fresh worker heartbeat. The events table does not replace that heartbeat, authorize charges, or settle holds. Preserve the existing request and wallet recovery rules. See [Dashboard request scenarios](dashboard-scenarios.md).

## Audit follow-ups

On 2026-12-02, Supabase's security, performance, and health checks completed with no warning or critical findings. Informational findings included 11 existing foreign keys without covering indexes and unused indexes. Review those indexes against query volume and parent deletion/update paths; unused indexes on a new, empty event table are not evidence they should be removed. This schema audit did not execute live workflow or wallet writes and does not establish end-to-end application compatibility after the owner-type migration.

## Exhausted recovery and user admission

Unresolved cancellations can now be archived when the user dismisses their notice.
Unknown requests without execution IDs are automatically archived after the
five-minute recovery window. A private JSON snapshot is written under `logs/`
before the active slot is released. Wallet settlement captures verified outputs
and releases the unused hold; failures continue in the worker's separate
`recovering` state. The original request and financial ledger are retained.
See [recovery deployment](unresolved-request-recovery.md) for the policy,
late-result billing consequences and persistent-volume requirements.


## Immediate execution ownership acknowledgement

The backend accepts an authenticated webhook response containing `request_id`, `user_id`, `workflow_id`, and `execution_id`. It compares the first three identifiers with the durable server-owned request and the configured workflow before binding the execution. A request cannot switch executions, and the database prevents one execution from belonging to multiple requests. A successful binding emits `execution.bound` with the request, profile, workflow and execution identifiers; browser-provided user or execution identifiers are never used for this association.

`python manage.py configure_workflow_tracking` reviews an early Respond to Webhook node for the Search and Custom entry points. `--apply` saves a private backup, refuses unpublished/concurrent edits, saves and reads back the proposed graph, then publishes the verified version. It forwards the original input to the existing branches and enables progress saving for fallback correlation. The command does not execute job processing. This patch is prepared locally; publishing it to n8n is a separate deployment action.

Fallback discovery explicitly searches running and waiting executions before completed history, and still requires matching request and profile identifiers in webhook data. Missing data never authorizes selecting the newest execution or stopping another user's work. External n8n cancellation maps to a stopped result and follows the ordinary wallet settlement path. The current UI has no cancellation control or cancellation-notice flow.
