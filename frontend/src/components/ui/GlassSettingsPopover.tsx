import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  type PopoverProps,
} from "@heroui/react";
import { motion, useIsPresent, type Variants } from "framer-motion";
import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";

import { fadeMotion, motionSettle } from "./motion/motionPresets";
import { useReducedMotionPreference } from "./motion/useReducedMotionPreference";
import "./GlassSettingsPopover.css";

const anchoredPosition: Variants = { enter: {}, exit: {}, initial: {} };

const surfaceMotion: Variants = {
  initial: { opacity: 0, scaleX: 0.93, scaleY: 0.9, y: -6 },
  enter: {
    opacity: 1,
    scaleX: 1,
    scaleY: 1,
    y: 0,
    transition: {
      ...motionSettle,
      opacity: { duration: 0.105, ease: "easeOut" },
    },
  },
  // A dismissal during opening must not move the surface away from the trigger.
  exit: (_custom, current) => ({
    opacity: 0,
    scaleX: Math.min(Number(current.scaleX ?? 1), 0.97),
    scaleY: Math.min(Number(current.scaleY ?? 1), 0.95),
    y: Math.min(Number(current.y ?? 0), -4),
    transition: {
      delay: 0.02,
      duration: 0.125,
      ease: "easeOut",
      opacity: { delay: 0.035, duration: 0.08, ease: "easeOut" },
    },
  }),
};

const controlsMotion: Variants = {
  initial: { opacity: 0, scale: 0.99, filter: "blur(1.5px) brightness(1.08)" },
  enter: (_custom, current) => ({
    opacity: 1,
    scale: 1,
    filter: "blur(0px) brightness(1)",
    transition: {
      delay: Number(current.opacity ?? 0) > 0 ? 0 : 0.035,
      duration: 0.115,
      ease: "easeOut",
    },
    transitionEnd: { filter: "none" },
  }),
  exit: {
    opacity: 0,
    filter: "blur(1px) brightness(1)",
    transition: { duration: 0.075, ease: "easeOut" },
  },
};

interface GlassSettingsPopoverProps {
  label: string;
  dir: "ltr" | "rtl";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  children: ReactNode;
  placement?: PopoverProps["placement"];
  surfaceClassName?: string;
  shouldFlip?: boolean;
}

export function GlassSettingsPopover({
  label,
  dir,
  open,
  onOpenChange,
  trigger,
  children,
  placement = "bottom-end",
  surfaceClassName = "",
  shouldFlip = false,
}: GlassSettingsPopoverProps) {
  const triggerRef = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotionPreference();

  return (
    <Popover
      isNonModal
      classNames={{
        base: "glass-settings",
        content: `container container_compact_3xl glass-settings__surface ${surfaceClassName}`,
      }}
      dialogProps={{ "aria-label": label }}
      isOpen={open}
      motionProps={{
        variants: reducedMotion ? fadeMotion : anchoredPosition,
        initial: reducedMotion ? "exit" : "initial",
      }}
      offset={8}
      placement={placement}
      shouldBlockScroll={false}
      shouldCloseOnScroll={false}
      shouldFlip={shouldFlip}
      triggerRef={triggerRef}
      onOpenChange={onOpenChange}
    >
      <PopoverTrigger>{trigger}</PopoverTrigger>
      <PopoverContent>
        <SettingsSurface
          dir={dir}
          reducedMotion={reducedMotion}
          triggerRef={triggerRef}
        >
          {children}
        </SettingsSurface>
      </PopoverContent>
    </Popover>
  );
}

function SettingsSurface({
  dir,
  reducedMotion,
  triggerRef,
  children,
}: {
  dir: "ltr" | "rtl";
  reducedMotion: boolean;
  triggerRef: RefObject<HTMLElement>;
  children: ReactNode;
}) {
  const present = useIsPresent();
  const fieldsRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const dialog = fieldsRef.current?.closest<HTMLElement>("[role=dialog]");

    if (!dialog || present) return;
    if (dialog.contains(document.activeElement)) {
      triggerRef.current?.focus({ preventScroll: true });
    }

    dialog.inert = true;
    return () => {
      dialog.inert = false;
    };
  }, [present, triggerRef]);

  return (
    <>
      <motion.div
        animate="enter"
        aria-hidden="true"
        className="glass glass-settings__material"
        exit="exit"
        initial="initial"
        variants={reducedMotion ? undefined : surfaceMotion}
      />
      <div
        ref={fieldsRef}
        className="glass-settings__fields container-scroll-viewport custom-scrollbar"
        dir={dir}
      >
        <motion.div
          animate="enter"
          className="glass-settings__controls"
          exit="exit"
          initial="initial"
          variants={reducedMotion ? undefined : controlsMotion}
        >
          {children}
        </motion.div>
      </div>
    </>
  );
}
