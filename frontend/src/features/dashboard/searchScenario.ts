import type { SearchRun } from "./useSearchRun";
export type SearchScenario =
  | "checking"
  | "idle"
  | "running"
  | "status-error"
  | "failed"
  | "completed"
  | "save-warning"
  | "request-error";
export function searchScenario(
  run: SearchRun,
  ready: boolean,
  statusError: string,
  requestError: string,
): SearchScenario {
  if (run.status === "settling") return "save-warning";
  if (statusError || run.status === "unknown") return "status-error";
  if (!run.acknowledged && run.status === "failed") return "failed";
  if (["starting", "running"].includes(run.status)) return "running";
  if (requestError) return "request-error";
  if (!ready) return "checking";
  if (!run.acknowledged && ["stopped", "expired"].includes(run.status))
    return run.result_ids?.length ? "completed" : "save-warning";
  if (!run.acknowledged && run.status === "completed")
    return run.supabase_saved === true ? "completed" : "save-warning";
  return "idle";
}
