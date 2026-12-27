import { useId, useLayoutEffect, useRef, useState } from "react";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlassButton } from "@/components/ui/GlassButton";
import { Surface } from "@/components/ui/Surface";
import {
  revealChildren,
  revealGroup,
} from "@/components/ui/motion/groupReveal";
import { MarkdownPreview } from "./MarkdownPreview";
import { JobIcon } from "./JobIcon";
import {
  companySections,
  jobMarkdown,
  researchText,
  safeJobUrl,
} from "./jobContent";
import { useCompanyLogo } from "./useCompanyLogo";
import type { DocumentField, Job } from "./types";

export type JobAction = "unlock" | "decline";

interface JobCardProps {
  job: Job;
  pending?: JobAction;
  error?: string;
  onAction: (action: JobAction) => void;
  onDetails: (kind: "analysis" | "company") => void;
  onDocument: (field: DocumentField) => void;
}

export function JobCard({
  job,
  pending,
  error,
  onAction,
  onDetails,
  onDocument,
}: JobCardProps) {
  const link = safeJobUrl(job.link);
  const logo = useCompanyLogo(link);
  const [failedLogo, setFailedLogo] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const qualifications = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const disclosureId = useId();
  const consultant = researchText(job, "strategic_angle");
  const companyInfo = companySections(job).length > 0;
  const declined = job.paid === 2;
  const unlocked = job.paid === 1;
  const unavailable = !job.is_available;
  useLayoutEffect(() => {
    const section = qualifications.current?.parentElement;
    if (!expanded || !section) return;
    const supplemental = section.querySelector<HTMLElement>(".job-consultant");
    if (supplemental)
      return revealGroup(supplemental, revealChildren(supplemental));
  }, [expanded]);

  useLayoutEffect(() => {
    const frame = qualifications.current;
    const content = preview.current;
    if (!frame || !content) return;
    const measure = () => {
      frame.style.setProperty(
        "--job-qualifications-height",
        `${content.offsetHeight}px`,
      );
      const styles = getComputedStyle(frame);
      setOverflows(
        content.offsetHeight > 3 * parseFloat(styles.lineHeight) + 1,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const logoContent = (
    <>
      {job.company?.[0]?.toUpperCase()}
      {logo && failedLogo !== logo && (
        <img key={logo} src={logo} alt="" onError={() => setFailedLogo(logo)} />
      )}
    </>
  );
  const companyLabel = `View company information for ${job.company}`;

  return (
    <GlassCard
      variant="container_compact_6xl"
      material={unlocked ? "opal-glass" : "glass"}
      className={`prof-job${unlocked ? " prof-job--unlocked" : ""}${unavailable ? " prof-job--expired" : declined ? " prof-job--declined" : ""}`}
      heading={
        <div className="job-heading">
          {companyInfo ? (
            <button
              type="button"
              className="company-logo glass-transparent"
              aria-label={companyLabel}
              aria-haspopup="dialog"
              onClick={() => onDetails("company")}
            >
              {logoContent}
            </button>
          ) : link ? (
            <a
              className="company-logo glass-transparent"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open source for ${job.company}`}
            >
              {logoContent}
            </a>
          ) : (
            <span className="company-logo glass-transparent" aria-hidden="true">
              {logoContent}
            </span>
          )}
          <div className="job-heading__info">
            {companyInfo ? (
              <button
                type="button"
                className="job-company"
                aria-haspopup="dialog"
                onClick={() => onDetails("company")}
              >
                {job.company}
              </button>
            ) : link ? (
              <a
                className="job-company"
                href={link}
                target="_blank"
                rel="noopener noreferrer"
              >
                {job.company}
              </a>
            ) : (
              <span className="job-company">{job.company}</span>
            )}
            {job.date_posted_display && (
              <p className="job-date">{job.date_posted_display}</p>
            )}
          </div>
          <GlassButton
            className="job-analysis-button"
            color="neutralTransparent"
            variant="light"
            isIconOnly
            isDisabled={unavailable}
            aria-haspopup="dialog"
            aria-label={`View analysis for ${job.title}`}
            onPress={() => onDetails("analysis")}
          >
            <JobIcon name="info" />
          </GlassButton>
        </div>
      }
      footer={
        <>
          {unlocked ? (
            <>
              <GlassButton
                color="neutralTransparent"
                onPress={() => onDocument("cover_letter")}
              >
                Cover Letter
              </GlassButton>
              <GlassButton
                color="neutralTransparent"
                onPress={() => onDocument("resume")}
              >
                Resume
              </GlassButton>
            </>
          ) : (
            <GlassButton
              color={declined ? "neutralTransparent" : "opal"}
              isDisabled={unavailable}
              aria-disabled={Boolean(pending) || undefined}
              aria-busy={pending === "unlock"}
              startContent={<JobIcon name="unlock" />}
              onPress={pending ? undefined : () => onAction("unlock")}
            >
              {pending === "unlock" ? "Unlocking…" : "Unlock"}
            </GlassButton>
          )}
          {(unavailable || !unlocked) && (
            <GlassButton
              color="neutralTransparent"
              className="job-decline"
              isDisabled={unavailable || declined}
              aria-disabled={Boolean(pending) || undefined}
              aria-busy={pending === "decline"}
              onPress={pending ? undefined : () => onAction("decline")}
            >
              {unavailable
                ? "Not Available Anymore"
                : declined
                  ? "Declined"
                  : pending === "decline"
                    ? "Declining…"
                    : "Decline"}
            </GlassButton>
          )}
        </>
      }
    >
      <div className="job-title-row">
        <h2>{job.title}</h2>
        {link && (
          <a
            className="job-source glass-transparent"
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open job source"
          >
            <JobIcon name="source" />
          </a>
        )}
      </div>
      <div className="job-meta">
        {job.location && (
          <p>
            <JobIcon name="location" />
            {job.location}
          </p>
        )}
        <p>
          <JobIcon name="salary" />
          {job.salary || "Not specified"}
        </p>
        {job.applicants_display && (
          <p>
            <JobIcon name="people" />
            {job.applicants_display}
          </p>
        )}
      </div>
      <div className="job-qualifications">
        <h3>{job.qualifications_title || "Qualifications"}</h3>
        <div id={disclosureId}>
          <div
            className="job-qualifications__preview"
            data-expanded={expanded}
            ref={qualifications}
          >
            <div ref={preview}>
              <MarkdownPreview
                text={jobMarkdown(job.qualifications_text)}
                allowLinks={expanded || !overflows}
              />
            </div>
          </div>
          {consultant && expanded && (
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
        {(expanded || overflows || consultant) && (
          <GlassButton
            className="job-more"
            color="neutralTransparent"
            density="micro"
            inset
            aria-expanded={expanded}
            aria-controls={disclosureId}
            onPress={() => setExpanded(!expanded)}
          >
            {expanded ? "Less" : "More"}
          </GlassButton>
        )}
      </div>
      {error && (
        <p className="job-action-error" role="alert">
          {error}
        </p>
      )}
    </GlassCard>
  );
}
