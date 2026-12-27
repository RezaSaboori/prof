import { useCallback, useRef, useState } from "react";
import { api, csrfToken, errorMessage, post } from "@/lib/api";
import { useResource } from "@/lib/useResource";

const endpoint = "/dashboard/api/resume/";
export const maxResumeLength = 50_000;
export interface ResumeStatus {
  resume_analysis: boolean;
  resume_confirmation: boolean;
  reviewed_sections?: string[];
  phase:
    | "idle"
    | "draft"
    | "queued"
    | "dispatching"
    | "processing"
    | "uncertain"
    | "completing"
    | "failed"
    | "cancelled"
    | "review";
  error: string;
  retry_id: string | null;
  draft: { id: string; filename: string; size?: number | null } | null;
  submission?: {
    id: string;
    source: "pdf" | "write";
    text: string | null;
  } | null;
  notice_pending: boolean;
}

export interface ResumeIssue {
  title: string;
  message: string;
}

export function isResumeProcessing(status?: ResumeStatus) {
  return Boolean(
    status &&
      !status.resume_analysis &&
      !status.resume_confirmation &&
      [
        "queued",
        "dispatching",
        "processing",
        "uncertain",
        "completing",
      ].includes(status.phase),
  );
}

export async function claimResumeNotice() {
  return (await post<{ claimed: boolean }>(endpoint + "notice/", {})).claimed;
}

function uploadPdf(file: File, onProgress: (progress: number) => void) {
  return new Promise<ResumeStatus>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", endpoint + "draft/");
    request.responseType = "json";
    request.timeout = 120_000;
    request.setRequestHeader("X-CSRFToken", csrfToken());
    request.setRequestHeader("Accept", "application/json");
    request.setRequestHeader("X-Requested-With", "XMLHttpRequest");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total)
        onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300 && request.response)
        resolve(request.response);
      else
        reject(
          new Error(
            request.response?.error ||
              "We couldn’t upload this PDF. Please try again.",
          ),
        );
    };
    request.onerror = request.ontimeout = () =>
      reject(
        new Error(
          "The upload couldn’t be confirmed. Check your connection and try again.",
        ),
      );
    const form = new FormData();
    form.append("resume", file);
    request.send(form);
  });
}

export function useResumeOnboarding(profileActive: boolean) {
  const profileVisible = useRef(profileActive);
  profileVisible.current = profileActive;
  const shouldPoll = useCallback(
    (status?: ResumeStatus) => profileVisible.current || isResumeProcessing(status),
    [],
  );
  const resource = useResource<ResumeStatus>(endpoint, 3000, {
    shouldPoll,
    attempts: 3,
    timeoutMs: 12000,
  });
  const lock = useRef(false);
  const writeId = useRef<string>();
  const [selectedMode, setMode] = useState<"pdf" | "write">();
  const [localText, setText] = useState<string>();
  const [issue, setIssue] = useState<ResumeIssue>();
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [upload, setUpload] = useState<{
    filename: string;
    size: number;
    progress: number;
  }>();
  const submission = resource.data?.submission;
  const processing = isResumeProcessing(resource.data);
  const locked = processing || resource.data?.phase === "failed";
  const mode =
    (locked ? submission?.source : selectedMode) ??
    submission?.source ??
    selectedMode ??
    "pdf";
  const text =
    (locked ? submission?.text : localText) ??
    localText ??
    submission?.text ??
    "";

  async function mutate(
    title: string,
    operation: () => Promise<ResumeStatus>,
    start = false,
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setSending(start);
    setIssue(undefined);
    try {
      resource.replace(await operation());
    } catch (exception) {
      setIssue({ title, message: errorMessage(exception) });
    } finally {
      lock.current = false;
      setBusy(false);
      setSending(false);
      setUpload(undefined);
    }
  }

  function choose(file: File) {
    if (lock.current || locked) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setIssue({
        title: "Choose a PDF",
        message: "Choose a PDF file, or switch to Write to enter your resume.",
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setIssue({
        title: "This PDF is too large",
        message: "This PDF exceeds 10 MB. Choose a smaller file and try again.",
      });
      return;
    }
    void mutate("PDF upload failed", () => {
      setUpload({ filename: file.name, size: file.size, progress: 0 });
      return uploadPdf(file, (progress) =>
        setUpload({ filename: file.name, size: file.size, progress }),
      );
    });
  }

  function send() {
    if (locked) return;
    const id =
      mode === "write"
        ? (writeId.current ??= crypto.randomUUID())
        : resource.data?.draft?.id;
    if (!id || (mode === "write" && !text.trim())) return;
    void mutate(
      "Couldn’t send your resume",
      () =>
        post(endpoint + "send/", {
          id,
          source: mode,
          text: mode === "write" ? text : undefined,
        }),
      true,
    );
  }

  return {
    resource,
    mode,
    text,
    issue,
    busy,
    sending,
    upload,
    choose,
    send,
    selectMode(next: "pdf" | "write") {
      if (locked) return;
      setMode(next);
      setIssue(undefined);
    },
    editText(value: string) {
      setText(value);
      setIssue(undefined);
    },
    remove() {
      if (locked) return;
      const id = resource.data?.draft?.id;
      if (id)
        void mutate("Couldn’t delete the PDF", () =>
          api(endpoint + "draft/?id=" + id, { method: "DELETE" }),
        );
    },
    retry() {
      const id = resource.data?.retry_id;
      if (id)
        void mutate(
          "Couldn’t retry analysis",
          () => post(endpoint + "send/", { id, retry: true }),
          true,
        );
      else {
        setIssue(undefined);
        void resource.reload();
      }
    },
    cancel() {
      if (!submission) return;
      void mutate("Couldn’t cancel analysis", async () => {
        const result = await post<ResumeStatus>(endpoint + "cancel/", {
          id: submission.id,
        });
        writeId.current = undefined;
        setMode(submission.source);
        setText(submission.text ?? localText);
        return result;
      });
    },
  };
}

export type ResumeOnboarding = ReturnType<typeof useResumeOnboarding>;
