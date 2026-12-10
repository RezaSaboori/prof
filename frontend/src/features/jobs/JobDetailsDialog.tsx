import { Surface } from "@/components/ui/Surface";
import { companySections, jobMarkdown, researchText } from "./jobContent";
import { MarkdownPreview } from "./MarkdownPreview";
import { JobDialog } from "./JobDialog";
import type { Job } from "./types";

export function JobDetailsDialog({
  selection,
  onClose,
}: {
  selection?: { job: Job; kind: "analysis" | "company"; open: boolean };
  onClose: () => void;
}) {
  const analysis = selection?.kind === "analysis";
  const sections = selection ? companySections(selection.job) : [];
  const consultant = selection
    ? researchText(selection.job, "strategic_angle")
    : "";
  return (
    <JobDialog
      isOpen={Boolean(selection?.open)}
      onClose={onClose}
      title={analysis ? "Analysis" : "Company Info"}
    >
      {selection && (
        <div className="job-details">
          {analysis && (
            <MarkdownPreview
              text={
                jobMarkdown(selection.job.score_analysis) ||
                "No analysis is available."
              }
            />
          )}
          {sections.length > 0 && (
            <section className="job-details__company">
              {analysis && <h3>Company Info</h3>}
              {sections.map(({ title, text }) => (
                <section key={title}>
                  {analysis ? <h4>{title}</h4> : <h3>{title}</h3>}
                  <MarkdownPreview text={jobMarkdown(text)} />
                </section>
              ))}
            </section>
          )}
          {analysis && consultant && (
            <Surface
              variant="container_compact_3xl"
              material="frost-glass"
              className="job-consultant"
            >
              <h3>Prof Consultant</h3>
              <MarkdownPreview text={jobMarkdown(consultant)} />
            </Surface>
          )}
        </div>
      )}
    </JobDialog>
  );
}
