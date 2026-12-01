import { useId, type CSSProperties, type ReactNode } from "react";
import { Surface, type SurfaceMaterial } from "./Surface";
import type { CardSize } from "./CardGrid";
import "./GlassButton.css";
import "./CardGrid.css";

interface GridCardProps {
  size: CardSize;
  mobileSize: CardSize;
  heading: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  material?: SurfaceMaterial;
}

/** Only the body scrolls, so heading and footer remain anchored to the row. */
export function GridCard({
  size,
  mobileSize,
  heading,
  children,
  footer,
  className = "",
  material,
}: GridCardProps) {
  const headingId = useId();
  return (
    <Surface
      shell="card_container"
      variant="container_compact_4xl"
      material={material}
      className={`ui-grid-card ${className}`}
      aria-labelledby={headingId}
      style={
        {
          "--card-size": size,
          "--card-mobile-size": mobileSize,
        } as CSSProperties
      }
    >
      <header className="container__header" id={headingId}>
        {heading}
      </header>
      <div
        className="container__body custom-scrollbar container-scroll-pad"
        tabIndex={0}
        role="region"
        aria-labelledby={headingId}
      >
        {children}
      </div>
      {footer != null && (
        <footer className="container__footer ui-button-row">{footer}</footer>
      )}
    </Surface>
  );
}
