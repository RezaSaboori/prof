import { useId, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Field } from "@/components/ui/Field";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { TagInput } from "@/components/ui/TagInput";
import { revealGroup } from "@/components/ui/motion/groupReveal";
import { ProfileChangeActions } from "./ProfileChangeActions";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";
import { useProfile, type ProfileSectionKey } from "./useProfile";
import { RecordCollection } from "./RecordCollection";
import { ProfileSection } from "./ProfileSection";
import type { ResumeOnboarding } from "../dashboard/useResumeOnboarding";
import "./profile.css";
const headings = [
  "Personal Information",
  "Education",
  "Certifications",
  "Experience",
  "Skills",
];

export default function ProfilePage({
  resume,
  active,
}: {
  resume: ResumeOnboarding;
  active: boolean;
}) {
  const profile = useProfile(resume),
    { value, update, busy, loaded } = profile;
  const blocker = useUnsavedChanges(profile.dirty);
  const loading = !loaded && !profile.loadFailed;
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);

  useLayoutEffect(() => {
    const viewport = form.current;
    if (!active || !viewport) return;
    const measure = () => {
      if (viewport.clientHeight)
        viewport.style.setProperty(
          "--profile-viewport-block",
          `${viewport.clientHeight}px`,
        );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [active]);

  useLayoutEffect(() => {
    const viewport = form.current;
    if (!active || loading || !viewport) return;
    const top = viewport.getBoundingClientRect().top;
    const slides = Array.from(
      viewport.querySelectorAll<HTMLElement>(".profile-slide"),
    );
    const slide = slides.reduce<HTMLElement | undefined>(
      (nearest, candidate) =>
        !nearest ||
        Math.abs(candidate.getBoundingClientRect().top - top) <
          Math.abs(nearest.getBoundingClientRect().top - top)
          ? candidate
          : nearest,
      undefined,
    );
    if (!slide) return;
    const items = slide.querySelectorAll<HTMLElement>(
      ".profile-slide__content > h1, .profile-section > .container__header, .profile-section .profile-fields > *, .profile-section .ui-tags__chip, .profile-section > .container__footer > button",
    );
    return revealGroup(viewport, items);
  }, [active, loading]);

  const updatePagination = () => {
    const viewport = form.current;
    if (!viewport) return;
    const top = viewport.getBoundingClientRect().top;
    const distances = Array.from(
      viewport.querySelectorAll(".profile-slide"),
      (slide) => Math.abs(slide.getBoundingClientRect().top - top),
    );
    setActiveSlide(distances.indexOf(Math.min(...distances)));
  };

  const goToSlide = (index: number) => {
    const viewport = form.current;
    const slide = viewport?.querySelectorAll(".profile-slide")[index];
    if (!viewport || !slide) return;
    const top =
      viewport.scrollTop +
      slide.getBoundingClientRect().top -
      viewport.getBoundingClientRect().top -
      (parseFloat(getComputedStyle(viewport).scrollPaddingBlockStart) || 0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches)
      viewport.scrollTop = top;
    else viewport.scrollTo({ top, behavior: "smooth" });
  };

  const stepSlide = (direction: -1 | 1) =>
    goToSlide((activeSlide + direction + headings.length) % headings.length);

  const actions = (section: ProfileSectionKey) => {
    const dirty = profile.sectionDirty(section);
    const redo = Boolean(profile.undone[section]);
    const saving = busy && profile.activeSave === section;

    return (
      <>
        <AnimatePresence initial={false}>
          {(dirty || redo) && (
            <ProfileChangeActions
              key="changes"
              redo={redo}
              saving={saving}
              onUndo={() => profile.toggleUndo(section)}
              onSave={(button) => {
                const card = button.closest(".profile-section");
                if (redo) {
                  profile.confirmUndo(section);
                  return;
                }
                const fields = card?.querySelectorAll<
                  HTMLInputElement | HTMLTextAreaElement
                >("input, textarea");
                if (
                  fields &&
                  Array.from(fields).some((field) => !field.reportValidity())
                )
                  return;
                if (document.activeElement === button) {
                  card
                    ?.querySelector<HTMLElement>(".profile-scroll-body")
                    ?.focus({ preventScroll: true });
                }
                void profile.save(section);
              }}
            />
          )}
        </AnimatePresence>
        {section === "personal" && profile.needsConfirmation && (
          <GlassButton
            color="black"
            isDisabled={!profile.analysisLoaded}
            onPress={() => {
              if (form.current?.reportValidity())
                void profile.save("personal", true);
            }}
          >
            Confirm information
          </GlassButton>
        )}
        {profile.activeSave === section &&
          (profile.error || profile.notice) && (
            <div className="profile-save-status">
              {profile.error && (
                <StatusMessage error>{profile.error}</StatusMessage>
              )}
              {profile.notice && (
                <StatusMessage>{profile.notice}</StatusMessage>
              )}
            </div>
          )}
      </>
    );
  };

  return (
    <div className="profile-page">
      <form
        id={formId}
        ref={form}
        className="profile-form"
        onScroll={updatePagination}
        onSubmit={(event) => event.preventDefault()}
      >
        {loading && (
          <>
            <span className="sr-only" role="status">
              Loading your profile
            </span>
            <fieldset disabled aria-hidden="true">
              <ProfileSection
                heading="Personal Information"
                pageTitle={<h1>Profile</h1>}
                loading
              >
                <Skeleton lines={5} />
              </ProfileSection>
              {["Education", "Certifications", "Experience", "Skills"].map(
                (heading) => (
                  <ProfileSection key={heading} heading={heading} loading>
                    <Skeleton lines={2} />
                  </ProfileSection>
                ),
              )}
            </fieldset>
          </>
        )}
        {!loading && (
          <fieldset disabled={busy || !loaded || profile.resumeProcessing}>
            <ProfileSection
              heading="Personal Information"
              pageTitle={<h1>Profile</h1>}
              changes={actions("personal")}
            >
              <div className="profile-fields">
                {(
                  [
                    ["name", "Name", "text"],
                    ["phone", "Phone", "tel"],
                    ["email", "Email", "email"],
                    ["linkedin", "LinkedIn", "url"],
                    ["location", "Location", "text"],
                  ] as const
                ).map(([key, label, type]) => (
                  <Field label={label} key={key}>
                    <SingleLineInput
                      type={type}
                      value={value[key] ?? ""}
                      readOnly={key === "email"}
                      onChange={(e) =>
                        update("personal", { [key]: e.target.value })
                      }
                    />
                  </Field>
                ))}
              </div>
            </ProfileSection>
            <RecordCollection
              heading="Education"
              changes={actions("education")}
              label="degree"
              records={value.education}
              onChange={(education) => update("education", { education })}
              create={() => ({
                degree: "",
                major: "",
                institution: "",
                start_year: null,
                end_year: null,
                graduated: null,
                gpa: "",
                honors: [],
                activities: [],
              })}
              fields={[
                { key: "degree", label: "Degree", type: "degree" },
                { key: "major", label: "Major" },
                { key: "institution", label: "Institution" },
                { key: "start_year", label: "Start year", type: "year" },
                { key: "end_year", label: "End year", type: "year" },
                {
                  key: "graduated",
                  label: "Graduation status",
                  type: "graduation",
                },
                { key: "gpa", label: "GPA" },
                {
                  key: "honors",
                  label: "Honors",
                  type: "tags",
                  addLabel: "Add honor",
                },
                {
                  key: "activities",
                  label: "Activities",
                  type: "tags",
                  addLabel: "Add activity",
                },
              ]}
            />
            <RecordCollection
              heading="Certifications"
              changes={actions("certifications")}
              label="certification"
              records={value.certifications}
              onChange={(certifications) =>
                update("certifications", { certifications })
              }
              create={() => ({
                certification_name: "",
                organization: "",
                date: null,
              })}
              fields={[
                { key: "certification_name", label: "Certification" },
                { key: "organization", label: "Organization" },
                { key: "date", label: "Date", type: "date" },
              ]}
            />
            <RecordCollection
              heading="Experience"
              changes={actions("experience")}
              label="experience"
              records={value.experience}
              onChange={(experience) => update("experience", { experience })}
              create={() => ({
                job_title: "",
                company: "",
                start_date: null,
                end_date: null,
                bullets: [],
              })}
              fields={[
                { key: "job_title", label: "Job title" },
                { key: "company", label: "Company" },
                { key: "start_date", label: "Start date", type: "date" },
                { key: "end_date", label: "End date", type: "date" },
                {
                  key: "bullets",
                  label: "Achievements",
                  type: "tags",
                  addLabel: "Add achievement",
                },
              ]}
            />
            <ProfileSection
              heading="Skills"
              changes={actions("skills")}
              className="profile-section--skills"
            >
              <TagInput
                aria-label="Skills"
                addLabel="Add skill"
                value={value.skills}
                onChange={(skills) => update("skills", { skills })}
              />
            </ProfileSection>
          </fieldset>
        )}
      </form>
      <nav className="profile-pagination" aria-label="Profile sections">
        <GlassButton
          type="button"
          isIconOnly
          color="neutral"
          aria-label="Previous profile section"
          aria-controls={formId}
          onPress={() => stepSlide(-1)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m7 14 5-5 5 5" />
          </svg>
        </GlassButton>
        <div className="profile-pagination__dots glass">
          {headings.map((heading, index) => (
            <button
              key={heading}
              type="button"
              aria-label={heading}
              aria-controls={formId}
              aria-current={index === activeSlide ? "true" : undefined}
              title={heading}
              onClick={() => goToSlide(index)}
            >
              <span />
            </button>
          ))}
        </div>
        <GlassButton
          type="button"
          isIconOnly
          color="neutral"
          aria-label="Next profile section"
          aria-controls={formId}
          onPress={() => stepSlide(1)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m7 10 5 5 5-5" />
          </svg>
        </GlassButton>
      </nav>
      {profile.loadFailed && (
        <div className="profile-load-error">
          <StatusMessage error>Your profile couldn’t be loaded.</StatusMessage>
        </div>
      )}
      <ConfirmDialog
        open={blocker.state === "blocked"}
        title="Unsaved changes"
        message="Your profile has unsaved changes. Leave without saving?"
        confirmLabel="Discard and leave"
        onCancel={() => blocker.state === "blocked" && blocker.reset()}
        onConfirm={() => blocker.state === "blocked" && blocker.proceed()}
      />
    </div>
  );
}
