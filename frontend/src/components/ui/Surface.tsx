import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ElementType,
} from "react";
import type { ContainerVariant } from "./containerVariant";
import { GlassButtonToneContext } from "./GlassButtonDefaults";
export type SurfaceMaterial =
  | "black_glass"
  | "transparent_black_glass"
  | "glass"
  | "glass-transparent"
  | "blue-glass"
  | "green-glass"
  | "indigo-glass"
  | "orange-glass"
  | "amber-glass"
  | "red-glass"
  | "opal-glass"
  | "frost-glass";
type SurfaceProps = ComponentPropsWithoutRef<"section"> & {
  as?: ElementType;
  shell?: "container" | "card_container" | "modal_container" | "grid_container";
  variant?: ContainerVariant;
  material?: SurfaceMaterial;
};
export const Surface = forwardRef<HTMLElement, SurfaceProps>(function Surface(
  {
    as: Tag = "section",
    shell = "container",
    variant = "container_standard_6xl",
    material = "glass",
    className = "",
    ...props
  },
  ref,
) {
  const surface = (
    <Tag
      {...props}
      ref={ref}
      className={`${shell} ${variant} ${material} ${className}`}
    />
  );
  return shell === "card_container" ? (
    <GlassButtonToneContext.Provider
      value={material.endsWith("-glass") ? "neutral" : "primary"}
    >
      {surface}
    </GlassButtonToneContext.Provider>
  ) : (
    surface
  );
});
