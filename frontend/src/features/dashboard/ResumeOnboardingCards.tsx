import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Tab } from "@heroui/react";
import { GridCard } from "@/components/ui/GridCard";
import { CardFooter, CardHeader, CardTitle } from "@/components/ui/CardParts";
import { CardsTabRail } from "@/components/ui/CardsTabRail";
import { FluentEmoji, type FluentEmojiName } from "@/components/ui/FluentEmoji";
import { GlassButton } from "@/components/ui/GlassButton";
import { Dialog } from "@/components/ui/Dialog";
import { GlassIconButton } from "@/components/ui/iconButtons/GlassIconButton";
import { ExpandableInput } from "@/components/ui/inputs/ExpandableInput";
import { MotionSwap } from "@/components/ui/motion/MotionSwap";
import { bootstrap } from "@/lib/bootstrap";
import { MOBILE_MEDIA_QUERY } from "@/config/responsive";
import pdfIcon from "@/assets/resume-pdf.svg";
import {
  isResumeProcessing,
  maxResumeLength,
  type ResumeIssue,
  type ResumeOnboarding,
} from "./useResumeOnboarding";

const workflowErrors: Record<string, ResumeIssue> = {
  save_failed: {
    title: "Couldn’t save your resume",
    message:
      "Your resume is still here. Select Retry to save it and start analysis.",
  },
  send_failed: {
    title: "Couldn’t send your resume",
    message: "Select Retry to send your resume for analysis.",
  },
  analysis_failed: {
    title: "Resume analysis failed",
    message:
      "We couldn’t finish analyzing your resume after three attempts. Select Retry to try again.",
  },
  delivery_unknown: {
    title: "Couldn’t confirm the submission",
    message:
      "Your resume is saved. Select Retry to check the status again, or Cancel to return to your draft.",
  },
};

export function ResumeMessage({
  title,
  emoji,
  error = false,
  children,
  footer,
}: {
  title: string;
  emoji: FluentEmojiName;
  error?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <GridCard
      size={2}
      mobileSize={2}
      className="dashboard-message"
      material={error ? "red-glass" : "glass"}
      footer={footer}
      heading={
        <CardHeader
          start={
            <CardTitle as="h1">
              <MotionSwap value={title}>{title}</MotionSwap>
            </CardTitle>
          }
          end={
            <span
              className="ui-card-emoji glass glass--light"
              aria-hidden="true"
            >
              <span className="ui-card-emoji__glyph">
                <FluentEmoji name={emoji} />
              </span>
            </span>
          }
        />
      }
    >
      <div role={error ? "alert" : "status"}>{children}</div>
    </GridCard>
  );
}

export function ResumeOnboardingCards({
  resume,
  onReview,
}: {
  resume: ResumeOnboarding;
  onReview: () => void;
}) {
  const { data, error: statusError, reload } = resume.resource;
  const review = data?.resume_analysis;
  const processing = isResumeProcessing(data);
  const analyzing = processing || resume.sending;
  const failed = data?.phase === "failed";
  const canCancel = Boolean(data?.submission?.id);
  const statusIssue =
    statusError && (!data || processing)
      ? {
          title: processing
            ? "Couldn’t check analysis progress"
            : "Couldn’t load your resume status",
          message: processing
            ? "Your resume is still submitted. Retry to check progress or cancel analysis."
            : "Try Check status to load your resume and continue.",
        }
      : undefined;
  const issue =
    review || resume.sending
      ? undefined
      : resume.issue ||
        (data?.error ? workflowErrors[data.error] : undefined) ||
        statusIssue;
  const recovery = Boolean(issue && (failed || processing));
  const firstName = bootstrap.user?.displayName.trim().split(/\s+/)[0];
  let title = firstName ? "Hello " + firstName : "Hello";
  let emoji: FluentEmojiName = resume.mode === "write" ? "resume" : "wave";
  let message: ReactNode = (
    <>
      Your resume is the starting point. Once you send it, Prof extracts your
      skills, experience, and preferences. You can <strong>upload</strong> or{" "}
      <strong>write</strong> your resume here.
    </>
  );

  if (issue) {
    ({ title, message } = issue);
    emoji = "error";
  } else if (review) {
    title = "Your resume is ready to review";
    emoji = "success";
    message =
      "Go to Info’s to review and confirm the details from your resume. Then you can start finding jobs.";
  } else if (analyzing) {
    title = "We’re working on your resume";
    emoji = "search";
    message =
      "We’re extracting your skills, experience, and preferences. You can close this page and check back later.";
  } else if (!data) {
    title = "Checking your resume…";
    message = "Checking your resume status…";
  } else if (resume.upload) {
    title = "Uploading your resume";
    emoji = "resume";
    message =
      "We’re preparing your PDF. You can send it for analysis when the upload finishes.";
  } else if (data.phase === "cancelled") {
    title = "Analysis cancelled";
    message =
      "Your draft is still here. You can edit it or send it again when you’re ready.";
  } else if (data.draft && resume.mode === "pdf") {
    title = "Your PDF is ready to send";
    emoji = "resume-ready";
    message =
      "Select Send to start analysis, or replace the PDF if you want to use a different version.";
  }

  return (
    <>
      <ResumeMessage
        title={title}
        emoji={emoji}
        error={Boolean(issue)}
        footer={
          recovery && (
            <CardFooter>
              <GlassButton
                color="black"
                isDisabled={resume.busy}
                onPress={resume.retry}
              >
                Retry
              </GlassButton>
              <GlassButton
                color="neutral"
                isDisabled={resume.busy || !canCancel}
                onPress={resume.cancel}
              >
                Cancel
              </GlassButton>
            </CardFooter>
          )
        }
      >
        <p>{message}</p>
      </ResumeMessage>
      {data && !review ? (
        <ResumeIntake
          resume={resume}
          locked={failed || analyzing}
          analyzing={analyzing}
          showCancel={analyzing && !recovery}
          canCancel={canCancel}
        />
      ) : (
        <GridCard
          size={2}
          mobileSize={2}
          className="dashboard-resume-action"
          heading={
            <CardTitle>
              {review ? "Review information" : "Resume analysis"}
            </CardTitle>
          }
          footer={
            (review || statusError) && (
              <CardFooter>
                {review ? (
                  <GlassButton color="primary" onPress={onReview}>
                    Go to Info’s
                  </GlassButton>
                ) : (
                  <GlassButton onPress={() => void reload()}>
                    Check status
                  </GlassButton>
                )}
              </CardFooter>
            )
          }
        >
          <p>
            {review
              ? "Check that your information is accurate and select Confirm information."
              : "Checking your resume status…"}
          </p>
        </GridCard>
      )}
    </>
  );
}

