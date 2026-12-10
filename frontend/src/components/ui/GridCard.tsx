import {
  useId,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Surface, type SurfaceMaterial } from "./Surface";
import type { CardSize } from "./CardGrid";
import "./GlassButton.css";
import "./CardGrid.css";

interface GridCardProps {
  size: CardSize;
  mobileSize: CardSize;
  heading: ReactNode;
  decoration?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  material?: SurfaceMaterial;
  label?: string;
}

/** Desktop bodies scroll between anchored slots; mobile cards grow with content. */
export function GridCard({
  size,
  mobileSize,
  heading,
  decoration,
  children,
  footer,
  className = "",
  material,
  label,
}: GridCardProps) {
  const headingId = useId();
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = body.current;
    if (!viewport) return;
    const measure = () => {
      if (!viewport.clientHeight) return;
      viewport.toggleAttribute(
        "data-scroll-needed",
        viewport.scrollHeight > viewport.clientHeight + 1,
      );
    };
    const resize = new ResizeObserver(measure);
    const observe = () => {
      resize.disconnect();
      resize.observe(viewport);
      for (const child of viewport.children) resize.observe(child);
      measure();
    };
    const changes = new MutationObserver(observe);
    changes.observe(viewport, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    observe();
    return () => {
      resize.disconnect();
      changes.disconnect();
    };
  }, []);
  return (
    <Surface
      shell="card_container"
      variant="container_compact_4xl"
      material={material}
      className={`ui-grid-card ${className}`}
      aria-label={label}
      aria-labelledby={label ? undefined : headingId}
      style={
        {
          "--card-size": size,
          "--card-mobile-size": mobileSize,
        } as CSSProperties
      }
    >
      {decoration}
      <header className="container__header" id={headingId}>
        {heading}
      </header>
      <div
        ref={body}
        className="container__body custom-scrollbar container-scroll-pad"
        tabIndex={0}
        role="region"
        aria-label={label ? `${label} content` : undefined}
        aria-labelledby={label ? undefined : headingId}
      >
        {children}
      </div>
      {footer != null && typeof footer !== "boolean" && (
        <footer className="container__footer ui-button-row">{footer}</footer>
      )}
    </Surface>
  );
}
