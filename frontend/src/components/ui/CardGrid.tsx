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
  growRows?: boolean;
  mobileGrowRows?: boolean;
  minColumnWidth?: number;
  mobileMinColumnWidth?: number;
  columns: CardSize;
  mobileColumns: CardSize;
}

/** Fit columns to the available space and choose row sizing at each breakpoint. */
export function CardGrid({
  rowHeight = "column",
  growRows = false,
  mobileGrowRows = true,
  minColumnWidth = 200,
  mobileMinColumnWidth = minColumnWidth,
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
    let headings: HTMLElement[] = [];
    const measure = () => {
      const height = Math.max(
        0,
        ...headings.map((heading) => heading.offsetHeight),
      );
      if (height)
        grid.style.setProperty("--card-grid-header-size", `${height}px`);
    };
    const resize = new ResizeObserver(measure);
    const observe = () => {
      const next = Array.from(
        grid.querySelectorAll<HTMLElement>(
          ":scope > .ui-grid-card > .container__header > *",
        ),
      );
      if (
        next.length === headings.length &&
        next.every((node, index) => node === headings[index])
      )
        return;
      resize.disconnect();
      headings = next;
      for (const heading of headings) resize.observe(heading);
      measure();
    };
    const changes = new MutationObserver(observe);
    changes.observe(grid, { childList: true, subtree: true });
    observe();
    return () => {
      resize.disconnect();
      changes.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    let lastSize = "";
    const measure = (contentWidth?: number) => {
      const css = getComputedStyle(grid);
      const width =
        contentWidth ??
        grid.clientWidth -
          parseFloat(css.paddingLeft) -
          parseFloat(css.paddingRight);
      // Hidden dashboard panels keep their last usable geometry until revealed.
      if (width <= 0) return;
      const gap = parseFloat(css.columnGap) || 0;
      const cap = Number(css.getPropertyValue("--card-grid-max-columns")) || 1;
      const minimum = Number(
        css.getPropertyValue("--card-grid-min-column-width"),
      );
      const count = Math.max(
        1,
        Math.min(
          cap,
          Math.floor((width + gap) / (Math.max(1, minimum) + gap)),
        ),
      );
      const cellSize = `${(width - gap * (count - 1)) / count}px`;
      const size = `${count}/${cellSize}`;
      if (size === lastSize) return;
      lastSize = size;
      grid.style.setProperty("--card-grid-columns", String(count));
      grid.style.setProperty("--card-grid-cell-size", cellSize);
    };
    measure();
    let observedWidth: number | undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width } = entry.contentRect;
      if (width === observedWidth) return;
      observedWidth = width;
      measure(width);
    });
    const measureViewport = () => measure();
    observer.observe(grid);
    window.addEventListener("resize", measureViewport);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureViewport);
    };
  }, [columns, mobileColumns, minColumnWidth, mobileMinColumnWidth]);
  return (
    <div
      {...props}
      ref={gridRef}
      className={`ui-card-grid ${className}`}
      data-grow-rows={growRows}
      data-mobile-grow-rows={mobileGrowRows}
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
          "--card-grid-desktop-min-column-width": minColumnWidth,
          "--card-grid-mobile-min-column-width": mobileMinColumnWidth,
        } as CSSProperties
      }
    />
  );
}
