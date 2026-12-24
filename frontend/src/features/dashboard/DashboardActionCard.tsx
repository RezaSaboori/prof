import { MotionSwap } from "@/components/ui/motion/MotionSwap";
import { withCardFocus } from "./withCardFocus";
import { useEffect, useId, useRef, useState } from "react";
import { Spinner, Tab } from "@heroui/react";
import { GridCard } from "@/components/ui/GridCard";
import { CardHeader, CardFooter } from "@/components/ui/CardParts";
import { CardsTabRail } from "@/components/ui/CardsTabRail";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatefulGlassButton } from "@/components/ui/StatefulGlassButton";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { ExpandableInput } from "@/components/ui/inputs/ExpandableInput";
import { useComposerOverlap } from "./useComposerOverlap";
import { SettingsIcon } from "@/components/ui/SettingsIcon";
import { useSearchPreferences } from "../profile/useSearchPreferences";
import { SearchPreferencesDialog } from "./SearchPreferencesDialog";
import type { DashboardSearch } from "./useSearchRun";

export function DashboardActionCard({
  search,
  mode,
  setMode,
  count,
  setCount,
}: {
  search: DashboardSearch;
  mode: string;
  setMode: (mode: string) => void;
  count: number;
  setCount: (count: number) => void;
}) {
  const preferencesCountId = useId();
  const [jobInput, setJobInput] = useState(""),
    [settings, setSettings] = useState(false),
    [railTarget, setRailTarget] = useState<HTMLDivElement | null>(null);
  const preferences = useSearchPreferences(settings);
  const savedTagCount = preferences.savedCount ?? 0;
  const { run, active, ready, busy, scenario, retrying, resetVersion } = search;
  const preparedInput = useRef(false);
  const hydratedRun = useRef<string>();
  // Fixed estimates acknowledge Start immediately; the backend verifies the
  // authoritative price, wallet and worker before reserving or dispatching work.
  const requiredCents = mode === "take" ? 100 : 200 * count;
  const normal =
    scenario === "idle" || Boolean(run.presentation_reset && !active);
  const warning = scenario === "status-error";
  const processing = active || busy;
  const unavailable = active || !normal || !ready || busy || retrying;
  const { setGuidance, setComposer, guidanceCovered } = useComposerOverlap();
  const submitJob = () => {
    const input = jobInput.trim();
    if (unavailable || !input) return;
    preparedInput.current = false;
    void withCardFocus(
      () => search.mutate("/dashboard/api/jobs/custom/start/", { input }, requiredCents),
      "footer",
    );
  };
  useEffect(() => {
    setCount(1);
    if (preparedInput.current) {
      setMode("take");
      return;
    }
    setMode("find");
    setJobInput("");
  }, [resetVersion, setMode, setCount]);
  const resettable = [
    "failed",
    "request-error",
    "completed",
    "save-warning",
  ].includes(scenario);
  const showReset = resettable && !active && !normal;
  const composing = mode === "take" && !showReset;
  const description = warning
    ? search.retryAttempts > 0
      ? "Progress is unconfirmed. Refresh the message card to check again."
      : "Refresh the message card to check progress."
    : processing
      ? run.mode === "custom"
        ? "We’re preparing your tailored resume and cover letter."
        : "We’re finding jobs for you."
      : resettable && !normal
        ? "Ready for a new request."
        : scenario === "checking"
          ? "Checking your request…"
          : "";
  useEffect(() => {
    if (
      run.mode === "custom" &&
      active &&
      run.input_url &&
      hydratedRun.current !== run.id
    ) {
      hydratedRun.current = run.id;
      if (preparedInput.current) return;
      setMode("take");
      setJobInput(run.input_url);
    }
  }, [run.id, run.mode, run.input_url, active, setMode]);
  return (
    <>
      <GridCard
        size={2}
        mobileSize={2}
        className={`dashboard-action${composing ? " dashboard-action--composing" : ""}`}
        label="Job actions"
        heading={
          <CardHeader
            start={<div ref={setRailTarget} />}
            end={
              <div className="dashboard-preferences-trigger">
                <GlassButton
                  isIconOnly
                  density="header"
                  aria-label="Search preferences"
                  aria-describedby={
                    savedTagCount > 0 ? preferencesCountId : undefined
                  }
                  aria-haspopup="dialog"
                  isDisabled={processing}
                  onPress={() => setSettings(true)}
                >
                  <SettingsIcon />
                </GlassButton>
                {savedTagCount > 0 && (
                  <>
                    <span
                      className="dashboard-preferences-count"
                      aria-hidden="true"
                    >
                      {savedTagCount > 99 ? "99+" : savedTagCount}
                    </span>
                    <span id={preferencesCountId} hidden>
                      {savedTagCount === 1
                        ? "1 saved tag"
                        : `${savedTagCount} saved tags`}
                    </span>
                  </>
                )}
              </div>
            }
          />
        }
        footer={
          showReset ? (
            <CardFooter>
              <GlassButton
                isDisabled={busy || retrying}
                onPress={() =>
                  void withCardFocus(() => search.reset(), "footer")
                }
              >
                {["failed", "request-error"].includes(scenario)
                  ? "Try again"
                  : "New search"}
              </GlassButton>
            </CardFooter>
          ) : mode === "find" ? (
            <CardFooter
              as="form"
              className="dashboard-action-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (unavailable || !Number.isInteger(count) || count <= 0) return;
                void withCardFocus(
                  () =>
                    search.mutate(
                      "/dashboard/api/mentor/start/",
                      { max_jobs: count },
                      requiredCents,
                    ),
                  "footer",
                );
              }}
            >
              <NumberStepper
                value={count}
                onChange={setCount}
                disabled={active || !normal || busy || retrying}
                layout="arrows"
              />
              <div className="dashboard-run-actions">
                <StatefulGlassButton
                  type="submit"
                  state={processing ? "processing" : "ready"}
                  label={processing ? "Processing…" : "Start"}
                  color={processing ? "pending" : "primary"}
                  icon={processing ? <Spinner color="current" size="sm" /> : undefined}
                  busy={processing}
                  disabled={unavailable}
                />
              </div>
            </CardFooter>
          ) : (
            <div className="dashboard-action-dock">
              <div ref={setComposer} className="dashboard-action-composer">
                <ExpandableInput
                  maxLength={20_000}
                  aria-label="Job link or description"
                  inputName="job input"
                  placeholder="Paste a job link or description…"
                  value={jobInput}
                  disabled={!normal && !processing}
                  busy={processing}
                  busyColor="pending"
                  submitDisabled={unavailable}
                  submitLabel={processing ? "Processing…" : "Submit job"}
                  onSubmitValue={submitJob}
                  onChange={(event) => {
                    if (processing) preparedInput.current = true;
                    setJobInput(event.target.value);
                  }}
                />
              </div>
            </div>
          )
        }
      >
        <CardsTabRail
          aria-label="Job actions mode"
          railTarget={railTarget || undefined}
          selectedKey={mode}
          onSelectionChange={(key) => setMode(String(key))}
        >
          <Tab key="find" title="Find Jobs">
            <p>
              <MotionSwap value={description || "find"}>
                {description ||
                  "Choose the number of jobs you want and hit Start."}
              </MotionSwap>
            </p>
          </Tab>
          <Tab key="take" title="Take a Job">
            <p
              ref={setGuidance}
              className="dashboard-action-guidance"
              aria-hidden={guidanceCovered || undefined}
            >
              <MotionSwap value={description || "take"}>
                {description ||
                  "Paste a job link or description to prepare your tailored resume and cover letter."}
              </MotionSwap>
            </p>
          </Tab>
        </CardsTabRail>
      </GridCard>
      <SearchPreferencesDialog
        isOpen={settings}
        onClose={() => setSettings(false)}
        preferences={preferences}
      />
    </>
  );
}
