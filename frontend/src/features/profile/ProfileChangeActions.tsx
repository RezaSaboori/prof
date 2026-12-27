import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  AnimatePresence,
  motion,
  useIsPresent,
  type Variants,
} from "framer-motion";
import { GlassButton } from "@/components/ui/GlassButton";
import { useReducedMotionPreference } from "@/components/ui/motion/useReducedMotionPreference";

const rest = [0.2, 0.8, 0.2, 1] as const;
const actionFade: Variants = {
  enter: { "--profile-action-reveal": 1, transition: { duration: 0.1 } },
  exit: { "--profile-action-reveal": 0, transition: { duration: 0.08 } },
};
const actionReveal: Variants = {
  enter: (index: number) => ({
    "--profile-action-reveal": 1,
    transition: { duration: 0.22, delay: index * 0.15, ease: rest },
  }),
  exit: (index: number) => ({
    "--profile-action-reveal": 0,
    transition: { duration: 0.12, delay: (1 - index) * 0.08, ease: "easeIn" },
  }),
};

function ActionFace({
  value,
  children,
  delay = 0,
  reduced,
}: {
  value: string;
  children: ReactNode;
  delay?: number;
  reduced: boolean;
}) {
  const hidden = reduced
    ? { opacity: 0 }
    : { opacity: 0, scale: 0.96, filter: "blur(3px) brightness(1.16)" };

  return (
    <span className="profile-change-face" aria-hidden="true">
      <AnimatePresence initial={false} mode="wait">
        <motion.span
          key={value}
          className="profile-change-face__content"
          initial={hidden}
          animate={{
            opacity: 1,
            scale: 1,
            filter: reduced ? "none" : "blur(0px) brightness(1)",
            transition: {
              duration: reduced ? 0.08 : 0.14,
              delay: reduced ? 0 : delay,
              ease: rest,
            },
            transitionEnd: { filter: "none" },
          }}
          exit={{ ...hidden, transition: { duration: 0.08, ease: "easeIn" } }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function ProfileChangeActions({
  redo,
  saving,
  onSave,
  onUndo,
}: {
  redo: boolean;
  saving: boolean;
  onSave: (button: Element) => void;
  onUndo: () => void;
}) {
  const present = useIsPresent();
  const reduced = useReducedMotionPreference();
  const variants = reduced ? actionFade : actionReveal;

  const historyLabel = redo ? "Redo Changes" : "Undo Changes";
  const saveLabel = saving ? "Saving…" : redo ? "Confirm" : "Save Changes";
  const group = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!present && group.current?.contains(document.activeElement)) {
      group.current
        .closest(".profile-section")
        ?.querySelector<HTMLElement>(".profile-scroll-body")
        ?.focus({ preventScroll: true });
    }
    if (group.current) group.current.inert = !present;
  }, [present]);
  return (
    <motion.div
      ref={group}
      className="profile-change-actions"
      initial="exit"
      animate="enter"
      exit="exit"
      data-reduced-motion={reduced || undefined}
    >
      <motion.div
        className="profile-change-action"
        custom={0}
        variants={variants}
      >
        <GlassButton
          type="button"
          color="neutral"
          isIconOnly
          aria-label={historyLabel}
          onPress={onUndo}
        >
          <ActionFace value={historyLabel} reduced={reduced}>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ transform: redo ? "scaleX(-1)" : undefined }}
            >
              <path d="M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-2" />
            </svg>
          </ActionFace>
        </GlassButton>
      </motion.div>
      <motion.div
        className="profile-change-action profile-save-action"
        custom={1}
        variants={variants}
      >
        <GlassButton
          type="button"
          className="profile-save-button"
          color="black"
          aria-label={saveLabel}
          aria-busy={saving || undefined}
          onClick={(event) => onSave(event.currentTarget)}
        >
          <span className="profile-save-button__sizer" aria-hidden="true">
            Save Changes
          </span>
          <ActionFace value={saveLabel} delay={0.04} reduced={reduced}>
            {saveLabel}
          </ActionFace>
        </GlassButton>
      </motion.div>
    </motion.div>
  );
}
