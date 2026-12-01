import { forwardRef, type ComponentPropsWithoutRef } from "react";
import {
  glassButtonSurfaces,
  type GlassButtonTone,
} from "./glassButtonSurfaces";
import "./GlassButton.css";

type GlassLinkProps = ComponentPropsWithoutRef<"a"> & {
  color?: GlassButtonTone;
  inverse?: boolean;
  transparent?: boolean;
};

/** Navigation counterpart to GlassButton, sharing its geometry and materials. */
export const GlassLink = forwardRef<HTMLAnchorElement, GlassLinkProps>(
  function GlassLink(
    { color, inverse = false, transparent = false, className = "", ...props },
    ref,
  ) {
    const surface = color
      ? glassButtonSurfaces[color]
      : transparent
        ? inverse
          ? "transparent_black_glass"
          : "glass-transparent"
        : inverse
          ? "black_glass"
          : "glass";
    return (
      <a
        {...props}
        ref={ref}
        className={`ui-glass-button ${surface} ${className}`}
      />
    );
  },
);
