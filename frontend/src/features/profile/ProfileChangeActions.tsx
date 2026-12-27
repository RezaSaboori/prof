import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  motion,
  useIsPresent,
  type Variants,
} from "framer-motion";
import { GlassButton } from "@/components/ui/GlassButton";
import { useReducedMotionPreference } from "@/components/ui/motion/useReducedMotionPreference";
import type { ProfileActionResult } from "./useProfile";

const pendingReadTime = 320;
const successReadTime = 1400;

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
  const [face, setFace] = useState({ value, revision: 0 });
  if (face.value !== value) {
    // A returning label still needs a fresh entrance if its old face is exiting.
    setFace({ value, revision: face.revision + 1 });
  }
  const hidden = reduced
    ? { opacity: 0 }
    : { opacity: 0, scale: 0.96, filter: "blur(3px) brightness(1.16)" };

  return (
    <span className="profile-change-face" aria-hidden="true">
      <AnimatePresence initial={false} mode="wait">
        <motion.span
          key={face.revision}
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
  confirmSection,
  redo,
  showHistory,
  saving,
  result,
  onResultEnd,
  onSave,
  onUndo,
}: {
  confirmSection?: string;
  redo: boolean;
  showHistory: boolean;
  saving: boolean;
  result?: ProfileActionResult;
  onResultEnd: (result: ProfileActionResult) => void;
  onSave: (button: Element) => void;
  onUndo: () => void;
}) {
  const present = useIsPresent();
  const reduced = useReducedMotionPreference();
  const variants = reduced ? actionFade : actionReveal;
  const [presentedResult, setPresentedResult] = useState<ProfileActionResult>();
  const success = Boolean(result && presentedResult === result);
  const pending = saving || Boolean(result && !success);

  useEffect(() => {
    if (!result) return;
    const remaining = Math.max(
      0,
      pendingReadTime - (performance.now() - result.startedAt),
    );
    const reveal = window.setTimeout(
      () => setPresentedResult(result),
      remaining,
    );
    const dismiss = window.setTimeout(
      () => onResultEnd(result),
      remaining + successReadTime,
    );
    return () => {
      window.clearTimeout(reveal);
      window.clearTimeout(dismiss);
    };
  }, [result, onResultEnd]);

  const canRedo =
    redo || Boolean(result?.hadHistory && result.kind === "confirm");
  const historyLabel = canRedo ? "Redo Changes" : "Undo Changes";
  const confirming = result
    ? result.kind === "confirm"
    : Boolean(redo || confirmSection);
  const saveLabel = success
    ? confirming
      ? "Confirmed"
      : "Changes have been saved"
    : pending
      ? confirming
        ? "Confirming…"
        : "Saving…"
      : confirming
        ? "Confirm"
        : "Save Changes";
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
      <AnimatePresence initial={false}>
        {(showHistory || (result?.hadHistory && !success)) && (
          <motion.div
            key="history"
            className="profile-change-action"
            custom={0}
            variants={variants}
            exit="exit"
          >
            <GlassButton
              type="button"
              color="neutral"
              isIconOnly
              aria-label={historyLabel}
              aria-disabled={pending || success || undefined}
              onPress={() => {
                if (!pending && !success) onUndo();
              }}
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
                  style={{ transform: canRedo ? "scaleX(-1)" : undefined }}
                >
                  <path d="M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-2" />
                </svg>
              </ActionFace>
            </GlassButton>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div
        className="profile-change-action profile-save-action"
        custom={showHistory || result?.hadHistory ? 1 : 0}
        variants={variants}
      >
        <GlassButton
          type="button"
          className="profile-save-button"
          color={success ? "success" : pending ? "pending" : "black"}
          aria-label={
            confirmSection && !pending && !success
              ? `Confirm ${confirmSection}`
              : saveLabel
          }
          aria-busy={pending || undefined}
          aria-disabled={pending || success || undefined}
          onClick={(event) => {
            if (!pending && !success) onSave(event.currentTarget);
          }}
        >
          <span className="profile-save-button__sizer" aria-hidden="true">
            Changes have been saved
          </span>
          <ActionFace value={saveLabel} delay={0.04} reduced={reduced}>
            {saveLabel}
          </ActionFace>
        </GlassButton>
      </motion.div>
      <span className="sr-only" role="status">
        {pending || success ? saveLabel : ""}
      </span>
    </motion.div>
  );
}
