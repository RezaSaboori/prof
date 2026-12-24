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

function NavigationItemContent({
  icon,
  label,
  desktop = false,
}: Pick<NavigationItem, "icon" | "label"> & { desktop?: boolean }) {
  return (
    <>
      {desktop && (
        <span className="prof-navigation__hover glass" aria-hidden="true" />
      )}
      <Icon name={icon} />
      <span>{label}</span>
    </>
  );
}

export function NavigationIsland({
  items,
  label,
  activeKey,
  onSelect,
  desktop = false,
}: {
  items: NavigationItem[];
  label: string;
  activeKey?: string;
  onSelect?: (key: string) => void;
  desktop?: boolean;
}) {
  const rail = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!rail.current) return;
    const selectedSelector = '[aria-current="page"]';
    const stopIndicator = observeGlassTabIndicator(
      rail.current,
      selectedSelector,
    );
    const stopSwipe = desktop ? undefined : observeIslandSwipe(
      rail.current,
      ".prof-navigation__item",
      selectedSelector,
      { mobileOnly: true },
    );
    return () => {
      stopSwipe?.();
      stopIndicator();
    };
  }, [desktop]);
  return (
    <nav
      ref={rail}
      aria-label={label}
      className={`prof-navigation prof-navigation--${desktop ? "desktop" : "mobile"} glass-transparent glass-navigation glass-tab-rail glass-navigation__indicator`}
    >
      {items.map((item) =>
        onSelect ? (
          <button
            key={item.to}
            type="button"
            aria-current={activeKey === item.to ? "page" : undefined}
            className="glass-tab-rail__button prof-navigation__item"
            aria-label={item.label}
            onClick={() => onSelect(item.to)}
          >
            <NavigationItemContent icon={item.icon} label={item.label} desktop={desktop} />
          </button>
        ) : (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className="glass-tab-rail__button prof-navigation__item"
            aria-label={item.label}
          >
            <NavigationItemContent icon={item.icon} label={item.label} desktop={desktop} />
          </NavLink>
        ),
      )}
      {!desktop && <div
        className="glass-tab-rail glass-selection-foreground prof-navigation__coverage"
        aria-hidden="true"
      >
        {items.map((item) => (
          <span
            key={item.to}
            className="glass-tab-rail__button prof-navigation__item"
          >
            <NavigationItemContent icon={item.icon} label={item.label} />
          </span>
        ))}
      </div>}
    </nav>
  );
}
