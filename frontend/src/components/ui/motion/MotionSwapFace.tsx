import { motion, useIsPresent, type Variants } from "framer-motion";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function MotionSwapFace({
  children,
  variants,
}: {
  children: ReactNode;
  variants: Variants;
}) {
  const isPresent = useIsPresent();
  const face = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = face.current;
    if (!element || !isPresent) return;
    const measure = () => {
      const { inlineSize, blockSize } = getComputedStyle(element);
      element.style.setProperty("--swap-inline-size", inlineSize);
      element.style.setProperty("--swap-block-size", blockSize);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isPresent]);

  return (
    <motion.span
      ref={face}
      className="ui-motion-swap__face"
      aria-hidden={!isPresent || undefined}
      initial="exit"
      animate="enter"
      exit="exit"
      variants={variants}
    >
      {children}
    </motion.span>
  );
}