function ResumeIntake({
  resume,
  locked,
  analyzing,
  showCancel,
  canCancel,
}: {
  resume: ResumeOnboarding;
  locked: boolean;
  analyzing: boolean;
  showCancel: boolean;
  canCancel: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [railTarget, setRailTarget] = useState<HTMLDivElement | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const phase = resume.resource.data?.phase;
  useLayoutEffect(() => {
    if (phase === "failed" || resume.issue) setEditorOpen(false);
  }, [phase, resume.issue]);
  const [guidance, setGuidance] = useState<HTMLParagraphElement | null>(null);
  const [composer, setComposer] = useState<HTMLDivElement | null>(null);
  const [guidanceCovered, setGuidanceCovered] = useState(false);
  useLayoutEffect(() => {
    if (!guidance || !composer) return;
    const mobile = window.matchMedia(MOBILE_MEDIA_QUERY);
    const measure = () => {
      setGuidanceCovered(
        !mobile.matches &&
          composer.getBoundingClientRect().top + 1 <
            guidance.getBoundingClientRect().bottom,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(guidance);
    observer.observe(composer);
    if (guidance.parentElement) observer.observe(guidance.parentElement);
    mobile.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      mobile.removeEventListener("change", measure);
    };
  }, [guidance, composer]);
  const draft = resume.resource.data?.draft;
  const file = resume.upload || draft;
  const choose = () => fileInput.current?.click();
  const unavailable = locked || resume.busy;
  const cancel = showCancel && (
    <GlassButton
      color="danger"
      isDisabled={resume.busy || !canCancel}
      onPress={resume.cancel}
    >
      Cancel
    </GlassButton>
  );
  return (
    <GridCard
      size={2}
      mobileSize={2}
      className={`dashboard-resume-action${resume.mode === "write" ? " dashboard-resume-action--writing" : ""}`}
      label="Resume intake"
      heading={<CardHeader start={<div ref={setRailTarget} />} />}
      footer={
        resume.mode === "pdf" && (
          <CardFooter>
            <GlassButton
              color={analyzing ? "pending" : "primary"}
              isDisabled={unavailable}
              isLoading={analyzing}
              aria-label={analyzing ? "Analyzing" : undefined}
              aria-busy={analyzing || undefined}
              onPress={draft ? resume.send : choose}
            >
              {analyzing
                ? "Analyzing"
                : resume.upload
                  ? "Uploading…"
                  : draft
                    ? "Send"
                    : "Upload PDF"}
            </GlassButton>
            {cancel}
          </CardFooter>
        )
      }
    >
      <input
        ref={fileInput}
        type="file"
        accept=".pdf,application/pdf"
        aria-label="Resume PDF"
        disabled={unavailable}
        hidden
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          if (selected) resume.choose(selected);
          event.currentTarget.value = "";
        }}
      />
      <CardsTabRail
        aria-label="Resume input method"
        disabledKeys={unavailable ? ["pdf", "write"] : []}
        railTarget={railTarget || undefined}
        selectedKey={resume.mode}
        onSelectionChange={(key) =>
          resume.selectMode(key === "write" ? "write" : "pdf")
        }
      >
        <Tab key="pdf" title="Upload">
          <div
            className="dashboard-resume-drop"
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = unavailable ? "none" : "copy";
            }}
            onDrop={(event) => {
              event.preventDefault();
              const dropped = event.dataTransfer.files[0];
              if (dropped && !unavailable) resume.choose(dropped);
            }}
          >
            {file ? (
              <div className="dashboard-resume-file glass">
                <span
                  className="dashboard-resume-file__icon"
                  aria-hidden="true"
                  style={{ maskImage: `url("${pdfIcon}")` }}
                />
                <div className="dashboard-resume-file__details">
                  <span
                    className="dashboard-resume-file__name"
                    title={file.filename}
                  >
                    {file.filename}
                  </span>
                  <div className="dashboard-resume-file__actions">
                    <GlassIconButton
                      action="edit"
                      size="var(--button-height-compact)"
                      inset
                      aria-label="Replace PDF"
                      title="Replace PDF"
                      disabled={unavailable}
                      onClick={choose}
                    />
                    <GlassIconButton
                      action="delete"
                      size="var(--button-height-compact)"
                      inset
                      aria-label="Delete PDF"
                      title="Delete PDF"
                      disabled={unavailable}
                      onClick={resume.remove}
                    />
                  </div>
                  <FileProgress
                    total={file.size}
                    fraction={resume.upload?.progress}
                  />
                </div>
              </div>
            ) : (
              <>
                <p>Upload your resume as a PDF.</p>
                <p>Choose a file or drag it here. Maximum size 10 MB.</p>
              </>
            )}
          </div>
        </Tab>
        <Tab key="write" title="Write">
          <div className="dashboard-resume-write">
            <p
              ref={setGuidance}
              className="dashboard-resume-write__guidance"
              aria-hidden={guidanceCovered || undefined}
            >
              Tell us about your work experience, education, and skills.
            </p>
            <div className="dashboard-resume-write__dock">
              <div ref={setComposer} className="dashboard-resume-write__composer">
                <ExpandableInput
                  aria-label="Write your resume"
                  inputName="resume"
                  submitLabel={analyzing ? "Analyzing" : "Send"}
                  busyColor="pending"
                  onExpand={() => setEditorOpen(true)}
                  placeholder="Write or paste your resume…"
                  maxLength={maxResumeLength}
                  value={resume.text}
                  onChange={(event) => resume.editText(event.target.value)}
                  readOnly={unavailable}
                  busy={analyzing}
                  onSubmitValue={resume.send}
                />
                {cancel}
              </div>
            </div>
          </div>
        </Tab>
      </CardsTabRail>
      <Dialog
        title="Write your resume"
        size="4xl"
        className="dashboard-resume-editor"
        isOpen={editorOpen}
        onOpenChange={setEditorOpen}
        footer={
          <GlassButton
            color={analyzing ? "pending" : "primary"}
            isDisabled={!resume.text.trim() || unavailable}
            isLoading={analyzing}
            aria-label={analyzing ? "Analyzing" : undefined}
            aria-busy={analyzing || undefined}
            onPress={() => {
              setEditorOpen(false);
              resume.send();
            }}
          >
            {analyzing ? "Analyzing" : "Send"}
          </GlassButton>
        }
      >
        <textarea
          className="dashboard-resume-editor__field custom-scrollbar"
          aria-label="Resume document"
          placeholder="Write or paste your resume…"
          maxLength={maxResumeLength}
          readOnly={unavailable}
          value={resume.text}
          onChange={(event) => resume.editText(event.target.value)}
          autoFocus
        />
      </Dialog>
    </GridCard>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function FileProgress({
  total,
  fraction,
}: {
  total?: number | null;
  fraction?: number;
}) {
  const done = fraction === undefined;
  const reading = fraction === 1;
  const text = done ? "Uploaded" : reading ? "Reading PDF…" : "Uploading…";
  const progress = done ? 100 : Math.round(fraction * 60);
  return (
    <div className="dashboard-resume-file__progress" data-complete={done}>
      <div className="dashboard-resume-file__meta">
        {total != null && (
          <span>
            {formatBytes(total * (fraction ?? 1))} of {formatBytes(total)}
          </span>
        )}
        <span className="dashboard-resume-file__state">
          <span className="dashboard-resume-file__dot" aria-hidden="true" />
          <span role="status">{text}</span>
        </span>
      </div>
      <div
        className="dashboard-resume-file__track"
        role="progressbar"
        aria-label="Resume upload progress"
        aria-valuenow={progress}
        aria-valuetext={reading || done ? text : undefined}
      >
        <div
          className="dashboard-resume-file__fill"
          style={{ inlineSize: `${progress}%` }}
        />
      </div>
    </div>
  );
}
