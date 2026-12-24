import type { ComponentPropsWithRef, ReactNode } from "react";
import type { ContainerVariant } from "./containerVariant";
import { Surface, type SurfaceMaterial } from "./Surface";
import "./GlassButton.css";

interface GlassCardProps {
  children?: ReactNode;
  heading?: ReactNode;
  footer?: ReactNode;
  variant?: ContainerVariant;
  className?: string;
  bodyProps?: ComponentPropsWithRef<"div">;
  material?: SurfaceMaterial;
}

export function GlassCard({
  children,
  heading,
  footer,
  variant = "container_standard_6xl",
  material,
  className = "",
  bodyProps,
}: GlassCardProps) {
  return (
    <Surface
      shell="card_container"
      variant={variant}
      material={material}
      className={className}
    >
      {heading != null && (
        <header className="container__header">{heading}</header>
      )}
      {children != null && (
        <div
          {...bodyProps}
          className={bodyProps?.className ? `container__body ${bodyProps.className}` : "container__body"}
        >
          {children}
        </div>
      )}
      {footer != null && (
        <footer className="container__footer ui-button-row">{footer}</footer>
      )}
    </Surface>
  );
}
