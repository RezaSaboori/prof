# Resume analysis scenarios

Django saves the resume to `user_info.original_resume` and sends the profile ID,
`run_id`, and analysis `event_id` to the preprocessing webhook. The webhook
returns `run_id` and `execution_id`. Django checks the execution and the profile
write before marking the resume ready for review.

| Scenario | Django behavior | Dashboard behavior |
| --- | --- | --- |
| Analysis is queued or running | Track the current execution under the submitted run. | Show analysis progress. The user can leave and return. |
| A verified execution ends without results and fewer than three attempts have been used | Queue another attempt after the result grace period. Keep the run ID and create a new analysis event. | Keep showing analysis progress. |
| Django cannot confirm webhook delivery | Keep checking for the current execution. An ambiguous response never starts a duplicate attempt. | Explain the uncertainty. Retry checks status. |
| Sending fails with attempts available | Allow a manual Retry for the saved submission. The attempt counter carries forward. | Show the send failure and offer Retry or Cancel. |
| Three attempts are exhausted | Persist the failure and stop scheduling analysis. The retry endpoint rejects further attempts for that submission. | Explain that analysis failed after three attempts and offer Back to draft. Preserve the resume text or PDF draft. |
| The user returns to the draft and submits it explicitly | Start a new submission with a fresh attempt budget. | Show analysis progress for the new submission. |

Cancellation retires the active submission and queues a
`resume.analysis.cancelled` event linked to the analysis event when one exists.
Django stops polling and retrying. An execution already delivered to n8n can
continue independently.
