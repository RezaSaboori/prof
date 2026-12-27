import { useEffect, useMemo, useRef, useState } from "react";
import { useDashboardSearch } from "../dashboard/DashboardSearchContext";
import { useResource } from "@/lib/useResource";
import { GlassButton } from "@/components/ui/GlassButton";
import { GlassCard } from "@/components/ui/GlassCard";
import { SelectInput } from "@/components/ui/inputs/SelectInput";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { DocumentDialog } from "./DocumentDialog";
import { JobCard } from "./JobCard";
import { JobDetailsDialog } from "./JobDetailsDialog";
import { JobIcon } from "./JobIcon";
import { JobMasonry } from "./JobMasonry";
import { useJobActions } from "./useJobActions";
import type { DocumentField, Job } from "./types";
import "./jobs.css";

const jobSortOptions = [
  { value: "score", label: "Score" },
  { value: "salary", label: "Average Salary" },
  { value: "date", label: "Date" },
];

export default function JobsPage({ active = true }: { active?: boolean }) {
  const search = useDashboardSearch();
  const acknowledgeResults = search.acknowledgeResults;
  const resource = useResource<{ jobs: Job[] }>(
    `/dashboard/api/jobs/?request=${search.run.id || ""}&results=${search.run.result_ids?.join(",") || ""}`,
  );
  const [sort, setSort] = useState("score");
  const [showHidden, setShowHidden] = useState(false);
  const [details, setDetails] = useState<{
    job: Job;
    kind: "analysis" | "company";
    open: boolean;
  }>();
  const [documentSelection, setDocument] = useState<{
    job: Job;
    field: DocumentField;
    open: boolean;
    session: number;
  }>();
  const hiddenToggle = useRef<HTMLButtonElement>(null);
  const focusJob = useRef<{ id: Job["id"]; target: "unlocked" | "declined" }>();
  const results = useRef<HTMLDivElement>(null);
  const actions = useJobActions(resource.reload, (id, paid) => {
    const card = results.current?.querySelector(
      `[data-job-id="${CSS.escape(String(id))}"]`,
    );
    if (card?.contains(document.activeElement)) {
      focusJob.current = { id, target: paid === 1 ? "unlocked" : "declined" };
    }
    resource.setData(
      (current) =>
        current && {
          jobs: current.jobs.map((job) =>
            job.id === id ? { ...job, paid } : job,
          ),
        },
    );
  });
  const jobs = useMemo(
    () =>
      [...(resource.data?.jobs || [])].sort((a, b) => {
        if (sort === "date")
          return (
            (Date.parse(b.date_posted_sort || "") || 0) -
            (Date.parse(a.date_posted_sort || "") || 0)
          );
        if (sort === "salary") return salary(b.salary) - salary(a.salary);
        return Number(b.score || 0) - Number(a.score || 0);
      }),
    [resource.data, sort],
  );

  useEffect(() => {
    if (active && resource.data && !resource.pending && !resource.error)
      void acknowledgeResults(resource.data.jobs.map(({ id }) => id)).catch(
        () => undefined,
      );
  }, [
    active,
    resource.data,
    resource.pending,
    resource.error,
    acknowledgeResults,
  ]);

  useEffect(() => {
    const selected = focusJob.current;
    if (!selected) return;
    focusJob.current = undefined;
    if (selected.target === "declined") hiddenToggle.current?.focus();
    else
      results.current
        ?.querySelector<HTMLButtonElement>(
          `[data-job-id="${CSS.escape(String(selected.id))}"] footer button`,
        )
        ?.focus();
  }, [jobs]);

  const renderCard = (job: Job) => (
    <div key={job.id} data-job-id={job.id}>
      <JobCard
        job={job}
        pending={actions.pending[job.id]}
        error={actions.errors[job.id]}
        onAction={(action) => void actions.act(job.id, action)}
        onDetails={(kind) => setDetails({ job, kind, open: true })}
        onDocument={(field) =>
          setDocument((current) => ({
            job,
            field,
            open: true,
            session: (current?.session ?? 0) + 1,
          }))
        }
      />
    </div>
  );
  const available = jobs.filter((job) => job.is_available && job.paid !== 2);
  const declined = jobs.filter((job) => job.is_available && job.paid === 2);
  const expired = jobs.filter((job) => !job.is_available);

  return (
    <div className="page-content ui-stack jobs-page">
      <div className="jobs-heading">
        <h1>Your Jobs</h1>
        <p>Your processed job applications</p>
      </div>
      {jobs.length > 0 && (
        <div className="jobs-toolbar">
          <SelectInput
            value={sort}
            onChange={setSort}
            options={jobSortOptions}
            selectedLabel={`Sort by: ${jobSortOptions.find(({ value }) => value === sort)?.label ?? jobSortOptions[0].label}`}
          />
        </div>
      )}
      {resource.error && (
        <>
          <StatusMessage error>{resource.error}</StatusMessage>
          <GlassButton onPress={() => void resource.reload()}>
            Retry
          </GlassButton>
        </>
      )}
      {!resource.pending && !resource.error && jobs.length === 0 && (
        <StatusMessage>
          No jobs to show yet. Start a search from your dashboard.
        </StatusMessage>
      )}
      <div className="jobs-results" ref={results}>
        {resource.pending && !resource.data && (
          <>
            <span className="sr-only" role="status">Loading jobs</span>
            <JobMasonry sort={sort}>
              {[0, 1].map((index) => (
                <div key={index} aria-hidden="true">
                  <GlassCard
                    variant="container_compact_6xl"
                    className="prof-job"
                    heading={<Skeleton lines={2} />}
                    footer={<Skeleton lines={1} />}
                  >
                    <Skeleton lines={4} />
                  </GlassCard>
                </div>
              ))}
            </JobMasonry>
          </>
        )}
        {available.length > 0 && (
          <JobMasonry sort={sort}>{available.map(renderCard)}</JobMasonry>
        )}
        {(declined.length > 0 || expired.length > 0) && (
          <GlassButton
            ref={hiddenToggle}
            className="jobs-hidden-toggle"
            color="neutral"
            aria-expanded={showHidden}
            onPress={() => setShowHidden(!showHidden)}
          >
            {showHidden ? "Hide" : "Show"} declined/expired jobs{" "}
            <JobIcon name="chevron" />
          </GlassButton>
        )}
        {showHidden && declined.length > 0 && (
          <JobMasonry sort={sort}>{declined.map(renderCard)}</JobMasonry>
        )}
        {showHidden && expired.length > 0 && (
          <JobMasonry sort={sort}>{expired.map(renderCard)}</JobMasonry>
        )}
      </div>
      <JobDetailsDialog
        selection={details}
        onClose={() =>
          setDetails((current) => current && { ...current, open: false })
        }
      />
      {documentSelection && (
        <DocumentDialog
          key={documentSelection.session}
          job={documentSelection.job}
          field={documentSelection.field}
          open={documentSelection.open}
          onClose={() =>
            setDocument((current) => current && { ...current, open: false })
          }
          onSaved={() => void resource.reload()}
        />
      )}
    </div>
  );
}

function salary(value?: string) {
  const amounts =
    (value || "")
      .replaceAll(",", "")
      .match(/\d+(?:\.\d+)?\s*k?/gi)
      ?.map((amount) => parseFloat(amount) * (/k$/i.test(amount) ? 1000 : 1)) ||
    [];
  return amounts.length
    ? amounts.reduce((total, amount) => total + amount, 0) / amounts.length
    : 0;
}
