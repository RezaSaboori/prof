import { useLayoutEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { Icon, type IconName } from "./icons";
import { observeGlassTabIndicator } from "./ui/observeGlassTabIndicator";
import { observeIslandSwipe } from "./ui/observeIslandSwipe";
export interface NavigationItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}
export function NavigationIsland({
  items,
  label,
  compact = false,
  activeKey,
  onSelect,
}: {
  items: NavigationItem[];
  label: string;
  compact?: boolean;
  activeKey?: string;
  onSelect?: (key: string) => void;
}) {
  const rail = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!rail.current) return;
    const selectedSelector = '[aria-current="page"]';
    const stopIndicator = observeGlassTabIndicator(
      rail.current,
      selectedSelector,
      undefined,
      undefined,
      true,
    );
    const stopSwipe = observeIslandSwipe(
      rail.current,
      ".prof-navigation__item",
      selectedSelector,
      true,
    );
    return () => {
      stopSwipe();
      stopIndicator();
    };
  }, []);
  return (
    <nav
      ref={rail}
      aria-label={label}
      className={`prof-navigation glass-transparent glass-navigation glass-tab-rail glass-navigation__indicator${compact ? " prof-navigation--compact" : ""}`}
    >
      {items.map((item) =>
        onSelect ? (
          <button
            key={item.to}
            type="button"
            aria-current={activeKey === item.to ? "page" : undefined}
            className="glass-tab-rail__button glass-navigation__item prof-navigation__item"
            aria-label={item.label}
            onClick={() => onSelect(item.to)}
          >
            <Icon name={item.icon} />
            <MeasuredLabel label={item.label} />
          </button>
        ) : (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className="glass-tab-rail__button glass-navigation__item prof-navigation__item"
            aria-label={item.label}
          >
            <Icon name={item.icon} />
            <MeasuredLabel label={item.label} />
          </NavLink>
        ),
      )}
    </nav>
  );
}
function MeasuredLabel({ label }: { label: string }) {
  const text = useRef<HTMLSpanElement>(null),
    frame = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const measure = () =>
      frame.current?.style.setProperty(
        "--label-width",
        `${text.current?.offsetWidth ?? 0}px`,
      );
    measure();
    const observer = new ResizeObserver(measure);
    if (text.current) observer.observe(text.current);
    return () => observer.disconnect();
  }, [label]);
  return (
    <span ref={frame} className="prof-navigation__label">
      <span ref={text}>{label}</span>
    </span>
  );
}
