import { Tabs, type TabsProps } from "@heroui/react";
import {
  createContext,
  forwardRef,
  useContext,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithoutRef,
} from "react";
import { createPortal } from "react-dom";
import { observeGlassTabIndicator } from "./observeGlassTabIndicator";
import "./GlassTabs.css";

const TabRailTarget = createContext<HTMLElement | undefined>(undefined);

const PortaledTabRail = forwardRef<
  HTMLDivElement,
  ComponentPropsWithoutRef<"div">
>(function PortaledTabRail(props, ref) {
  const target = useContext(TabRailTarget);
  return target
    ? createPortal(
        <div className="ui-glass-tabs glass-navigation glass-tab-viewport glass-transparent glass-transparent--scroll custom-scrollbar">
          <div {...props} ref={ref} />
        </div>,
        target,
      )
    : null;
});

export function GlassTabs({
  railTarget,
  animatePanel,
  ...props
}: TabsProps & { railTarget?: HTMLElement; animatePanel?: boolean }) {
  const railRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const scrollHost = rail.closest<HTMLElement>(".ui-glass-tabs");

    const revealTab = (selected: HTMLElement) => {
      if (
        !scrollHost?.clientWidth ||
        scrollHost.scrollWidth <= scrollHost.clientWidth
      )
        return;
      const viewport = scrollHost.getBoundingClientRect();
      const tab = selected.getBoundingClientRect();
      const inset = parseFloat(getComputedStyle(rail).paddingInlineStart);
      const leftEdge = viewport.left + inset;
      const rightEdge = viewport.right - inset;
      if (tab.left < leftEdge)
        scrollHost.scrollBy({ left: tab.left - leftEdge });
      else if (tab.right > rightEdge)
        scrollHost.scrollBy({ left: tab.right - rightEdge });
    };

    return observeGlassTabIndicator(
      rail,
      '[role="tab"][aria-selected="true"]',
      revealTab,
      scrollHost,
    );
  }, [railTarget]);

  return (
    <TabRailTarget.Provider value={railTarget}>
      <Tabs
        {...props}
        as={railTarget ? PortaledTabRail : props.as}
        ref={railRef}
        radius="full"
        classNames={{
          base: railTarget
            ? "ui-glass-tabs__placeholder"
            : "ui-glass-tabs glass-navigation glass-tab-viewport glass-transparent glass-transparent--scroll custom-scrollbar",
          tabList: `ui-glass-tabs__list glass-tab-rail glass-navigation__indicator${animatePanel ? " ui-glass-tabs__list--animated" : ""}`,
          tab: "ui-glass-tabs__tab glass-tab-rail__button glass-navigation__item",
          cursor: "ui-glass-tabs__cursor",
          tabContent: "ui-glass-tabs__label",
          panel: `ui-glass-tabs__panel${animatePanel ? " ui-panel-reveal" : ""}`,
        }}
        disableCursorAnimation
      />
    </TabRailTarget.Provider>
  );
}
