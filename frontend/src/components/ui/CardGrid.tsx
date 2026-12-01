import {
  useLayoutEffect,
  useRef,
  type ComponentPropsWithoutRef,
  type CSSProperties,
} from "react";
import "./CardGrid.css";

export type CardSize = 1 | 2 | 3 | 4 | 5;

interface CardGridProps extends ComponentPropsWithoutRef<"div"> {
  rowHeight?: NonNullable<CSSProperties["height"]> | "column";
  minColumnWidth?: number;
  columns: CardSize;
  mobileColumns: CardSize;
}

/** Fit columns to the available space, keeping square grid cells by default. */
export function CardGrid({
  rowHeight = "column",
  minColumnWidth = 200,
  columns,
  mobileColumns,
  className = "",
  style,
  ...props
}: CardGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => {
      const css = getComputedStyle(grid);
      const width =
        grid.getBoundingClientRect().width -
        parseFloat(css.paddingLeft) -
        parseFloat(css.paddingRight) -
        parseFloat(css.borderLeftWidth) -
        parseFloat(css.borderRightWidth);
      // Hidden dashboard panels keep their last usable geometry until revealed.
      if (width <= 0) return;
      const gap = parseFloat(css.columnGap) || 0;
      const cap = Number(css.getPropertyValue("--card-grid-max-columns")) || 1;
      const count = Math.max(
        1,
        Math.min(
          cap,
          Math.floor((width + gap) / (Math.max(1, minColumnWidth) + gap)),
        ),
      );
      grid.style.setProperty("--card-grid-columns", String(count));
      grid.style.setProperty(
        "--card-grid-cell-size",
        `${(width - gap * (count - 1)) / count}px`,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [columns, mobileColumns, minColumnWidth]);
  return (
    <div
      {...props}
      ref={gridRef}
      className={`ui-card-grid ${className}`}
      style={
        {
          ...style,
          "--card-grid-row-height":
            rowHeight === "column"
              ? undefined
              : typeof rowHeight === "number"
                ? `${rowHeight}px`
                : rowHeight,
          "--card-grid-desktop-columns": columns,
          "--card-grid-mobile-columns": mobileColumns,
        } as CSSProperties
      }
    />
  );
}
