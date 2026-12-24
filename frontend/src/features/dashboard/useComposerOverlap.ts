import { useLayoutEffect, useState } from "react";
import { MOBILE_MEDIA_QUERY } from "@/config/responsive";

export function useComposerOverlap() {
  const [guidance, setGuidance] = useState<HTMLParagraphElement | null>(null);
  const [composer, setComposer] = useState<HTMLDivElement | null>(null);
  const [guidanceCovered, setGuidanceCovered] = useState(false);
  useLayoutEffect(() => {
    if (!guidance || !composer) return;
    const mobile = window.matchMedia(MOBILE_MEDIA_QUERY);
    const measure = () => {
      setGuidanceCovered(
        !mobile.matches &&
          composer.getBoundingClientRect().top + 1 <
            guidance.getBoundingClientRect().bottom,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(guidance);
    observer.observe(composer);
    if (guidance.parentElement) observer.observe(guidance.parentElement);
    mobile.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      mobile.removeEventListener("change", measure);
    };
  }, [guidance, composer]);
  return {
    setGuidance,
    setComposer,
    guidanceCovered: Boolean(guidance && composer && guidanceCovered),
  };
}
