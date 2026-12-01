import { useMemo, useRef, useState } from "react";
import { useResource } from "@/lib/useResource";
import { errorMessage, post } from "@/lib/api";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlassButton } from "@/components/ui/GlassButton";
import { SelectInput } from "@/components/ui/inputs/SelectInput";
import { Field } from "@/components/ui/Field";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DocumentDialog } from "./DocumentDialog";
import { MarkdownPreview } from "./MarkdownPreview";
import type { DocumentField, Job } from "./types";
import "./jobs.css";
export default function JobsPage() {
  const resource = useResource<{ jobs: Job[] }>("/dashboard/api/jobs/"),
    [sort, setSort] = useState("score"),
    [showHidden, setShowHidden] = useState(false),
    [details, setDetails] = useState<Job>(),
    [document, setDocument] = useState<{ job: Job; field: DocumentField }>(),
    [action, setAction] = useState<{ job: Job; type: "unlock" | "decline" }>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  const jobs = useMemo(
    () =>
      [...(resource.data?.jobs || [])]
        .filter((j) => showHidden || (j.paid !== 2 && j.is_available))
        .sort((a, b) =>
          sort === "date"
            ? (b.date_posted_sort || "").localeCompare(a.date_posted_sort || "")
            : sort === "salary"
              ? salary(b.salary) - salary(a.salary)
              : Number(b.score || 0) - Number(a.score || 0),
        ),
    [resource.data, sort, showHidden],
  );
  const act = async () => {
    if (!action || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await post(`/dashboard/api/jobs/${action.type}/`, { id: action.job.id });
      setAction(undefined);
      await resource.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="page-content ui-stack">
      <div className="jobs-heading">
        <h1>Your Jobs</h1>
        <Field label="Sort jobs">
          <SelectInput
            value={sort}
            onChange={setSort}
            options={[
              { value: "score", label: "Score" },
              { value: "salary", label: "Average Salary" },
              { value: "date", label: "Date" },
            ]}
          />
        </Field>
        <GlassButton
          aria-pressed={showHidden}
          onPress={() => setShowHidden(!showHidden)}
        >
          {showHidden ? "Hide" : "Show"} declined/expired jobs
        </GlassButton>
      </div>
      {resource.pending && <Skeleton label="Loading jobs" />}
      {resource.error && (
        <>
          <StatusMessage error>{resource.error}</StatusMessage>
          <GlassButton onPress={() => void resource.reload()}>
            Retry
          </GlassButton>
        </>
      )}
      {error && <StatusMessage error>{error}</StatusMessage>}
      {!resource.pending && !resource.error && jobs.length === 0 && (
        <StatusMessage>
          No jobs to show yet. Start a search from your dashboard.
        </StatusMessage>
      )}
      <div className="jobs-grid">
        {jobs.map((job) => (
          <GlassCard
            key={job.id}
            variant="container_compact_4xl"
            className={`prof-job${job.paid === 1 ? " opal-glass" : ""}`}
            heading={
              <div className="job-heading">
                <CompanyLogo job={job} />
                <div>
                  <h2>{job.company}</h2>
                  <small>{job.date_posted_display}</small>
                </div>
                <GlassButton
                  density="compact"
                  aria-label={`View analysis for ${job.title}`}
                  onPress={() => setDetails(job)}
                >
                  Info
                </GlassButton>
              </div>
            }
            footer={
              <>
                {job.paid === 1 ? (
                  <>
                    <GlassButton
                      onPress={() =>
                        setDocument({ job, field: "cover_letter" })
                      }
                    >
                      Cover Letter
                    </GlassButton>
                    <GlassButton
                      onPress={() => setDocument({ job, field: "resume" })}
                    >
                      Resume
                    </GlassButton>
                  </>
                ) : (
                  <>
                    <GlassButton
                      color="primary"
                      isDisabled={!job.is_available}
                      onPress={() => setAction({ job, type: "unlock" })}
                    >
                      Unlock
                    </GlassButton>
                    <GlassButton
                      isDisabled={!job.is_available || job.paid === 2}
                      onPress={() => setAction({ job, type: "decline" })}
                    >
                      {!job.is_available
                        ? "Not Available Anymore"
                        : job.paid === 2
                          ? "Declined"
                          : "Decline"}
                    </GlassButton>
                  </>
                )}
              </>
            }
          >
            <h3>{job.title}</h3>
            <p>{job.location}</p>
            <p>{job.salary || "Salary not specified"}</p>
            {job.applicants_display && <small>{job.applicants_display}</small>}
            <h4>{job.qualifications_title || "Qualifications"}</h4>
            <div className="job-description">
              <MarkdownPreview text={job.qualifications_text || ""} />
            </div>
            {job.link && (
              <a href={safeURL(job.link)} target="_blank" rel="noreferrer">
                Open job source ↗
              </a>
            )}
          </GlassCard>
        ))}
      </div>
      <Dialog
        isOpen={Boolean(details)}
        onClose={() => setDetails(undefined)}
        title="Job analysis"
        size="3xl"
      >
        {details && (
          <>
            <h3>{details.title}</h3>
            <MarkdownPreview
              text={details.score_analysis || "No analysis is available."}
            />
            {Object.entries(details.company_research_content || {}).map(
              ([key, value]) => (
                <section key={key}>
                  <h3>{key.replaceAll("_", " ")}</h3>
                  <MarkdownPreview
                    text={
                      typeof value === "string"
                        ? value
                        : JSON.stringify(value, null, 2)
                    }
                  />
                </section>
              ),
            )}
          </>
        )}
      </Dialog>
      <ConfirmDialog
        open={Boolean(action)}
        title={action?.type === "unlock" ? "Unlock job" : "Decline job"}
        message={
          action?.type === "unlock"
            ? "Unlock the application documents for this job?"
            : "Move this job to your declined jobs?"
        }
        busy={busy}
        onCancel={() => {
          if (!busy) setAction(undefined);
        }}
        onConfirm={() => void act()}
      />
      {document && (
        <DocumentDialog
          key={`${document.job.id}-${document.field}`}
          {...document}
          onClose={() => setDocument(undefined)}
          onSaved={() => void resource.reload()}
        />
      )}
    </div>
  );
}
function safeURL(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}
function salary(value?: string) {
  const numbers =
    (value || "")
      .replaceAll(",", "")
      .match(/\d+(?:\.\d+)?/g)
      ?.map(Number) || [];
  return numbers.length
    ? numbers.reduce((a, b) => a + b, 0) / numbers.length
    : 0;
}
function CompanyLogo({ job }: { job: Job }) {
  const { data } = useResource<{ url: string }>(
    `/dashboard/api/company-logo/?link=${encodeURIComponent(job.link || "")}`,
  );
  const [failed, setFailed] = useState(false);
  return (
    <span className="company-logo glass container_standard_xl">
      {data?.url && !failed ? (
        <img src={safeURL(data.url)} alt="" onError={() => setFailed(true)} />
      ) : (
        job.company?.[0]
      )}
    </span>
  );
}
