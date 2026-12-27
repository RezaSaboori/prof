import { Tabs, useTabs, type TabsProps } from "@heroui/react";
import { useTab, useTabPanel } from "@react-aria/tabs";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { observeGlassTabIndicator } from "./observeGlassTabIndicator";
import { observeGlassTabForeground } from "./observeGlassTabForeground";
import { observeIslandSwipe } from "./observeIslandSwipe";
import "./GlassTabs.css";
import { revealChildren, revealGroup } from "./motion/groupReveal";

export type GlassTabsProps = TabsProps & {
  railTarget?: HTMLElement;
  animatePanel?: boolean;
  railKind?: "general" | "cards";
};

type PortaledTabState = Pick<ReturnType<typeof useTabs>, "state" | "values">;
type TabKey = NonNullable<PortaledTabState["state"]["selectedKey"]>;

function PortaledTab({
  tabKey,
  state,
  values,
}: PortaledTabState & { tabKey: TabKey }) {
  const ref = useRef<HTMLButtonElement>(null);
  const { tabProps, isSelected, isDisabled, isPressed } = useTab(
    { key: tabKey, shouldSelectOnPressUp: values.shouldSelectOnPressUp },
    state,
    ref,
  );
  return (
    <button
      {...tabProps}
      ref={ref}
      type="button"
      className={values.slots.tab({ class: values.classNames?.tab })}
      data-selected={isSelected || undefined}
      data-disabled={isDisabled || undefined}
      data-pressed={isPressed || undefined}
      data-slot="tab"
    >
      <span
        className={values.slots.tabContent({
          class: values.classNames?.tabContent,
        })}
      >
        {state.collection.getItem(tabKey)?.rendered}
      </span>
    </button>
  );
}

function PortaledTabPanel({
  state,
  values,
  reveal,
}: PortaledTabState & { reveal: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { tabPanelProps } = useTabPanel({}, state, ref);
  const revealOnMount = useRef(reveal);
  useLayoutEffect(() => {
    const root = ref.current;
    if (revealOnMount.current && root)
      return revealGroup(root, revealChildren(root));
  }, []);
  if (!state.selectedItem?.props.children) return null;
  return (
    <div
      {...tabPanelProps}
      ref={ref}
      data-slot="panel"
      className={values.slots.panel({ class: values.classNames?.panel })}
    >
      {state.selectedItem.props.children}
    </div>
  );
}

function PortaledTabs({
  target,
  railRef,
  ...props
}: TabsProps & { target: HTMLElement; railRef: RefObject<HTMLElement> }) {
  const { state, values, getTabListProps } = useTabs({
    ...props,
    ref: railRef,
  });
  const previousKey = useRef(state.selectedKey);
  const revealPanel = previousKey.current !== state.selectedKey;
  useLayoutEffect(() => {
    previousKey.current = state.selectedKey;
  }, [state.selectedKey]);
  // HeroUI's custom `as` path forwards selection props to its base div.
  // Render the library's ARIA tab list directly at the portal destination.
  return (
    <>
      {createPortal(
        <div className={values.slots.base({ class: props.classNames?.base })}>
          <div {...getTabListProps()}>
            {[...state.collection].map(({ key }) => (
              <PortaledTab
                key={key}
                tabKey={key}
                state={state}
                values={values}
              />
            ))}
          </div>
        </div>,
        target,
      )}
      <PortaledTabPanel
        key={state.selectedKey}
        state={state}
        values={values}
        reveal={revealPanel}
      />
    </>
  );
}

export function GlassTabs({
  railTarget,
  animatePanel,
  railKind = "general",
  ...props
}: GlassTabsProps) {
  const railRef = useRef<HTMLElement>(null);
  const swipeEnabled =
    !props.isVertical &&
    props.placement !== "start" &&
    props.placement !== "end";

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const scrollHost = rail.closest<HTMLElement>(".ui-glass-tabs");

    const revealTab = (selected: HTMLElement) => {
      if (!scrollHost?.clientWidth) return;
      const needsScroll = rail.scrollWidth > scrollHost.clientWidth;
      scrollHost.toggleAttribute("data-scroll-needed", needsScroll);
      if (!needsScroll) return;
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

    const selectedSelector = '[role="tab"][aria-selected="true"]';
    let currentPanelId: string | null = null;
    let stopPanel: (() => void) | undefined;
    const showPanel = () => {
      const id = rail
        .querySelector(selectedSelector)
        ?.getAttribute("aria-controls");
      const panel = id ? document.getElementById(id) : null;
      if (!panel || id === currentPanelId) return;
      const changed = currentPanelId !== null;
      currentPanelId = id ?? null;
      if (!changed) return;
      stopPanel?.();
      stopPanel = revealGroup(panel, revealChildren(panel));
    };
    const panels = !railTarget && new MutationObserver(showPanel);
    if (panels) {
      const host = scrollHost?.parentElement ?? rail.parentElement;
      if (host)
        panels.observe(host, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ["aria-selected"],
        });
      showPanel();
    }
    const stopIndicator = observeGlassTabIndicator(
      rail,
      selectedSelector,
      revealTab,
      scrollHost,
    );
    const stopForeground = observeGlassTabForeground(rail);
    const stopSwipe = swipeEnabled
      ? observeIslandSwipe(rail, '[role="tab"]', selectedSelector, {
          canSwipe: () => !scrollHost?.hasAttribute("data-scroll-needed"),
        })
      : undefined;
    return () => {
      if (panels) panels.disconnect();
      stopPanel?.();
      stopSwipe?.();
      stopIndicator();
      stopForeground();
    };
  }, [railTarget, swipeEnabled]);

  const tabProps: TabsProps = {
    ...props,
    radius: "full",
    classNames: {
      base: `ui-glass-tabs ui-tab-rail--${railKind} glass-navigation glass-tab-viewport glass-transparent glass-transparent--scroll custom-scrollbar${swipeEnabled ? " ui-glass-tabs--swipe" : ""}`,
      tabList: `ui-glass-tabs__list glass-tab-rail glass-navigation__indicator${animatePanel ? " ui-glass-tabs__list--animated" : ""}`,
      tab: "ui-glass-tabs__tab glass-tab-rail__button",
      cursor: "ui-glass-tabs__cursor",
      tabContent: "ui-glass-tabs__label",
      panel: "ui-glass-tabs__panel",
    },
    disableCursorAnimation: true,
  };
  return railTarget ? (
    <PortaledTabs {...tabProps} target={railTarget} railRef={railRef} />
  ) : (
    <Tabs {...tabProps} ref={railRef} />
  );
}
