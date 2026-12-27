import {
  useLayoutEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { motionItemStaggerMs } from "@/components/ui/motion/motionPresets";
import { useReducedMotionPreference } from "@/components/ui/motion/useReducedMotionPreference";

export const loadingJobSlots = 2;

export function JobPlaceholder() {
  return (
    <div className="jobs-placeholder" aria-hidden="true">
      <GlassCard
        variant="container_compact_6xl"
        className="prof-job"
        heading={<Skeleton lines={2} />}
        footer={<Skeleton lines={1} />}
      >
        <Skeleton lines={4} />
      </GlassCard>
    </div>
  );
}

export function JobResultPaint({
  handoffIndex,
  active,
  children,
}: {
  handoffIndex?: number;
  active: boolean;
  children: ReactNode;
}) {
  const reduced = useReducedMotionPreference();
  const [index, setIndex] = useState(handoffIndex);
  const transitioning = index !== undefined && !reduced && active;
  useLayoutEffect(() => {
    if (reduced || !active) setIndex(undefined);
  }, [active, reduced]);
  return (
    <div
      className="jobs-result-paint"
      data-loading-handoff={transitioning || undefined}
      style={
        transitioning
          ? ({
              "--job-handoff-delay": `${Math.min(index, 6) * motionItemStaggerMs}ms`,
            } as CSSProperties)
          : undefined
      }
    >
      <div
        className="jobs-result-content"
        onAnimationEnd={(event) => {
          if (
            event.target === event.currentTarget &&
            event.animationName === "job-result-in"
          )
            setIndex(undefined);
        }}
      >
        {children}
      </div>
      {transitioning && index < loadingJobSlots && <JobPlaceholder />}
    </div>
  );
}
