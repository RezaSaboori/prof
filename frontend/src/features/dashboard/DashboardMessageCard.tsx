import { MotionSwap } from "@/components/ui/motion/MotionSwap";
import { withCardFocus } from "./withCardFocus";
import { FluentEmoji, type FluentEmojiName } from "@/components/ui/FluentEmoji";
import { bootstrap } from "@/lib/bootstrap";
import { GridCard } from "@/components/ui/GridCard";
import { CardHeader, CardTitle, CardFooter } from "@/components/ui/CardParts";
import { GlassButton } from "@/components/ui/GlassButton";
import { GlassLink } from "@/components/ui/GlassLink";
import { StatusMessage } from "@/components/ui/StatusMessage";
import type { DashboardSearch } from "./useSearchRun";

export function DashboardMessageCard({ search }: { search: DashboardSearch }) {
  const { run, scenario, busy, retrying, retryAttempts } = search;
  const hasError = [
    "status-error",
    "failed",
    "request-error",
    "save-warning",
  ].includes(scenario);
  const warning =
    ["status-error", "save-warning"].includes(scenario) ||
    search.requestCode === "insufficient_funds";
  const title = warning
    ? "Please check"
    : hasError
      ? "Oh!"
      : scenario === "completed"
        ? "All set!"
        : scenario === "running"
          ? "On it!"
          : scenario === "checking"
            ? "Checking…"
            : `Hello ${bootstrap.user?.displayName || "there"}`;
  const emoji: FluentEmojiName = warning
    ? "warning"
    : hasError
      ? "error"
      : scenario === "completed"
        ? "success"
        : ["running", "checking"].includes(scenario)
          ? "search"
          : "wave";
  const message =
    scenario === "status-error"
      ? (search.authGate
          ? search.error || "Please sign in again to continue."
          : "We cannot check progress right now. Please refresh.") ||
        "We couldn’t retrieve the latest status. Please refresh to check progress."
      : scenario === "failed"
        ? run.message || "The job request failed. Reset it to try again."
        : scenario === "request-error"
          ? search.requestError
          : scenario === "save-warning"
            ? run.status === "settling"
              ? "We’re verifying your results and settling your wallet. Please wait."
              : run.message ||
                "We’re checking your results. Please refresh for an update."
            : scenario === "completed"
              ? run.mode === "custom"
                ? "Your job documents are ready in Jobs."
                : run.result_ids?.length
                  ? `${run.result_count ?? run.result_ids.length} jobs and documents are ready in Jobs.`
                  : "No suitable jobs were found. You can prepare another search."
              : scenario === "running"
                ? "You can safely close this window. Prof will continue working in the background, and your results will appear in Jobs."
                : scenario === "checking"
                  ? "Checking for an existing request…"
                  : "Ready when you are. Find your next opportunity with Prof.";
  const terminal = [
    "failed",
    "request-error",
    "completed",
    "save-warning",
  ].includes(scenario);
  const needsRecovery =
    scenario === "status-error" ||
    run.status === "settling" ||
    Boolean(
      search.active && run.status === "unknown" && run.presentation_reset,
    );
  const support =
    (hasError && scenario !== "status-error") ||
    (scenario === "status-error" && retryAttempts > 0);
  const supportUrl = `mailto:support@proflab.us?subject=${encodeURIComponent("Prof job request support" + (run.id ? ` (${run.id})` : ""))}`;
  return (
    <GridCard
      size={2}
      mobileSize={2}
      className="dashboard-message"
      material={
        warning
          ? "amber-glass"
          : hasError
            ? "red-glass"
            : scenario === "completed"
              ? "blue-glass"
              : "glass"
      }
      heading={
        <CardHeader
          start={
            <CardTitle as="h1">
              <MotionSwap value={title}>{title}</MotionSwap>
            </CardTitle>
          }
          end={
            <span
              className="ui-card-emoji glass glass--light"
              aria-hidden="true"
            >
              <span className="ui-card-emoji__glyph">
                <FluentEmoji name={emoji} />
              </span>
            </span>
          }
        />
      }
      footer={
        terminal || needsRecovery ? (
          <CardFooter>
            {needsRecovery && !search.authGate && (
              <GlassButton
                color="black"
                isDisabled={busy || retrying}
                onPress={() => void search.retryStatus()}
              >
                {retrying ? "Checking…" : "Refresh"}
              </GlassButton>
            )}
            {scenario === "status-error" && search.authGate && (
              <GlassLink
                color="black"
                href={
                  search.authGate === "pin"
                    ? bootstrap.urls.pin
                    : bootstrap.urls.login
                }
              >
                {search.authGate === "pin" ? "Verify access" : "Sign in"}
              </GlassLink>
            )}
            {terminal && run.result_ids?.length ? (
              <GlassLink color="black" href="/dashboard/jobs/">
                View jobs
              </GlassLink>
            ) : null}
            {terminal &&
              (scenario !== "completed" || !run.result_ids?.length) &&
              run.status !== "settling" && (
                <GlassButton
                  color={run.result_ids?.length ? "neutral" : "black"}
                  isDisabled={busy || retrying}
                  onPress={() => void withCardFocus(() => search.reset())}
                >
                  OK
                </GlassButton>
              )}
            {search.requestCode === "insufficient_funds" && (
              <GlassButton
                color="neutral"
                onPress={() =>
                  window.dispatchEvent(new Event("prof:add-funds"))
                }
              >
                Add funds
              </GlassButton>
            )}
            {support && (
              <GlassLink color="neutral" href={supportUrl}>
                Contact support
              </GlassLink>
            )}
          </CardFooter>
        ) : undefined
      }
    >
      <StatusMessage error={hasError}>
        <MotionSwap value={message}>{message}</MotionSwap>
      </StatusMessage>
    </GridCard>
  );
}
