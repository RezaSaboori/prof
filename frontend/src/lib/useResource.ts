import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "./api";
interface RecoveryOptions<T> {
  attempts?: number;
  timeoutMs?: number;
  minimumRecoveryMs?: number;
  shouldPoll?: (value: T | undefined) => boolean;
}

export function useResource<T>(
  url: string,
  interval = 0,
  {
    attempts = 1,
    timeoutMs = 0,
    minimumRecoveryMs = 0,
    shouldPoll,
  }: RecoveryOptions<T> = {},
) {
  const [data, setData] = useState<T>(),
    [error, setError] = useState(""),
    [pending, setPending] = useState(true);
  const request = useRef<AbortController>();
  const latest = useRef(data);
  latest.current = data;
  const replace = useCallback((value: T) => {
    request.current?.abort();
    request.current = undefined;
    latest.current = value;
    setData(value);
    setError("");
    setPending(false);
  }, []);
  const reload = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    const started = Date.now();
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          controller.signal.removeEventListener("abort", finish);
          resolve();
        };
        const timer = setTimeout(finish, ms);
        controller.signal.addEventListener("abort", finish, { once: true });
      });
    try {
      for (let attempt = 0; attempt < attempts; attempt++) {
        if (controller.signal.aborted) return;
        const attemptController = new AbortController();
        const abort = () => attemptController.abort();
        controller.signal.addEventListener("abort", abort, { once: true });
        const timeout = timeoutMs ? setTimeout(abort, timeoutMs) : undefined;
        try {
          const result = await api<T>(url, {
            signal: attemptController.signal,
          });
          if (!controller.signal.aborted) {
            setData(result);
            setError("");
          }
          return result;
        } catch (error) {
          if (controller.signal.aborted) return;
          const transient =
            !(error instanceof ApiError) ||
            error.status >= 500 ||
            [408, 429].includes(error.status);
          if (transient && attempt + 1 < attempts) {
            await wait(1000 * (attempt + 1));
            continue;
          }
          if (transient)
            await wait(Math.max(0, minimumRecoveryMs - (Date.now() - started)));
          if (!controller.signal.aborted) setError(errorMessage(error));
          return;
        } finally {
          clearTimeout(timeout);
          controller.signal.removeEventListener("abort", abort);
        }
      }
    } finally {
      if (!controller.signal.aborted) setPending(false);
      if (request.current === controller) request.current = undefined;
    }
  }, [url, attempts, timeoutMs, minimumRecoveryMs]);
  useEffect(() => {
    setPending(true);
    setData(undefined);
    void reload();
    const refresh = () => {
      if (
        document.visibilityState === "visible" &&
        !request.current &&
        (!shouldPoll || shouldPoll(latest.current))
      )
        void reload();
    };
    const timer = interval ? window.setInterval(refresh, interval) : undefined;
    if (interval) document.addEventListener("visibilitychange", refresh);
    return () => {
      request.current?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload, interval, shouldPoll]);
  return { data, setData, replace, error, pending, reload };
}
