import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CardGrid } from "@/components/ui/CardGrid";
import {
  motionEasing,
  motionItemStaggerMs,
} from "@/components/ui/motion/motionPresets";
import { useDashboardSearch } from "./DashboardSearchContext";
import { DashboardMessageCard } from "./DashboardMessageCard";
import { DashboardActionCard } from "./DashboardActionCard";
import { BalanceCard } from "./BalanceCard";
import { TipsCard } from "./TipsCard";
import { ResumeMessage, ResumeOnboardingCards } from "./ResumeOnboardingCards";
import {
  claimResumeNotice,
  type ResumeOnboarding,
} from "./useResumeOnboarding";
import "./dashboard.css";

export default function DashboardPage({
  resume,
  active,
  onReview,
}: {
  resume: ResumeOnboarding;
  active: boolean;
  onReview: () => void;
}) {
  const search = useDashboardSearch();
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = page.current;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!element || preference.matches) return;
    const cards = element.querySelectorAll(".dashboard-grid > .ui-grid-card");
    const animations = Array.from(cards, (card, index) =>
      card.animate(
        [
          { opacity: 0, transform: "translateY(12px) scale(0.97)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 280,
          delay: Math.min(index, 5) * motionItemStaggerMs,
          easing: motionEasing,
          fill: "backwards",
        },
      ),
    );
    const cancel = () => animations.forEach((animation) => animation.cancel());
    element.addEventListener("focusin", cancel);
    preference.addEventListener("change", cancel);
    return () => {
      cancel();
      element.removeEventListener("focusin", cancel);
      preference.removeEventListener("change", cancel);
    };
  }, []);
  const [mode, setMode] = useState("find");
  const [count, setCount] = useState(1);
  const [visible, setVisible] = useState(!document.hidden);
  const [notice, setNotice] = useState<
    "waiting" | "claimed" | "showing" | "seen"
  >("waiting");
  const noticeRequested = useRef(false);
  const noticePending = resume.resource.data?.notice_pending;
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    if (!active || !visible) return;
    if (!noticePending || noticeRequested.current) return;
    noticeRequested.current = true;
    void claimResumeNotice()
      .then((claimed) => {
        if (claimed) setNotice("claimed");
      })
      .catch(() => {
        noticeRequested.current = false;
      });
  }, [active, visible, noticePending]);
  useEffect(() => {
    if (active && visible && notice === "claimed") setNotice("showing");
    if ((!active || !visible) && notice === "showing") setNotice("seen");
  }, [active, visible, notice]);
  const onboarding = !resume.resource.data?.resume_confirmation;
  const canPreview =
    !onboarding &&
    !search.active &&
    !search.busy &&
    (search.scenario === "idle" || Boolean(search.run.presentation_reset));
  const previewCents =
    canPreview && mode === "find" && count > 1 ? count * 200 : 0;
  return (
    <div className="page-content" ref={page}>
      <CardGrid
        className="dashboard-grid"
        minColumnWidth={200}
        mobileMinColumnWidth={132}
        rowHeight="column"
        columns={5}
        mobileColumns={2}
      >
        {onboarding ? (
          <ResumeOnboardingCards resume={resume} onReview={onReview} />
        ) : (
          <>
            {notice === "showing" ? (
              <ResumeMessage title="Everything is done." emoji="success">
                Let’s find your next opportunity with Prof.
              </ResumeMessage>
            ) : (
              <DashboardMessageCard search={search} />
            )}
            <DashboardActionCard
              search={search}
              mode={mode}
              setMode={setMode}
              count={count}
              setCount={setCount}
            />
          </>
        )}
        <BalanceCard previewCents={previewCents} />
        <TipsCard />
      </CardGrid>
    </div>
  );
}
