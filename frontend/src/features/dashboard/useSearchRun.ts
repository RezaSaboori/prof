import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, errorMessage, post } from "@/lib/api";
export interface SearchRun {
  id?: string;
  status: string;
  message?: string;
  mode?: string;
  input_url?: string;
  acknowledged?: boolean;
  supabase_saved?: boolean | null;
}
export function useSearchRun() {
  const [run, setRun] = useState<SearchRun>({ status: "idle" }),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    version = useRef(0),
    polling = useRef<AbortController>();
  const refresh = useCallback(async () => {
    if (lock.current || (polling.current && !polling.current.signal.aborted))
      return;
    const controller = new AbortController();
    polling.current = controller;
    const epoch = version.current;
    try {
      const data = await api<{ run: SearchRun }>(
        "/dashboard/api/mentor/status/",
        { signal: controller.signal },
      );
      if (!controller.signal.aborted && epoch === version.current) {
        setRun(data.run);
        setReady(true);
        setError("");
      }
    } catch (error) {
      if (!controller.signal.aborted && epoch === version.current)
        setError(errorMessage(error));
    } finally {
      if (polling.current === controller) polling.current = undefined;
    }
  }, []);
  useEffect(() => {
    void refresh();
    const check = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(check, 7000);
    document.addEventListener("visibilitychange", check);
    return () => {
      polling.current?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refresh]);
  const mutate = async (url: string, payload: unknown) => {
    if (lock.current) return;
    lock.current = true;
    version.current++;
    polling.current?.abort();
    setBusy(true);
    setError("");
    try {
      const data = await post<{ run?: SearchRun }>(url, payload);
      if (data.run) setRun(data.run);
    } catch (error) {
      if (error instanceof ApiError && error.data.run)
        setRun(error.data.run as SearchRun);
      else if (!(error instanceof ApiError)) setReady(false);
      setError(
        errorMessage(error) +
          (!(error instanceof ApiError)
            ? " The outcome is uncertain; check status before trying again."
            : ""),
      );
    } finally {
      lock.current = false;
      setBusy(false);
      void refresh();
    }
  };
  return {
    run,
    ready,
    busy,
    error,
    refresh,
    mutate,
    active: ["starting", "running", "unknown"].includes(run.status),
  };
}
