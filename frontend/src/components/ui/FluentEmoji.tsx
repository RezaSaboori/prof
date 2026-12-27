import { useReducedMotionPreference } from "./motion/useReducedMotionPreference";
import waveAnimation from "@/assets/fluent-emoji/wave-animated.png";
import waveStill from "@/assets/fluent-emoji/wave-still.png";
import errorAnimation from "@/assets/fluent-emoji/error-animated.png";
import errorStill from "@/assets/fluent-emoji/error-still.png";
import successAnimation from "@/assets/fluent-emoji/success-animated.png";
import successStill from "@/assets/fluent-emoji/success-still.png";
import searchAnimation from "@/assets/fluent-emoji/search-animated.png";
import searchStill from "@/assets/fluent-emoji/search-still.png";
import warningAnimation from "@/assets/fluent-emoji/warning-animated.png";
import warningStill from "@/assets/fluent-emoji/warning-still.png";
import resumeAnimation from "@/assets/fluent-emoji/resume-animated.png";
import resumeStill from "@/assets/fluent-emoji/resume-still.png";
import readyAnimation from "@/assets/fluent-emoji/resume-ready-animated.png";
import readyStill from "@/assets/fluent-emoji/resume-ready-still.png";

const assets = {
  resume: [resumeAnimation, resumeStill],
  "resume-ready": [readyAnimation, readyStill],
  warning: [warningAnimation, warningStill],
  wave: [waveAnimation, waveStill],
  error: [errorAnimation, errorStill],
  success: [successAnimation, successStill],
  search: [searchAnimation, searchStill],
};
export type FluentEmojiName = keyof typeof assets;

export function FluentEmoji({ name }: { name: FluentEmojiName }) {
  const reducedMotion = useReducedMotionPreference();
  return (
    <img
      className="ui-fluent-emoji"
      src={assets[name][reducedMotion ? 1 : 0]}
      alt=""
      aria-hidden="true"
      width={32}
      height={32}
      draggable={false}
    />
  );
}
