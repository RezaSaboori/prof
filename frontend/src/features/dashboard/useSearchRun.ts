import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, errorMessage, post } from "@/lib/api";
import { searchScenario } from "./searchScenario";
export interface SearchRun {
  id?: string;
  status: string;
  message?: string;
  mode?: string;
  input_url?: string;
  acknowledged?: boolean;
  supabase_saved?: boolean | null;
  result_ids?: (number | string)[];
  result_count?: number;
  settlement_state?: string;
  reserved_cents?: number;
  captured_cents?: number;
  released_cents?: number;
  presentation_reset?: boolean;
  expires_at?: string | null;
}
export function useSearchRun() {
  const [run, setRun] = useState<SearchRun>({ status: "idle" });
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (run.settlement_state)
      window.dispatchEvent(new Event("prof:wallet-changed"));
  }, [run.id, run.settlement_state, run.reserved_cents]);
  const [error, setError] = useState(""),
    [requestError, setRequestError] = useState("");
  const [retrying, setRetrying] = useState(false),
    [retryAttempts, setRetryAttempts] = useState(0);
  const [authGate, setAuthGate] = useState<"login" | "pin" | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const [resetting, setResetting] = useState(false);
  const [requestCode, setRequestCode] = useState("");
  const resetLock = useRef(false);
  const lock = useRef(false),
    version = useRef(0),
    polling = useRef<AbortController>();
  const refresh = useCallback(async (manual = false): Promise<boolean> => {
    if (lock.current) return false;
    if (polling.current && !polling.current.signal.aborted) {
      if (!manual) return false;
      polling.current.abort();
      version.current++;
    }
    const controller = new AbortController();
    polling.current = controller;
    const epoch = version.current;
    if (manual) {
      setRetrying(true);
      setRetryAttempts((value) => value + 1);
    }
    try {
      const data = await api<{ run: SearchRun }>(
        "/dashboard/api/mentor/status/" + (manual ? "?retry=1" : ""),
        { signal: controller.signal },
      );
      if (!controller.signal.aborted && epoch === version.current) {
        setRun(data.run);
        setReady(true);
        setAuthGate(null);
        setError("");
        if (data.run.status !== "unknown") {
          setRetryAttempts(0);
        }
        return true;
      }
    } catch (failure) {
      if (!controller.signal.aborted && epoch === version.current) {
        setError(errorMessage(failure));
        if (failure instanceof ApiError)
          setAuthGate(
            failure.data.code === "pin_required"
              ? "pin"
              : failure.status === 401
                ? "login"
                : null,
          );
      }
    } finally {
      if (polling.current === controller) {
        polling.current = undefined;
        setRetrying(false);
      }
    }
    return false;
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = ["starting", "running", "unknown", "settling"].includes(
      run.status,
    )
      ? window.setInterval(check, 7000)
      : undefined;
    document.addEventListener("visibilitychange", check);
    return () => {
      polling.current?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refresh, run.status]);
  const mutate = async (
    url: string,
    payload: unknown,
    reserveCents = 0,
  ): Promise<boolean> => {
    if (lock.current || retrying) return false;
    lock.current = true;
    version.current++;
    polling.current?.abort();
    setBusy(true);
    setRequestError("");
    setRequestCode("");
    setError("");
    const previous = run;
    const requestId = crypto.randomUUID();
    if (url.endsWith("/start/")) {
      setRun({
        id: requestId,
        status: "starting",
        reserved_cents: reserveCents,
        mode: url.includes("custom") ? "custom" : "search",
      });
      window.dispatchEvent(
        new CustomEvent("prof:wallet-reserve", { detail: reserveCents }),
      );
    }
    let success = false;
    try {
      const data = await post<{ run?: SearchRun }>(
        url,
        url.endsWith("/start/")
          ? { ...(payload as object), request_id: requestId }
          : payload,
      );
      if (data.run) setRun(data.run);
      success = true;
    } catch (failure) {
      if (failure instanceof ApiError) {
        setRequestCode(String(failure.data.code || ""));
        if (failure.status === 401) setAuthGate("login");
        if (failure.data.code === "pin_required") setAuthGate("pin");
        const returned = failure.data.run as SearchRun | undefined;
        if (returned?.id) setRun(returned);
        else setRun(previous);
        if (returned?.status !== "failed")
          setRequestError(
            failure.data.code === "processing_unavailable"
              ? "Processing is temporarily unavailable. Please try again shortly."
              : errorMessage(failure),
          );
      } else {
        setReady(false);
        setError("We cannot check progress right now. Please reload.");
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
    const checked = await refresh();
    window.dispatchEvent(new Event("prof:wallet-changed"));
    return success && checked;
  };
  const reset = async () => {
    if (resetLock.current) return false;
    if (
      lock.current ||
      retrying ||
      ["starting", "running", "unknown", "settling"].includes(run.status)
    )
      return false;
    resetLock.current = true;
    setResetting(true);
    try {
      if (
        run.id &&
        !run.acknowledged &&
        ["failed", "completed", "stopped", "expired"].includes(run.status)
      ) {
        if (
          !(await mutate("/dashboard/api/mentor/acknowledge/", {
            id: run.id,
            prepare_only:
              run.status === "completed" && Boolean(run.result_ids?.length),
          }))
        )
          return false;
      } else {
        setRequestError("");
        setError("");
      }
      setRetryAttempts(0);
      setResetVersion((value) => value + 1);
      return true;
    } finally {
      resetLock.current = false;
      setResetting(false);
    }
  };
  const completionLock = useRef(false);
  const acknowledgeResults = useCallback(
    async (loadedIds: (string | number)[]) => {
      if (
        completionLock.current ||
        run.acknowledged ||
        !run.id ||
        !run.result_ids?.length ||
        !["completed", "stopped", "expired", "failed"].includes(run.status) ||
        !run.result_ids.every((id) =>
          loadedIds.map(String).includes(String(id)),
        )
      )
        return;
      completionLock.current = true;
      try {
        const data = await post<{ run: SearchRun }>(
          "/dashboard/api/mentor/acknowledge/",
          { id: run.id, loaded_result_ids: loadedIds },
        );
        if (data.run)
          setRun((current) =>
            current.id === data.run.id
              ? {
                  ...current,
                  acknowledged: true,
                  presentation_reset: data.run.presentation_reset,
                }
              : current,
          );
        else await refresh();
      } finally {
        completionLock.current = false;
      }
    },
    [run, refresh],
  );
  const scenario = searchScenario(run, ready, error, requestError);
  return {
    run,
    ready,
    busy: busy || resetting,
    acknowledgeResults,
    requestCode,
    authGate,
    error,
    requestError,
    refresh,
    mutate,
    reset,
    resetVersion,
    retryStatus: () => refresh(true),
    retrying,
    retryAttempts,
    scenario,
    active: ["starting", "running", "unknown", "settling"].includes(run.status),
  };
}
export type DashboardSearch = ReturnType<typeof useSearchRun>;
