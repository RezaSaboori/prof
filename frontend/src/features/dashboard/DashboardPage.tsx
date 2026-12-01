import { useEffect, useId, useRef, useState } from "react";
import { Tab } from "@heroui/react";
import { bootstrap } from "@/lib/bootstrap";
import { CardGrid } from "@/components/ui/CardGrid";
import { GridCard } from "@/components/ui/GridCard";
import { GlassTabs } from "@/components/ui/GlassTabs";
import { GlassButton } from "@/components/ui/GlassButton";
import { StatefulGlassButton } from "@/components/ui/StatefulGlassButton";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/icons";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { Preferences } from "../profile/Preferences";
import { useSearchRun } from "./useSearchRun";
import { BalanceCard } from "./BalanceCard";
import "./dashboard.css";
export default function DashboardPage() {
  const actionFormId = useId();
  const search = useSearchRun(),
    [mode, setMode] = useState("find"),
    [count, setCount] = useState(1),
    [link, setLink] = useState(""),
    [settings, setSettings] = useState(false),
    [alert, setAlert] = useState("");
  const seen = useRef<string>(),
    { run, active, ready, busy } = search;
  useEffect(() => {
    if (run.mode === "custom" && active && run.input_url) {
      setMode("take");
      setLink(run.input_url);
    }
    if (
      run.status === "failed" &&
      !run.acknowledged &&
      run.id !== seen.current
    ) {
      seen.current = run.id;
      setAlert(run.message || "The search failed. Please contact support.");
    }
  }, [run, active]);
  const unavailable = !ready || active || busy;
  return (
    <div className="page-content">
      <CardGrid
        className="dashboard-grid"
        minColumnWidth={200}
        rowHeight="column"
        columns={5}
        mobileColumns={2}
      >
        <GridCard
          size={2}
          mobileSize={2}
          className="dashboard-message"
          heading={
            <h1 className="dashboard-greeting">
              Hi {bootstrap.user?.displayName}
            </h1>
          }
          footer={
            run.id &&
            !run.acknowledged &&
            ["completed", "failed"].includes(run.status) ? (
              <GlassButton
                isDisabled={busy}
                onPress={() =>
                  void search.mutate("/dashboard/api/mentor/acknowledge/", {
                    id: run.id,
                  })
                }
              >
                OK
              </GlassButton>
            ) : undefined
          }
        >
          <StatusMessage>
            {active ||
            (!run.acknowledged && ["completed", "failed"].includes(run.status))
              ? run.message
              : "Ready when you are. Find your next opportunity with Prof."}
          </StatusMessage>
          {search.error && (
            <>
              <StatusMessage error>{search.error}</StatusMessage>
              <GlassButton onPress={() => void search.refresh()}>
                Check status
              </GlassButton>
            </>
          )}
        </GridCard>
        <GridCard
          size={2}
          mobileSize={2}
          className="dashboard-action"
          footer={
            <>
              {mode === "find" ? (
                <>
                  <StatefulGlassButton
                    type="submit"
                    form={`${actionFormId}-${mode}`}
                    state={busy || active ? "pending" : "ready"}
                    label={
                      busy || active
                        ? run.status === "unknown"
                          ? "Checking…"
                          : "Running…"
                        : !ready
                          ? "Checking…"
                          : "Start"
                    }
                    color="primary"
                    busy={busy || active}
                    disabled={!ready}
                  />
                </>
              ) : (
                <StatefulGlassButton
                  type="submit"
                  form={`${actionFormId}-${mode}`}
                  state={busy || active ? "pending" : "ready"}
                  label={busy || active ? "Processing…" : "Submit job link"}
                  busy={busy || active}
                  disabled={!ready || !link.trim()}
                  color="primary"
                />
              )}
              {active && (
                <GlassButton
                  color="danger"
                  isDisabled={busy}
                  onPress={() =>
                    void search.mutate("/dashboard/api/mentor/stop/", {
                      id: run.id,
                    })
                  }
                >
                  Stop on this site
                </GlassButton>
              )}
            </>
          }
          heading={
            <>
              <h2>Job actions</h2>
              <GlassButton
                isIconOnly
                aria-label="Search preferences"
                aria-haspopup="dialog"
                onPress={() => setSettings(true)}
              >
                <Icon name="settings" />
              </GlassButton>
            </>
          }
        >
          <GlassTabs
            aria-label="Job actions mode"
            selectedKey={mode}
            onSelectionChange={(key) => setMode(String(key))}
          >
            <Tab key="find" title="Find Jobs">
              <form
                id={`${actionFormId}-find`}
                className="ui-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!unavailable && Number.isInteger(count) && count > 0)
                    void search.mutate("/dashboard/api/mentor/start/", {
                      max_jobs: count,
                    });
                }}
              >
                <p>Choose how many jobs you want Prof to find.</p>
                <NumberStepper
                  value={count}
                  onChange={setCount}
                  disabled={unavailable}
                />
              </form>
            </Tab>
            <Tab key="take" title="Take a Job">
              <form
                id={`${actionFormId}-take`}
                className="ui-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!unavailable && link.trim())
                    void search.mutate("/dashboard/api/jobs/custom/start/", {
                      input: link.trim(),
                    });
                }}
              >
                <p>
                  Get a tailored resume and cover letter for a specific job.
                </p>
                <SingleLineInput
                  type="url"
                  maxLength={2048}
                  required
                  aria-label="LinkedIn job posting URL"
                  placeholder="https://www.linkedin.com/jobs/view/…"
                  value={link}
                  disabled={unavailable}
                  onChange={(e) => setLink(e.target.value)}
                />
              </form>
            </Tab>
          </GlassTabs>
        </GridCard>
        <BalanceCard />
      </CardGrid>
      <Dialog
        isOpen={settings}
        onClose={() => setSettings(false)}
        title="Search preferences"
        size="2xl"
      >
        <p>Saved preferences guide your next search.</p>
        <Preferences />
      </Dialog>
      <Dialog
        isOpen={Boolean(alert)}
        onClose={() => setAlert("")}
        title="Job search stopped"
        footer={<GlassButton onPress={() => setAlert("")}>OK</GlassButton>}
      >
        <p>{alert}</p>
      </Dialog>
    </div>
  );
}
