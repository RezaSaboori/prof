# Optimistic UI principles

Prof should respond to a user's action immediately while Django validates and
performs the real operation. Optimistic feedback is temporary presentation state
that must converge with the server; it is not permission to invent completed
work, saved results, confirmed cancellation, or captured charges.

## Choose what can be optimistic

Use immediate feedback for reversible presentation changes: selected controls,
request-in-progress messages, estimated available credit, and resetting cards
when Stop is pressed. Keep confirmed success and financial outcomes grounded in
backend responses and verified records.

Before adding an optimistic interaction, define its pending presentation,
authoritative confirmation, definite-rejection correction, uncertain-outcome
handling, and reload behavior. If these cannot be stated clearly, do not hide
the uncertainty behind a success message.

## Load stable data once and refresh for a reason

Wallet and unit-price information load when their cards mount. Changing the job
quantity calculates an estimate locally instead of making another quote request.
Django independently validates the real reservation when Start is submitted.

Refresh wallet/quote state after relevant mutations and settlement changes or an
explicit Reload action. Checkout confirmation has bounded follow-up reads to
allow payment-webhook processing. Do not restore recurring wallet/quote polling
to compensate for unclear ownership of a data update.

Idle dashboards do not poll request status. Active or uncertain requests check
progress while the document is visible; returning to the document can refresh
status. Backend recovery continues independently of these display refreshes.

Cached information can become stale, including through another device. Local
estimates must never override server-side authentication, ownership, wallet
validation, or admission checks.

## Start behavior

1. Allocate one request UUID for the submission and guard duplicate clicks.
2. Immediately show Processing and the appropriate message-card content.
3. Project the expected reservation in the wallet display. This indicates
   estimated available credit, not a confirmed charge.
4. Send the authenticated request with the same UUID to Django.
5. Apply returned request state and refresh authoritative wallet information.

On a definite rejection, restore the useful prior presentation, explain the
problem in the related card, and reconcile the wallet estimate. If the response
is lost, show uncertainty and reload progress rather than silently sending a
second operation. The backend decides which retries are safe.

The current Start HTTP request still performs preflight and dispatch on the
server while the browser shows immediate feedback. Do not describe this as an
implemented asynchronous dispatch queue; the local event queue delivers logs.

## Stop behavior

Stop submits immediately without a confirmation/preview round trip. Reset card
presentation and form values while cancellation is being resolved. Keep a new
Start disabled during the pending cancellation so it cannot race with the old
request. Do not imply that closing the modal or resetting the form killed an
external process or returned money.

On confirmation, apply the backend's stopped/settlement state. On failure, restore
the durable state and show the error modal plus a concise recovery message.
A valid acknowledgement can archive unresolved work and free the interactive
slot through the backend recovery policy. Merge the returned request state,
not just its presentation flags: retaining `unknown` after the server returns
`archived` recreates the processing loop this policy is intended to prevent.

Local dismissal preferences may suppress a repeated notice, but do not grant
permission to create new paid work while offline or while the backend still
rejects admission. See [Recovery principles](recovery-principles.md).

## Write for the user's task

Progress-recovery controls say **Reload**, because they refresh information.
Reserve **Try again** for intentionally submitting a new attempt after the old
operation has reached an appropriate terminal state.

Prefer “We cannot check progress right now. Please reload.” over explanations
about execution discovery, API responses, internal nodes, or transport failures.
Keep technical detail in private logs and diagnostic events. Authentication
failures retain the specific Sign in or Verify access action.

Use the existing message card for ongoing state and a modal for an actionable
stop failure. Do not reopen an acknowledged error on every poll. Include a
request reference where support needs it, without exposing raw upstream errors.

## Preserve interaction quality

Keep controls stable across pending and error states. Preserve keyboard focus,
input drafts where appropriate, semantic disabled states, and existing reduced-
motion behavior. Guard asynchronous responses by request identity/version so an
older response cannot replace a newer request's state.

Use Prof's existing React state/hooks, shared controls, tokens, and material
system. Feature hooks own requests; shared primitives must not import features
or call APIs. The application currently uses React 18; React 19's
`useOptimistic` is research guidance, not an available dependency to import.

## Required verification for future changes

- Delay the Start response and verify immediate Processing and wallet feedback.
- Reject Start and verify the wallet is corrected without duplicate work.
- Change quantity and verify that the price updates without another quote call.
- Advance an idle page's clock and verify there is no wallet/quote/status polling.
- Delay Stop and verify immediate card reset with new Start temporarily disabled.
- Fail Stop and verify the modal, recovery card, and preserved request identity.
- Return an archived acknowledgement and verify Start is available after reload.
- Cover expired authentication, stale responses, repeated clicks, keyboard focus,
  narrow viewports, and reduced motion using isolated fixtures.

## Implementation and related guides

- `frontend/src/features/dashboard/useSearchRun.ts` owns request feedback,
  concurrency guards, recovery, and acknowledgement reconciliation.
- `DashboardActionCard.tsx` calculates local reservation estimates;
  `BalanceCard.tsx` projects credit and reloads authoritative values.
- `DashboardMessageCard.tsx` and `DashboardRunDialogs.tsx` present state/errors.
- Browser coverage lives in `frontend/tests/dashboard-grid.spec.ts` and
  `frontend/tests/app.spec.ts`.
- [Responsiveness research and implementation decisions](dashboard-responsiveness.md).
- [Dashboard scenario reference](dashboard-scenarios.md).
- [Recovery principles](recovery-principles.md).

The research reference covers Nielsen's response-time thresholds, React's
optimistic-state/error-recovery model, and AWS's receiver-side idempotency
requirements. Immediate feedback improves perceived responsiveness; it does not
remove network latency or guarantee successful external processing.
