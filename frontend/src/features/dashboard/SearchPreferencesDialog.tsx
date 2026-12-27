import { useId } from "react";
import { CardGrid } from "@/components/ui/CardGrid";
import { CardTitle } from "@/components/ui/CardParts";
import { Dialog } from "@/components/ui/Dialog";
import { GlassButton } from "@/components/ui/GlassButton";
import { GridCard } from "@/components/ui/GridCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatefulGlassButton } from "@/components/ui/StatefulGlassButton";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { TagInput } from "@/components/ui/TagInput";
import type { useSearchPreferences } from "../profile/useSearchPreferences";

const cards = [
  {
    key: "work_style",
    title: "Work Style",
    description:
      "Choose how you prefer to work, such as remotely, on-site, hybrid, or freelance.",
    placeholder: "e.g. Remote",
    addLabel: "Add work style",
  },
  {
    key: "blocked_industries",
    title: "Blocked Industries",
    description:
      "Exclude industries you want to avoid, such as gambling or tobacco.",
    placeholder: "e.g. Gambling",
    addLabel: "Add blocked industry",
  },
  {
    key: "blocked_companies",
    title: "Blocked Companies",
    description: "Skip specific companies when searching for jobs.",
    placeholder: "e.g. Acme",
    addLabel: "Add blocked company",
  },
  {
    key: "blocked_titles",
    title: "Blocked Titles",
    description: "Exclude job titles that should never appear in your matches.",
    placeholder: "e.g. Sales Manager",
    addLabel: "Add blocked title",
  },
  {
    key: "blocked_details",
    title: "Blocked Details",
    description:
      "Skip jobs with requirements you want to avoid, such as relocation or night shifts.",
    placeholder: "e.g. Relocation",
    addLabel: "Add blocked detail",
  },
] as const;

export function SearchPreferencesDialog({
  isOpen,
  onClose,
  preferences,
}: {
  isOpen: boolean;
  onClose: () => void;
  preferences: ReturnType<typeof useSearchPreferences>;
}) {
  const id = useId();
  const {
    value,
    pending,
    loaded,
    error,
    busy,
    dirty,
    save,
    setTags,
    retry,
    undo,
  } = preferences;

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      className="dashboard-preferences-dialog"
      title="Search Preferences"
      description="Choose what to include or exclude from your next job search."
      size="5xl"
      variant="container_standard_5xl"
      footer={
        <>
          <StatefulGlassButton
            state={busy ? "pending" : dirty ? "ready" : "saved"}
            label={busy ? "Saving…" : "Save Changes"}
            color={busy ? "pending" : "primary"}
            busy={busy}
            disabled={!loaded || pending || !dirty}
            onPress={save}
          />
          {dirty && (
            <GlassButton isDisabled={busy} onPress={undo}>
              Undo changes
            </GlassButton>
          )}
        </>
      }
    >
      <div className="ui-stack">
        {error && <StatusMessage error>{error}</StatusMessage>}
        {!pending && !loaded && (
          <GlassButton onPress={retry}>Retry preferences</GlassButton>
        )}
        <CardGrid
          className="dashboard-preference-grid"
          columns={3}
          mobileColumns={2}
          minColumnWidth={240}
          growRows
          aria-busy={pending || undefined}
        >
          {cards.map(({ key, title, description, placeholder, addLabel }) => {
            const inputId = `${id}-${key}`;
            const descriptionId = `${inputId}-description`;
            return (
              <GridCard
                key={key}
                size={1}
                mobileSize={1}
                heading={
                  <CardTitle as="h3">
                    <label htmlFor={inputId}>{title}</label>
                  </CardTitle>
                }
              >
                <p id={descriptionId}>{description}</p>
                {pending ? (
                  <Skeleton
                    label={`Loading ${title.toLowerCase()}`}
                    lines={1}
                  />
                ) : (
                  <TagInput
                    id={inputId}
                    aria-describedby={descriptionId}
                    placeholder={placeholder}
                    addLabel={addLabel}
                    disabled={busy || !loaded}
                    value={value[key]}
                    onChange={(tags) => setTags(key, tags)}
                  />
                )}
              </GridCard>
            );
          })}
        </CardGrid>
      </div>
    </Dialog>
  );
}
