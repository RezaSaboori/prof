import { useLayoutEffect, useRef, useState } from "react";
import { CardFooter, CardTitle } from "@/components/ui/CardParts";
import { GlassButton } from "@/components/ui/GlassButton";
import { GridCard } from "@/components/ui/GridCard";
import { MotionSwap } from "@/components/ui/motion/MotionSwap";

const tips = [
  "Update your personal details in Profile.",
  "Set your search preferences in Find Jobs settings.",
  "Paste a job link or description in Take a Job.",
  "Find your tailored resumes and cover letters in Jobs.",
];

export function TipsCard() {
  const [index, setIndex] = useState(0);
  const content = useRef<HTMLParagraphElement>(null);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const advance = (direction: -1 | 1) =>
    setIndex((current) => (current + direction + tips.length) % tips.length);

  useLayoutEffect(() => {
    content.current?.parentElement?.scrollTo({ top: 0 });
  }, [index]);

  return (
    <GridCard
      size={1}
      mobileSize={1}
      className="dashboard-tips"
      heading={<CardTitle>Tips</CardTitle>}
      footer={
        <CardFooter
          className="dashboard-tips__navigation"
          role="group"
          aria-label="Tip navigation"
        >
          <GlassButton
            type="button"
            isIconOnly
            color="neutral"
            aria-label="Previous tip"
            onPress={() => advance(-1)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m14 7-5 5 5 5" />
            </svg>
          </GlassButton>
          <span
            className="dashboard-tips__pagination glass"
            role="img"
            aria-label={`Tip ${index + 1} of ${tips.length}`}
          >
            {tips.map((tip, position) => (
              <span
                key={tip}
                className="dashboard-tips__dot"
                data-current={position === index ? "" : undefined}
              />
            ))}
          </span>
          <GlassButton
            type="button"
            isIconOnly
            color="neutral"
            aria-label="Next tip"
            onPress={() => advance(1)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="m10 7 5 5-5 5" />
            </svg>
          </GlassButton>
        </CardFooter>
      }
    >
      <p
        ref={content}
        className="dashboard-tips__content"
        role="status"
        onPointerDown={(event) => {
          if (event.pointerType !== "touch") return;
          swipe.current =
            event.isPrimary && matchMedia("(max-width: 960px)").matches
              ? { id: event.pointerId, x: event.clientX, y: event.clientY }
              : null;
        }}
        onPointerMove={(event) => {
          const start = swipe.current;
          if (start?.id !== event.pointerId) return;
          const dx = Math.abs(event.clientX - start.x);
          const dy = Math.abs(event.clientY - start.y);
          if (dy >= 10 && dy >= dx) swipe.current = null;
        }}
        onPointerUp={(event) => {
          const start = swipe.current;
          if (start?.id !== event.pointerId) return;
          swipe.current = null;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
            advance(dx < 0 ? 1 : -1);
          }
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
        onLostPointerCapture={() => {
          swipe.current = null;
        }}
      >
        <MotionSwap value={index}>{tips[index]}</MotionSwap>
      </p>
    </GridCard>
  );
}
