import { motion, useIsPresent } from "framer-motion";
import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { CardIcon } from "../CardParts";
import { CloseButton } from "../iconButtons";
import { motionSettle } from "./motionPresets";
import { useMotionVariants } from "./useMotionVariants";
import type { ToastItem } from "./useToast";

type MotionToastProps = {
  item: ToastItem;
  reducedMotion: boolean;
  onDismiss: (id: number) => void;
};

export const MotionToast = forwardRef<HTMLLIElement, MotionToastProps>(
  function MotionToast({ item, reducedMotion, onDismiss }, ref) {
    const isPresent = useIsPresent();
    const variants = useMotionVariants("notification");
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const { id, message, tone } = item;
    const text = useRef<HTMLParagraphElement>(null);

    useLayoutEffect(() => {
      const paragraph = text.current;
      const surface = paragraph?.parentElement;
      if (!paragraph || !surface) return;
      const update = () => {
        const lineHeight = Number.parseFloat(
          getComputedStyle(paragraph).lineHeight,
        );
        surface.toggleAttribute(
          "data-multiline",
          paragraph.offsetHeight > lineHeight + 1,
        );
      };
      const observer = new ResizeObserver(update);
      observer.observe(paragraph);
      update();
      return () => observer.disconnect();
    }, [message]);

    useEffect(() => {
      if (
        tone === "error" ||
        tone === "warning" ||
        hovered ||
        focused ||
        !isPresent
      )
        return;
      const timeout = window.setTimeout(() => onDismiss(id), 5500);
      return () => window.clearTimeout(timeout);
    }, [focused, hovered, id, isPresent, onDismiss, tone]);

    return (
      <motion.li
        ref={ref}
        layout={reducedMotion ? false : "position"}
        transition={{ layout: motionSettle }}
        className="ui-toast"
        aria-hidden={!isPresent || undefined}
        initial="exit"
        animate="enter"
        exit="exit"
        variants={variants}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
      >
        <div
          className="glass-transparent container container_compact_xl ui-toast__surface"
          data-tone={tone}
        >
          <CardIcon>
            <svg
              className="ui-toast__icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path
                d={
                  tone === "success"
                    ? "m8 12 2.5 2.5L16 9"
                    : tone === "info"
                      ? "M12 8h.01M12 12v4"
                      : "M12 8v4m0 4h.01"
                }
              />
            </svg>
          </CardIcon>
          <p ref={text} dir="auto">
            {message}
          </p>
          <CloseButton
            size="var(--button-height-compact)"
            inset
            className="ui-toast__close"
            disabled={!isPresent}
            aria-label="Dismiss notification"
            onClick={() => onDismiss(id)}
          />
        </div>
      </motion.li>
    );
  },
);
