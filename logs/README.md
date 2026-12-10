# Unresolved request reports

Django writes one JSON report per archived request here. Reports contain request
correlation, processing and wallet state, timestamps, failure reason, and pending
diagnostic events. They deliberately exclude documents, input URLs, email
addresses, credentials and raw network exception strings.

JSON files and temporary writes are ignored by Git. Never serve this directory
through Django static/media routes or the public web server. Restrict its OS
permissions to the application/support accounts. In production mount a persistent
volume shared by web and worker processes; ephemeral container storage is not a
durable incident archive. Collect reports centrally with access controls and an
explicit retention policy. Monitor available disk space and report-write errors.

Archiving removes a request from the interactive active-task slot, not from the
database. The wallet RPC closes the old hold based on verified completed results.
Late results cannot reopen the settled reservation. If the wallet is unavailable,
the worker retries settlement in the separate `recovering` state; paid admission
can still be unavailable until the wallet recovers. No refund is fabricated.

The report is evidence for support, not proof that a remote process was killed.
