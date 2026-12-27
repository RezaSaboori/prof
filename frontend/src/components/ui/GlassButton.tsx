import { Button, Spinner, type ButtonProps } from "@heroui/react";
import { forwardRef, useContext } from "react";
import { GlassButtonToneContext } from "./GlassButtonDefaults";
import {
  glassButtonSurfaces,
  type GlassButtonTone,
} from "./glassButtonSurfaces";
import "./GlassButton.css";

export type GlassButtonProps = Pick<
  ButtonProps,
  | "children"
  | "autoFocus"
  | "className"
  | "form"
  | "isDisabled"
  | "isIconOnly"
  | "isLoading"
  | "onClick"
  | "onPress"
  | "size"
  | "startContent"
  | "type"
  | "title"
  | "variant"
  | "aria-label"
  | "aria-disabled"
  | "aria-busy"
  | "aria-controls"
  | "aria-describedby"
  | "aria-expanded"
  | "aria-pressed"
  | "aria-haspopup"
> & {
  color?: ButtonProps["color"] | GlassButtonTone;
  density?: "standard" | "compact" | "micro" | "header";
  inset?: boolean;
  emphasis?: "primary";
  pendingRing?: boolean;
};

export const GlassButton = forwardRef<HTMLButtonElement, GlassButtonProps>(
  function GlassButton(
    {
      children,
      color,
      className = "",
      density,
      inset,
      isIconOnly,
      isLoading,
      size,
      startContent,
      emphasis,
      pendingRing,
      ...props
    },
    ref,
  ) {
    const resolvedDensity = density ?? (size === "sm" ? "compact" : "standard");
    const defaultTone = useContext(GlassButtonToneContext);
    const isInset =
      inset ||
      (!defaultTone &&
        resolvedDensity !== "standard" &&
        resolvedDensity !== "header");
    const surface =
      glassButtonSurfaces[(color ?? defaultTone) as GlassButtonTone] ?? "glass";
    const iconOnly = isIconOnly ? " ui-glass-button--icon" : "";
    const insetContent = isInset && (
      <span className={`ui-glass-button__inset ${surface}`}>
        {startContent}
        {isLoading && <Spinner color="current" size="sm" />}
        {(!isIconOnly || !isLoading) && children}
      </span>
    );
    return (
      <Button
        {...props}
        ref={ref}
        disableAnimation
        disableRipple
        isIconOnly={isIconOnly}
        size={size}
        radius="full"
        isLoading={isLoading}
        spinner={isInset ? (isIconOnly ? insetContent : null) : undefined}
        startContent={isInset ? undefined : startContent}
        data-control-size={resolvedDensity}
        data-control-emphasis={emphasis}
        data-pending-ring={pendingRing || undefined}
        aria-busy={pendingRing || props["aria-busy"] || undefined}
        className={`ui-glass-button${iconOnly} ${isInset ? "ui-glass-button--inset" : surface} ${className}`}
      >
        {isInset ? insetContent : children}
        {pendingRing && (
          <svg className="ui-glass-button__pending-ring" aria-hidden="true">
            <rect
              x="1"
              y="1"
              width="calc(100% - 2px)"
              height="calc(100% - 2px)"
              rx="999"
              pathLength="100"
            />
          </svg>
        )}
      </Button>
    );
  },
);
