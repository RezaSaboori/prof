import { Button, Spinner, type ButtonProps } from "@heroui/react";
import { forwardRef } from "react";
import {
  glassButtonSurfaces,
  type GlassButtonTone,
} from "./glassButtonSurfaces";
import "./GlassButton.css";

export type GlassButtonProps = Pick<
  ButtonProps,
  | "children"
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
  | "variant"
  | "aria-label"
  | "aria-disabled"
  | "aria-busy"
  | "aria-pressed"
  | "aria-haspopup"
> & {
  color?: ButtonProps["color"] | "pending" | "success";
  density?: "standard" | "compact" | "micro";
  inset?: boolean;
  emphasis?: "primary";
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
      ...props
    },
    ref,
  ) {
    const resolvedDensity = density ?? (size === "sm" ? "compact" : "standard");
    const isInset = inset || resolvedDensity !== "standard";
    const surface = glassButtonSurfaces[color as GlassButtonTone] ?? "glass";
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
        className={`ui-glass-button${iconOnly} ${isInset ? "ui-glass-button--inset" : surface} ${className}`}
      >
        {isInset ? insetContent : children}
      </Button>
    );
  },
);
