import { GlassCard } from "@/components/ui/GlassCard";
import { Field } from "@/components/ui/Field";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { TagInput } from "@/components/ui/TagInput";
import { StatefulGlassButton } from "@/components/ui/StatefulGlassButton";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";
import { useProfile } from "./useProfile";
import { RecordCollection } from "./RecordCollection";
import type { ResumeOnboarding } from "../dashboard/useResumeOnboarding";
import "./profile.css";
export default function ProfilePage({ resume }: { resume: ResumeOnboarding }) {
  const profile = useProfile(resume),
    { value, setValue, busy, loaded } = profile;
  const blocker = useUnsavedChanges(profile.dirty);
  return (
    <div className="page-content ui-stack">
      <h1>Your information</h1>
      <form
        className="profile-form ui-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void profile.save();
        }}
      >
        {!loaded && !profile.loadFailed && <Skeleton label="Loading your profile" />}
        <fieldset disabled={busy || !loaded || profile.resumeProcessing}>
          <GlassCard
            variant="container_standard_5xl"
            heading={<h2>Personal Information</h2>}
          >
            <div className="profile-fields">
              {(
                [
                  ["name", "Full Name", "text"],
                  ["phone", "Phone", "tel"],
                  ["linkedin", "LinkedIn URL", "url"],
                  ["website", "Website", "url"],
                  ["location", "Location", "text"],
                ] as const
              ).map(([key, label, type]) => (
                <Field label={label} key={key}>
                  <SingleLineInput
                    type={type}
                    value={value[key]}
                    onChange={(e) =>
                      setValue({ ...value, [key]: e.target.value })
                    }
                  />
                </Field>
              ))}
            </div>
          </GlassCard>
          <GlassCard
            variant="container_standard_5xl"
            heading={<h2>Education</h2>}
          >
            <RecordCollection
              label="degree"
              records={value.education}
              onChange={(education) => setValue({ ...value, education })}
              create={() => ({
                degree: "",
                major: "",
                institution: "",
                start_year: null,
                end_year: null,
                gpa: "",
                honors: "",
                activities: [],
              })}
              fields={[
                { key: "degree", label: "Degree", type: "degree" },
                { key: "major", label: "Major" },
                { key: "institution", label: "Institution" },
                { key: "start_year", label: "Start year", type: "number" },
                { key: "end_year", label: "End year", type: "number" },
                { key: "gpa", label: "GPA" },
                { key: "honors", label: "Honors" },
                { key: "activities", label: "Activities", type: "tags" },
              ]}
            />
          </GlassCard>
          <GlassCard
            variant="container_standard_5xl"
            heading={<h2>Certifications</h2>}
          >
            <RecordCollection
              label="certification"
              records={value.certifications}
              onChange={(certifications) =>
                setValue({ ...value, certifications })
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
          </GlassCard>
          <GlassCard
            variant="container_standard_5xl"
            heading={<h2>Experience</h2>}
          >
            <RecordCollection
              label="experience"
              records={value.experience}
              onChange={(experience) => setValue({ ...value, experience })}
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
                { key: "bullets", label: "Achievements", type: "tags" },
              ]}
            />
          </GlassCard>
          <GlassCard variant="container_standard_5xl" heading={<h2>Skills</h2>}>
            <Field label="Skills">
              <TagInput
                value={value.skills}
                onChange={(skills) => setValue({ ...value, skills })}
              />
            </Field>
          </GlassCard>
          <div className="ui-button-row">
            <StatefulGlassButton
              type="submit"
              state={busy ? "pending" : profile.dirty ? "ready" : "saved"}
              label={
                busy
                  ? "Saving…"
                  : profile.needsConfirmation
                    ? "Confirm information"
                    : "Save Changes"
              }
              busy={busy}
              color={busy ? "pending" : "primary"}
              disabled={
                !loaded ||
                (profile.needsConfirmation && !profile.analysisLoaded) ||
                (!profile.dirty && !profile.needsConfirmation)
              }
            />
            <GlassButton
              isDisabled={busy || !profile.dirty}
              onPress={() => setValue(profile.saved)}
            >
              Undo Changes
            </GlassButton>
          </div>
        </fieldset>
      </form>
      {profile.error && <StatusMessage error>{profile.error}</StatusMessage>}
      {profile.notice && <StatusMessage>{profile.notice}</StatusMessage>}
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
