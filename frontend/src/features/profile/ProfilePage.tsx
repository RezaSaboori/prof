import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { AnimatePresence } from "framer-motion";
import { Field } from "@/components/ui/Field";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { TagInput } from "@/components/ui/TagInput";
import { revealGroup } from "@/components/ui/motion/groupReveal";
import { ProfileChangeActions } from "./ProfileChangeActions";
import { GlassButton } from "@/components/ui/GlassButton";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { Dialog } from "@/components/ui/Dialog";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";
import { useProfile, type ProfileSectionKey } from "./useProfile";
import { RecordCollection } from "./RecordCollection";
import { ProfileSection } from "./ProfileSection";
import type { ResumeOnboarding } from "../dashboard/useResumeOnboarding";
import "./profile.css";
const sectionHeadings = {
  personal: "Personal Information",
  education: "Education",
  certifications: "Certifications",
  experience: "Experience",
  skills: "Skills",
} satisfies Record<ProfileSectionKey, string>;
const headings = Object.values(sectionHeadings);
const sections = Object.keys(sectionHeadings) as ProfileSectionKey[];
const list = new Intl.ListFormat("en-US");
type LeaveReason = "tab" | "signOut" | "slide";
export type ProfileNavigationGuard = (
  reason: LeaveReason,
  proceed: () => void,
) => boolean;

function ProfileIntro() {
  return (
    <GlassCard
      variant="container_standard_5xl"
      className="profile-intro"
      heading={<h1>Profile</h1>}
    >
      <p>
        Review and confirm your information. You can make changes if needed.
      </p>
    </GlassCard>
  );
}

