import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, post } from "@/lib/api";
import type { DocumentField, DocumentState, Job } from "./types";
import { appendEdit, moveEdit } from "./history";
interface Draft {
  value: string;
  revisionId: string | number | null;
  history: string[];
  index: number;
}
export function useDocument(job: Job, field: DocumentField) {
  const [state, setState] = useState<DocumentState>(),
    [draft, setDraft] = useState<Draft>({
      value: job[field] || "",
      revisionId: null,
      history: [job[field] || ""],
      index: 0,
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    request = useRef<AbortController>(),
    version = useRef(0),
    touched = useRef(false);
  const base = { id: job.id, field };
  const apply = useCallback((data: DocumentState, force = false) => {
    setState(data);
    if (!touched.current || force) {
      const selected = data.revisions.find(
        (r) => String(r.id) === String(data.open_revision_id),
      );
      const value =
        selected?.metadata?.status === "processing"
          ? data.saved_value
          : (selected?.content ?? data.saved_value);
      setDraft({
        value,
        revisionId: selected?.id ?? data.saved_revision_id,
        history: [value],
        index: 0,
      });
      touched.current = false;
    }
  }, []);
  const refresh = useCallback(
    async (keepError = false) => {
      if (lock.current || (request.current && !request.current.signal.aborted))
        return;
      const controller = new AbortController();
      request.current = controller;
      const epoch = version.current;
      try {
        const data = await api<DocumentState>(
          `/dashboard/api/jobs/document/state/?id=${encodeURIComponent(job.id)}&field=${field}`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted && epoch === version.current) {
          apply(data);
          if (!keepError) setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(errorMessage(e));
      } finally {
        if (request.current === controller) request.current = undefined;
      }
    },
    [job.id, field, apply],
  );
  useEffect(() => {
    void refresh();
    return () => request.current?.abort();
  }, [refresh]);
  useEffect(() => {
    if (!state?.processing) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 2000);
    return () => clearInterval(timer);
  }, [state?.processing, refresh]);
  const mutate = async (
    action: string,
    extra: Record<string, unknown> = {},
  ) => {
    if (lock.current) return false;
    lock.current = true;
    version.current++;
    request.current?.abort();
    setBusy(true);
    setError("");
    try {
      const data = await post<DocumentState>(
        `/dashboard/api/jobs/document/${action}/`,
        { ...base, ...extra },
      );
      apply(data, true);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      // Reconcile an ambiguous write with a read; never repeat the write automatically.
      lock.current = false;
      void refresh(true);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const edit = (value: string) => {
    touched.current = true;
    setDraft((previous) => ({ ...previous, ...appendEdit(previous, value) }));
  };
  const history = (delta: number) => {
    touched.current = true;
    setDraft((previous) => ({ ...previous, ...moveEdit(previous, delta) }));
  };
  const select = (id: string) => {
    const row = state?.revisions.find((r) => String(r.id) === id);
    if (row) {
      touched.current = true;
      setDraft({
        value: row.content || "",
        revisionId: row.id,
        history: [row.content || ""],
        index: 0,
      });
    }
  };
  return {
    state,
    draft,
    busy,
    error,
    refresh,
    edit,
    history,
    select,
    mutate,
    dirty: Boolean(
      state &&
        (draft.value !== state.saved_value ||
          String(draft.revisionId) !== String(state.saved_revision_id)),
    ),
    save: () =>
      mutate("save", {
        value: draft.value,
        current_revision_id: draft.revisionId,
      }),
    revise: (instruction: string) =>
      mutate("revision", {
        instruction,
        current_value: draft.value,
        current_revision_id: draft.revisionId,
      }),
  };
}
