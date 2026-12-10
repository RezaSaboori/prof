import { useContext, type ReactNode, type Ref } from "react";
import { GlassButtonToneContext } from "./GlassButtonDefaults";
import { GlassButton, type GlassButtonProps } from "./GlassButton";
import {
  glassButtonSurfaces,
  type GlassButtonTone,
} from "./glassButtonSurfaces";
import { MotionSwap } from "./motion/MotionSwap";
import { useMeasuredSize } from "./motion/useMeasuredSize";
import "./StatefulGlassButton.css";

type StatefulGlassButtonProps = Pick<
  GlassButtonProps,
  | "className"
  | "density"
  | "emphasis"
  | "form"
  | "onPress"
  | "size"
  | "type"
  | "title"
  | "variant"
> & {
  color?: GlassButtonTone;
  label: string;
  buttonRef?: Ref<HTMLButtonElement>;
  accessibleLabel?: string;
  state: string;
  icon?: ReactNode;
  busy?: boolean;
  disabled?: boolean;
};

export function StatefulGlassButton({
  label,
  buttonRef,
  accessibleLabel = label,
  state,
  icon,
  busy,
  disabled,
  onPress,
  color,
  className = "",
  ...props
}: StatefulGlassButtonProps) {
  const { wrapperRef, contentRef } = useMeasuredSize<HTMLSpanElement>(
    "inline",
    state,
  );
  const unavailable = busy || disabled;
  const defaultTone = useContext(GlassButtonToneContext);
  color = color ?? defaultTone;
  const toneClass = color ? ` ui-state-button--${color}` : "";

  return (
    <GlassButton
      {...props}
      ref={buttonRef}
      aria-label={accessibleLabel}
      aria-busy={busy || undefined}
      aria-disabled={unavailable || undefined}
      className={`ui-state-button${toneClass} ${className}`}
      onClick={(event) => {
        if (unavailable) event.preventDefault();
      }}
      onPress={unavailable ? undefined : onPress}
    >
      <span className="ui-state-button__surfaces" aria-hidden="true">
        {Object.entries(glassButtonSurfaces).map(([tone, surface]) => (
          <span key={tone} className={surface} data-active={tone === color} />
        ))}
      </span>
      <span
        ref={wrapperRef}
        className="ui-measured-inline ui-state-button__size"
        aria-hidden="true"
      >
        <MotionSwap
          ref={contentRef}
          value={state}
          className="ui-state-button__content"
        >
          {icon}
          {label && <span>{label}</span>}
        </MotionSwap>
      </span>
    </GlassButton>
  );
}