export default function ProfilePage({
  resume,
  active,
  navigationGuard,
}: {
  resume: ResumeOnboarding;
  active: boolean;
  navigationGuard: MutableRefObject<ProfileNavigationGuard | undefined>;
}) {
  const profile = useProfile(resume),
    { value, update, busy, loaded } = profile;
  const blocker = useUnsavedChanges(profile.dirty);
  const loading = !loaded && !profile.loadFailed;
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const slideGesture = useRef(0);
  const [activeSlide, setActiveSlide] = useState(0);
  const [leaving, setLeaving] = useState<{
    reason: LeaveReason;
    proceed: () => void;
  }>();
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [invalidSection, setInvalidSection] = useState<ProfileSectionKey>();
  const dirtySections = sections.filter(profile.sectionDirty);
  const blocked = blocker.state === "blocked";
  const guard: ProfileNavigationGuard = (reason, proceed) => {
    if (!active || !profile.dirty) return false;
    if (!leaving && !blocked) setLeaving({ reason, proceed });
    return true;
  };
  useLayoutEffect(() => {
    navigationGuard.current = guard;
    return () => {
      navigationGuard.current = undefined;
    };
  });

  useLayoutEffect(() => {
    const viewport = form.current;
    if (!active || !viewport) return;
    const trackScroll = () => {
      slideGesture.current = performance.now() + 1200;
    };
    const trackScrollKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof Element &&
        !event.target.closest(
          "input, textarea, select, button, [contenteditable]",
        ) &&
        [
          "PageDown",
          "PageUp",
          "Home",
          "End",
          "ArrowDown",
          "ArrowUp",
          " ",
        ].includes(event.key)
      )
        trackScroll();
    };
    window.addEventListener("wheel", trackScroll, {
      capture: true,
      passive: true,
    });
    viewport.addEventListener("touchmove", trackScroll, { passive: true });
    viewport.addEventListener("keydown", trackScrollKey);
    return () => {
      window.removeEventListener("wheel", trackScroll, true);
      viewport.removeEventListener("touchmove", trackScroll);
      viewport.removeEventListener("keydown", trackScrollKey);
      slideGesture.current = 0;
    };
  }, [active]);

  const cancelLeave = () => {
    if (savingDrafts) return;
    setInvalidSection(undefined);
    setLeaving(undefined);
    blocker.reset();
  };
  const finishLeave = () => {
    setInvalidSection(undefined);
    setLeaving(undefined);
    if (blocked) blocker.proceed();
    else leaving?.proceed();
  };
  const saveAndLeave = async () => {
    if (busy || savingDrafts) return;
    const cards = form.current?.querySelectorAll(".profile-section");
    const invalid = dirtySections.find((section) =>
      Array.from(
        cards?.[sections.indexOf(section)]?.querySelectorAll(
          "input, textarea",
        ) ?? [],
      ).some(
        (field) =>
          !(field as HTMLInputElement | HTMLTextAreaElement).checkValidity(),
      ),
    );
    setInvalidSection(invalid);
    if (invalid) return;
    setSavingDrafts(true);
    try {
      for (const section of dirtySections) {
        if (!(await profile.save(section))) return;
      }
      finishLeave();
    } finally {
      setSavingDrafts(false);
    }
  };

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
      ".profile-intro, .profile-section > .container__header, .profile-section .profile-fields > *, .profile-section .ui-tags__chip, .profile-section > .container__footer",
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
    const next = distances.indexOf(Math.min(...distances));
    if (next < 0 || next === activeSlide) return;
    if (
      performance.now() < slideGesture.current &&
      dirtySections.some((section) => section !== sections[next]) &&
      guard("slide", () => scrollToSlide(next))
    ) {
      slideGesture.current = 0;
      scrollToSlide(activeSlide, true);
      return;
    }
    setActiveSlide(next);
  };

  const scrollToSlide = (index: number, immediate = false) => {
    const viewport = form.current;
    const slide = viewport?.querySelectorAll(".profile-slide")[index];
    if (!viewport || !slide) return;
    const top =
      viewport.scrollTop +
      slide.getBoundingClientRect().top -
      viewport.getBoundingClientRect().top -
      (parseFloat(getComputedStyle(viewport).scrollPaddingBlockStart) || 0);
    if (immediate || matchMedia("(prefers-reduced-motion: reduce)").matches)
      viewport.scrollTop = top;
    else viewport.scrollTo({ top, behavior: "smooth" });
  };
  const goToSlide = (index: number) => {
    if (index !== activeSlide && !guard("slide", () => scrollToSlide(index)))
      scrollToSlide(index);
  };

  const stepSlide = (direction: -1 | 1) =>
    goToSlide((activeSlide + direction + headings.length) % headings.length);

  const actions = (section: ProfileSectionKey) => {
    const dirty = profile.sectionDirty(section);
    const redo = Boolean(profile.undone[section]);
    const confirm = !dirty && !redo && profile.canConfirm(section);
    const saving = busy && profile.activeSave === section;
    const result = profile.results[section];

    return (
      <>
        <AnimatePresence initial={false}>
          {(dirty || redo || confirm || result) && (
            <ProfileChangeActions
              key="changes"
              confirmSection={confirm ? sectionHeadings[section] : undefined}
              redo={redo}
              showHistory={dirty || redo}
              saving={saving}
              result={result}
              onResultEnd={profile.clearResult}
              onUndo={() => profile.toggleUndo(section)}
              onSave={(button) => {
                const card = button.closest(".profile-section");
                const fields = card?.querySelectorAll<
                  HTMLInputElement | HTMLTextAreaElement
                >("input, textarea");
                if (
                  dirty &&
                  fields &&
                  Array.from(fields).some((field) => !field.reportValidity())
                )
                  return;
                if (document.activeElement === button) {
                  card
                    ?.querySelector<HTMLElement>(".profile-scroll-body")
                    ?.focus({ preventScroll: true });
                }
                void profile.save(section, confirm || redo);
              }}
            />
          )}
        </AnimatePresence>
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
                intro={<ProfileIntro />}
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
              intro={<ProfileIntro />}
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
      <Dialog
        isOpen={blocked || Boolean(leaving)}
        onClose={cancelLeave}
        isDismissable={!savingDrafts}
        isKeyboardDismissDisabled={savingDrafts}
        closeButton={savingDrafts ? false : undefined}
        className="profile-leave-dialog"
        variant="container_standard_5xl"
        size="5xl"
        title="Save changes before leaving?"
        footer={
          <>
            <GlassButton isDisabled={savingDrafts} onPress={cancelLeave}>
              Keep editing
            </GlassButton>
            {(dirtySections.length > 0 || savingDrafts) && (
              <GlassButton
                isDisabled={busy || savingDrafts}
                onPress={() => {
                  profile.discard();
                  finishLeave();
                }}
              >
                Discard changes
              </GlassButton>
            )}
            <GlassButton
              color="primary"
              isDisabled={busy || savingDrafts}
              onPress={saveAndLeave}
            >
              {savingDrafts
                ? "Saving…"
                : dirtySections.length
                  ? "Save changes"
                  : "Continue"}
            </GlassButton>
          </>
        }
      >
        <p>
          {dirtySections.length
            ? `Save your changes to ${list.format(dirtySections.map((section) => sectionHeadings[section]))} before ${leaving?.reason === "slide" ? "moving to another profile section" : leaving?.reason === "tab" ? "switching tabs" : leaving?.reason === "signOut" ? "signing out" : "leaving Profile"}?`
            : "Your changes have been saved. You can continue or keep editing."}
        </p>
        {invalidSection && (
          <p role="alert">
            Choose Keep editing and correct the invalid fields in{" "}
            {sectionHeadings[invalidSection]} before saving.
          </p>
        )}
      </Dialog>
    </div>
  );
}
