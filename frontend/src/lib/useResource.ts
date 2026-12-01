import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "./api";
export function useResource<T>(url: string, interval = 0) {
  const [data, setData] = useState<T>(),
    [error, setError] = useState(""),
    [pending, setPending] = useState(true);
  const request = useRef<AbortController>();
  const reload = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await api<T>(url, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setData(result);
        setError("");
      }
      return result;
    } catch (error) {
      if (!controller.signal.aborted) setError(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setPending(false);
      if (request.current === controller) request.current = undefined;
    }
  }, [url]);
  useEffect(() => {
    setPending(true);
    setData(undefined);
    void reload();
    const refresh = () => {
      if (document.visibilityState === "visible" && !request.current)
        void reload();
    };
    const timer = interval ? window.setInterval(refresh, interval) : undefined;
    if (interval) document.addEventListener("visibilitychange", refresh);
    return () => {
      request.current?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload, interval]);
  return { data, setData, error, pending, reload };
}
