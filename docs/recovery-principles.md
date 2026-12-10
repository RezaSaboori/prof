# Recovery principles

Prof must preserve evidence and financial correctness while letting users move on
from an unresolved request. These principles apply to future Django integrations,
background workers, and React features. The current job implementation is the
reference; new features must define their own compensation and admission rules.

## Separate the three kinds of state

- **Presentation:** what the user sees, dismisses, or resets.
- **Operation:** what Django and the external service have actually accepted,
  completed, cancelled, or left uncertain.
- **Financial state:** what the wallet ledger has reserved, captured, or released.

Changing one does not prove a change to the others. Closing a modal cannot prove
an execution stopped. An archived request is not a confirmed cancellation. An
optimistic wallet number is not a settled transaction.

## Classify failure before choosing recovery

1. **Definite rejection or proven non-delivery:** fail the operation, reconcile
   any reservation, and restore useful controls. Do not retain an indefinite
   Processing state for an operation known not to have started.
2. **Ambiguous delivery or unavailable progress:** retain correlation identifiers
   and search for the accepted execution. A missing event or execution record is
   not proof that the external service never received the request.
3. **Confirmed external completion:** verify its outputs and settle against
   authoritative records before presenting confirmed results or charges.
4. **Exhausted uncertainty:** save a private failure report and move the request
   out of the interactive active-task slot into background recovery.

Use sanitized exception classes and stable error codes to distinguish these
cases. Never reduce every transport error to an unexplained generic timeout.

## Bound retries and isolate exhausted work

Retry idempotent reads with a bounded budget. Retry a webhook submission only
when its transport failure proves that HTTP delivery never began, or when the
receiver provides an atomic deduplication contract. Reuse the original request
identifier; a fresh UUID can turn a retry into different paid work.

The current job policy archives an `unknown` request without an execution ID
after reconciliation when its age from creation exceeds five minutes. This is
an application policy, not a universal timeout. A known running execution is not
automatically archived merely for taking five minutes. A valid acknowledgement
of an unresolved cancellation notice can also initiate archiving.

Do not silently expand this policy to payments, external messages, or other
irreversible side effects. Specify the cost and consequences of abandonment for
each new integration before allowing it to unblock another operation.

## Preserve evidence before clearing the active slot

Write `logs/<request UUID>.json` before changing the request to `recovering`.
Reports include the original request state, failure reason, timestamps, wallet
amounts, and up to 100 recent pending events through an explicit field allowlist.
They are snapshots, not the current settlement authority.

- Preserve the original request, execution references, events, and wallet ledger.
- Never log credentials, authorization headers, documents, input URLs, email
  addresses, or raw exception strings.
- Keep reports private, ignored by Git, and outside static/media hosting.
- Do not overwrite the original incident snapshot during recovery retries.
- If report creation fails, retain the request and alert operators rather than
  silently discarding the evidence.

## Compensate and unblock truthfully

For jobs, moving to `recovering` frees Django's active-request slot. The worker
uses the idempotent wallet settlement RPC to capture only verified completed
results and release unused credit. Successful recovery ends in `archived`.

Closing the old hold also removes Supabase's one-open-wallet-request obstacle.
The current policy accepts the cost of late work: later results cannot reopen
the settled reservation or create another charge for that request.

If settlement is unavailable, keep the separate recovery record and retry in the
worker. The interface may reset, but paid admission can still be unavailable
until the old financial hold is resolved. Never fabricate a refund or claim that
all new paid requests can proceed during a wallet outage.

Use conditional state updates to avoid overwriting a concurrent completion.
Cancellation before dispatch must atomically fence off the send path. Event-log
hints must be verified against request and user identifiers before stopping any
external execution. Never choose an execution by timestamp or latest ID alone.

## Keep recovery independent of the browser

The reconciliation worker continues after navigation or browser closure. The
frontend must accept the full owner-scoped acknowledgement response, including
`archived` or `recovering`, rather than retaining an obsolete `unknown` status.
Dismissal preferences may be cached locally; operational decisions remain in
Django and the wallet ledger.

For production, supervise the worker, share the Django database between web and
worker services, and mount persistent private report storage. Monitor heartbeat,
recovery age, settlement failures, event-delivery backlog, and disk capacity.
Define retention and support ownership before sustained production use.

## Required verification for future changes

- Definite non-delivery releases unused credit without a duplicate dispatch.
- Ambiguous delivery is not blindly reposted or falsely labelled cancelled.
- Different users cannot discover, stop, acknowledge, or archive each other's work.
- Archiving frees the active slot and preserves request/report/ledger history.
- Settlement outages stay recoverable without invented financial updates.
- Disk or permission failures do not silently discard the request.
- Late completion and stale polling cannot revive a settled or archived request.
- Reloading the page does not recreate a dismissed, archived processing loop.

## Implementation and related guides

- Backend: `backend/apps/dashboard/services/failure_recovery.py`,
  `mentor_tracking.py`, `workflow_billing.py`, and `webhook_dispatch.py`.
- Worker: `backend/apps/dashboard/management/commands/reconcile_workflows.py`.
- Regression coverage: `test_failure_recovery.py`, `test_workflow_billing.py`,
  `test_events.py`, and `test_webhook_dispatch.py` in the dashboard app.
- [Optimistic UI principles](optimistic-ui-principles.md).
- [Recovery deployment and business policy](unresolved-request-recovery.md).
- [Event schema and delivery](events.md).

The research basis is documented in the deployment guide: Microsoft's
compensating-transaction pattern, AWS's bounded-retry guidance, and OWASP's
logging recommendations. These principles describe Prof's implementation and
its deliberate tradeoffs; they do not establish hard cancellation support in an
external service.
