"""Retry connection establishment only; never replay an ambiguous dispatch."""
import time
import requests
from urllib3.exceptions import MaxRetryError, NewConnectionError
from .event_log import record_event


class DispatchNotSent(requests.RequestException):
    """All attempts demonstrably failed before HTTP delivery began."""


def failure_details(error):
    wrapped = error.args[0] if error.args else None
    reason = wrapped.reason if isinstance(wrapped, MaxRetryError) else None
    return {'transport_error': type(error).__name__,
            'transport_reason': type(reason).__name__ if reason is not None else None}


def definitely_not_sent(error):
    if isinstance(error, requests.ConnectTimeout):
        return True
    wrapped = error.args[0] if error.args else None
    return (isinstance(error, requests.ConnectionError) and isinstance(wrapped, MaxRetryError)
            and isinstance(wrapped.reason, NewConnectionError))


def dispatch(run, url, payload, headers):
    for attempt in range(3):
        try:
            return requests.post(url, json=[payload], headers=headers,
                                 timeout=(5, 30), allow_redirects=False)
        except requests.RequestException as exc:
            safe = definitely_not_sent(exc)
            record_event(run, 'webhook.connect', 'failed' if safe else 'unknown', service='n8n',
                         details={'attempt': attempt + 1, 'error_code': 'not_sent' if safe else 'delivery_unknown',
                                  **failure_details(exc)})
            if not safe:
                raise
            if attempt == 2:
                raise DispatchNotSent('No HTTP request was delivered') from exc
            time.sleep(0.2 * (2 ** attempt))
