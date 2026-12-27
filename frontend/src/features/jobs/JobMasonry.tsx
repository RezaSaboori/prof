import { useLayoutEffect, useRef, type ReactNode } from "react";
import { MOBILE_MEDIA_QUERY } from "@/config/responsive";

export function JobMasonry({
  children,
  sort,
}: {
  children: ReactNode;
  sort: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const previousSort = useRef(sort);
  const moves = useRef(new Map<HTMLElement, Animation>());

  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const mobile = window.matchMedia(MOBILE_MEDIA_QUERY);
    const cards = Array.from(grid.children) as HTMLElement[];
    const place = () => {
      if (mobile.matches || !grid.clientWidth) {
        grid.removeAttribute("data-masonry");
        grid.style.removeProperty("height");
        return;
      }

      const gap = parseFloat(getComputedStyle(grid).columnGap);
      const width = grid.clientWidth;
      const count = 2;
      const cardWidth = (width - (count - 1) * gap) / count;
      grid.dataset.masonry = "";
      grid.style.setProperty("--job-column-width", `${cardWidth}px`);
      const heights = Array<number>(count).fill(0);
      const cardHeights = cards.map((card) =>
        parseFloat(getComputedStyle(card).height),
      );

      cards.forEach((card, index) => {
        const column = index % count;
        card.style.setProperty("--job-x", `${column * (cardWidth + gap)}px`);
        card.style.setProperty("--job-y", `${heights[column]}px`);
        heights[column] += cardHeights[index] + gap;
      });
      grid.style.height = `${Math.max(0, Math.max(...heights) - gap)}px`;
    };

    const shouldAnimate =
      sort !== previousSort.current &&
      grid.hasAttribute("data-masonry") &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    previousSort.current = sort;
    const origins = shouldAnimate
      ? cards.map((card) => card.getBoundingClientRect())
      : [];
    place();
    if (origins.length) {
      const style = getComputedStyle(grid);
      const duration =
        parseFloat(style.getPropertyValue("--motion-duration-slow")) * 1000;
      const easing = style.getPropertyValue("--motion-easing-settle").trim();
      cards.forEach((card, index) => {
        moves.current.get(card)?.cancel();
        const destination = card.getBoundingClientRect();
        const x = origins[index].x - destination.x;
        const y = origins[index].y - destination.y;
        if (x || y) {
          const move = card.animate(
            [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }],
            { duration, easing },
          );
          moves.current.set(card, move);
          move.onfinish = () => moves.current.delete(card);
        }
      });
    }
    const observer = new ResizeObserver(place);
    observer.observe(grid);
    cards.forEach((card) => observer.observe(card));
    mobile.addEventListener("change", place);
    return () => {
      observer.disconnect();
      mobile.removeEventListener("change", place);
    };
  }, [children, sort]);

  return (
    <div className="jobs-grid" ref={ref}>
      {children}
    </div>
  );
}
