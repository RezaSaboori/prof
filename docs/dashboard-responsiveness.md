# Dashboard responsiveness and recovery

## Research and decisions

Immediate feedback preserves the feeling of direct interaction: Nielsen's response-time research distinguishes approximately 0.1-second feedback, one-second continuity and longer operations that require progress feedback. Prof therefore updates request controls and the message card immediately rather than waiting for remote processing. Source: https://www.nngroup.com/articles/response-times-3-important-limits/

Optimistic state is a temporary projection that must reconcile with the authoritative result or recover from rejection. React documents this pattern and error recovery in its optimistic UI guidance. Prof uses existing React 18 state rather than introducing React 19's useOptimistic API. Starting work is represented as Processing, never as completed output. Source: https://react.dev/reference/react/useOptimistic

Automatic retries require more than an execution search: a missing record can mean delayed visibility, and cancellation can race with completion. AWS's idempotent API guidance relies on receiver-enforced client request tokens to make repeated operations safe. Prof's diagnostic events are observations, not receiver-side admission locks. Source: https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/

Requests explicitly identifies ConnectTimeout as safe to retry. Prof now retries webhook connection timeouts up to three total attempts, using the same request payload and short exponential delays. Read timeouts, resets, HTTP errors and lost acknowledgements remain ambiguous and go through existing execution reconciliation; they are not automatically reposted. Source: https://requests.readthedocs.io/en/latest/_modules/requests/exceptions/

## Implemented behavior

- Wallet and unit-price information load when their cards mount. Neither uses a recurring 15-second timer.
- Quantity changes calculate the reservation estimate locally from the returned unit price and available credit. Take a Job uses the current $1 product price; Django independently validates every reservation. Pricing changes must update this estimate as well.
- The stepper remains usable when a price check is pending or the selected amount exceeds available credit. Start still requires a valid initial quote.
- Pressing Start immediately selects the Processing scenario, locks duplicate submissions and projects the estimated wallet reservation. This is available credit feedback, not a confirmed charge.
- A definite rejection restores the previous request presentation. Authoritative wallet reads after the mutation and settlement changes reconcile the projected balance. Wallet reload failures remain visible; an estimate is not evidence that credit was captured.
- Idle dashboards no longer poll request status every seven seconds. Active or uncertain work still polls, only while the document is visible. The server worker continues recovery independently of browser visibility.
- Status-recovery controls say Reload. They reload progress; they never start the work again. Missing progress uses: “We can’t check progress right now. Please reload.” Authentication recovery retains its specific sign-in/PIN action.
- Checkout confirmation retains its two bounded follow-up reads to allow webhook settlement; this is not continuous wallet polling.

## Limits and further work

Safe automatic resubmission after an ambiguous acknowledgement requires an atomic admission gate in n8n or its gateway keyed by request UUID, plus durable recovery of the original execution. That gate must cover all side effects, not just wallet reservation or result-row deduplication. Until then, do not stop and recreate an execution solely because it is absent from a status response or diagnostic log.

The current Start endpoint still performs its backend preflight and dispatch within the request. The UI responds optimistically while it waits. A future durable background dispatch queue can make server acknowledgement immediate as well, but must preserve admission deduplication and recovery across crashes.

Verify quantity changes without additional quote requests, delayed-start feedback, wallet correction after rejection, idle traffic, authentication failures, and status reload without a second start POST. Keep externally visible success, saved results and captured charges grounded in backend state.

## Optimistic cancellation

Stop now acts immediately without a confirmation/preview round trip. It resets the cards while Django resolves cancellation. Starting another request remains disabled until the cancellation request resolves. A failure restores the durable request and opens the error modal. The UI reset is not proof of a refund or remote cancellation.

Cancellation uses an atomic local non-dispatch fence first, then a stored execution ID or verified event-table hint, followed by API discovery and stop verification. The local queue and Supabase log are diagnostic evidence only. A missing log cannot establish that the webhook never ran.

The adapter requests cancellation of the identified root execution. n8n cancellation propagation to awaited subworkflows depends on deployment support; detached child executions and already-issued external side effects are not guaranteed killed by this application change. Do not describe a root status response as proof that every remote side effect was undone. Verify the deployment's cancellation propagation before promising a hard process-tree kill. Reference: https://github.com/n8n-io/n8n/blob/master/packages/cli/src/workflow-execute-additional-data.ts
