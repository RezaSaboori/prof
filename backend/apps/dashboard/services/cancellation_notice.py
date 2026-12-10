"""User-facing cancellation advice; never include raw service responses."""
def cancellation_message(run, code):
    if code == 'execution_not_found':
        return ('We could not confirm the stop. Please reload to check progress. '
                'Check Jobs for any completed results.' if run.settlement_state == 'legacy' else
                'We could not confirm the stop. Please reload to check progress. '
                'Unused reserved credit will be released after settlement.')
    reasons = {
        'execution_not_found': 'We couldn’t locate the processing request to confirm that it stopped.',
        'stop_unsupported': 'The processing service doesn’t currently support confirmed cancellation for this request.',
        'service_auth': 'The processing service denied cancellation access. Contact support to verify this request.',
        'settlement_pending': 'Your wallet settlement could not yet be verified. We’re still checking this request’s outcome.',
        'check_in_progress': 'This request is being checked. Please wait a moment and try again.',
    }
    message = reasons.get(code, 'We couldn’t confirm that your request stopped because the processing service isn’t responding.')
    if run.settlement_state == 'legacy':
        return message+' Your request may still finish. Check Jobs for saved results, or contact support with the request reference before starting the same request again.'
    return message+(' Your request may still finish. Completed results will appear in Jobs; unused reserved credit will return to your wallet after settlement.'
                    ' Unresolved requests reach their settlement cutoff within 24 hours of starting. Please avoid starting the same request again while we verify its outcome.')
