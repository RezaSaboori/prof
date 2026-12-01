import { useRef, useState } from "react";
import { api, errorMessage, post } from "@/lib/api";
import { FileUpload } from "@/components/ui/FileUpload";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatusMessage } from "@/components/ui/StatusMessage";
export function ResumeUpload({
  status,
  refresh,
}: {
  status?: number;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [uploaded, setUploaded] = useState(""),
    [error, setError] = useState("");
  const lock = useRef(false);
  const upload = async (file: File) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setUploaded("");
    try {
      const data = new FormData();
      data.append("resume", file);
      await api("/dashboard/api/upload-resume/", {
        method: "POST",
        body: data,
      });
      setUploaded(file.name);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const send = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await post<{ success: boolean }>(
        "/dashboard/webhook/resume-uploaded/",
        {},
      );
      if (!result.success)
        throw new Error(
          "Resume processing could not be confirmed. Contact support before retrying.",
        );
      await post("/dashboard/api/resume-status/set/", {
        original_resume_status: 1,
      });
      setUploaded("");
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="profile-upload-grid">
      <GlassCard
        variant="container_standard_5xl"
        heading={<h2>Upload Your Master Resume</h2>}
      >
        <p>
          Your resume is the starting point for everything. Prof extracts your
          skills and experience, then gives you a chance to review and confirm.
        </p>
        <StatusMessage>
          {busy
            ? "Uploading or sending your resume…"
            : status === 1 || status === 2
              ? "Your resume is being analyzed. You can return here to review it."
              : status === 3
                ? "Your details are ready. Review and confirm below."
                : status === 4
                  ? "Your information is confirmed. You can update it below."
                  : "Upload your PDF to get started."}
        </StatusMessage>
      </GlassCard>
      <GlassCard variant="container_standard_5xl">
        <FileUpload
          disabled={
            busy || status === undefined || status === 1 || status === 2
          }
          onFile={(file) => void upload(file)}
        />
        {uploaded && (
          <>
            <p>{uploaded}</p>
            <GlassButton color="primary" isDisabled={busy} onPress={send}>
              Send for analysis
            </GlassButton>
          </>
        )}
        {error && <StatusMessage error>{error}</StatusMessage>}
      </GlassCard>
    </div>
  );
}
