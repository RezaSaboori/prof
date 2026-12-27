import { useEffect, useRef, useState } from "react";
import { useReducedMotionPreference } from "./motion/useReducedMotionPreference";

const currency = (value: number) =>
  value.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Retarget from the painted value so rapid balance changes never jump back. */
export function AnimatedAmount({ value }: { value: number }) {
  const reduced = useReducedMotionPreference();
  const painted = useRef(value);
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (reduced) {
      painted.current = value;
      return;
    }
    const from = painted.current;
    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 320);
      painted.current = from + (value - from) * (1 - Math.pow(1 - progress, 3));
      setDisplay(painted.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return (
    <span
      aria-label={currency(value)}
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      <span aria-hidden="true">{currency(reduced ? value : display)}</span>
    </span>
  );
}
