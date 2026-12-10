import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, post } from "@/lib/api";
import type { DocumentField, DocumentState, Job, Revision } from "./types";
import { appendEdit, moveEdit, type EditHistory } from "./history";

interface Draft extends EditHistory {
  revisionId: Revision["id"] | null;
  selections: [number, number][];
}

function draftFrom(value: string, revisionId: Draft["revisionId"]): Draft {
  return {
    value,
    revisionId,
    history: [value],
    index: 0,
    selections: [[value.length, value.length]],
  };
}

type Mutation =
  | "save"
  | "revision"
  | "revision/dismiss"
  | "revision/notice/ack";
const requestPath = "/dashboard/api/jobs/document/";

export function useDocument(job: Job, field: DocumentField, open: boolean) {
  const [state, setState] = useState<DocumentState>();
  const [draft, setDraft] = useState(() => draftFrom(job[field] || "", null));
  const [busy, setBusy] = useState<Mutation>();
  const [error, setError] = useState("");
  const lock = useRef(false);
  const request = useRef<AbortController>();
  const revisions =
    state?.revisions.filter((row) => row.metadata?.status !== "processing") ??
    [];
  const revisionIndex = revisions.findIndex(
    (row) => String(row.id) === String(draft.revisionId),
  );

  const apply = useCallback(
    (
      data: DocumentState,
      target: "open" | "saved" | "saveResponse" | "preserve" = "open",
    ) => {
      setState(data);
      if (target === "preserve") return;
      if (target === "saveResponse") {
        setDraft((current) =>
          current.value === data.saved_value
            ? { ...current, revisionId: data.saved_revision_id }
            : draftFrom(data.saved_value, data.saved_revision_id),
        );
        return;
      }
      const id =
        target === "saved"
          ? data.saved_revision_id
          : (data.open_revision_id ?? data.saved_revision_id);
      const row = data.revisions.find(
        (revision) => String(revision.id) === String(id),
      );
      if (
        row &&
        row.metadata?.status !== "processing" &&
        String(row.id) !== String(data.saved_revision_id)
      ) {
        setDraft(draftFrom(row.content, row.id));
      } else {
        setDraft(draftFrom(data.saved_value, data.saved_revision_id));
      }
    },
    [],
  );

  const refresh = useCallback(
    async (preserve = false) => {
      if (lock.current || (request.current && !request.current.signal.aborted))
        return;
      const controller = new AbortController();
      request.current = controller;
      try {
        const data = await api<DocumentState>(
          `${requestPath}state/?id=${encodeURIComponent(job.id)}&field=${field}`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          apply(data, preserve ? "preserve" : "open");
          if (!preserve) setError("");
        }
      } catch (error) {
        if (!controller.signal.aborted && !preserve)
          setError(errorMessage(error));
      } finally {
        if (request.current === controller) request.current = undefined;
      }
    },
    [job.id, field, apply],
  );

  useEffect(() => {
    if (!open) return;
    void refresh();
    return () => request.current?.abort();
  }, [open, refresh]);

  useEffect(() => {
    if (!open || !state?.processing) return;
    const poll = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(poll, 2000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [open, state?.processing, refresh]);

  const mutate = async (
    action: Mutation,
    extra: Record<string, unknown> = {},
  ) => {
    if (lock.current) return false;
    lock.current = true;
    request.current?.abort();
    setBusy(action);
    setError("");
    try {
      const data = await post<DocumentState>(`${requestPath}${action}/`, {
        id: job.id,
        field,
        ...extra,
      });
      apply(
        data,
        action === "save"
          ? "saveResponse"
          : action === "revision/dismiss"
            ? "saved"
            : action === "revision/notice/ack"
              ? "preserve"
              : "open",
      );
      return true;
    } catch (error) {
      setError(errorMessage(error));
      lock.current = false;
      void refresh(true);
      return false;
    } finally {
      lock.current = false;
      setBusy(undefined);
    }
  };

  const selectRelative = (delta: number) => {
    const row = revisions[revisionIndex + delta];
    if (!row) return;
    const value =
      String(row.id) === String(state?.saved_revision_id)
        ? (state?.saved_value ?? row.content)
        : row.content;
    setDraft(draftFrom(value, row.id));
  };

  return {
    state,
    draft,
    busy,
    error,
    refresh,
    edit: (value: string, selection: [number, number]) =>
      setDraft((current) => {
        const next = appendEdit(current, value);
        if (next === current) return current;
        const selections = [
          ...current.selections.slice(0, current.index + 1),
          selection,
        ].slice(-next.history.length);
        return { ...current, ...next, selections };
      }),
    restore: (value: string) =>
      setDraft((current) => draftFrom(value, current.revisionId)),
    moveEdit: (delta: number) =>
      setDraft((current) => ({ ...current, ...moveEdit(current, delta) })),
    selectRelative,
    canUndoRevision: revisionIndex > 0,
    canRedoRevision: revisionIndex >= 0 && revisionIndex < revisions.length - 1,
    hasRevisions: revisions.length > 1,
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
    dismiss: () => mutate("revision/dismiss"),
    acknowledgeNotice: () =>
      mutate("revision/notice/ack", {
        revision_id: state?.revision_error_revision_id,
      }),
  };
}
