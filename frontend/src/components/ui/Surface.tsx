import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ElementType,
} from "react";
import type { ContainerVariant } from "./containerVariant";
export type SurfaceMaterial =
  | "black_glass"
  | "transparent_black_glass"
  | "glass"
  | "glass-transparent"
  | "blue-glass"
  | "green-glass"
  | "indigo-glass"
  | "orange-glass"
  | "red-glass";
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
  return (
    <Tag
      {...props}
      ref={ref}
      className={`${shell} ${variant} ${material} ${className}`}
    />
  );
});
