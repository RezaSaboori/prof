import { useLayoutEffect, type RefObject } from "react";

const selectionAttributes = ["aria-current", "aria-pressed", "aria-selected"];

export function observeGlassTabIndicator(
  rail: HTMLElement,
  selectedSelector: string,
  revealTab?: (tab: HTMLElement) => void,
  viewport?: HTMLElement | null,
) {
  const update = () => {
    const selected = rail.querySelector<HTMLElement>(selectedSelector);
    rail.style.setProperty("--active-indicator-opacity", selected ? "1" : "0");
    if (!selected) return;

    rail.style.setProperty(
      "--active-indicator-width",
      `${selected.offsetWidth}px`,
    );
    rail.style.setProperty(
      "--active-indicator-height",
      `${selected.offsetHeight}px`,
    );
    rail.style.setProperty(
      "--active-indicator-left",
      `${selected.offsetLeft}px`,
    );
    rail.style.setProperty(
      "--active-indicator-top",
      `${selected.offsetTop}px`,
    );
    revealTab?.(selected);
  };

  const resize = new ResizeObserver(update);
  const observeSizes = () => {
    resize.disconnect();
    resize.observe(rail);
    if (viewport && viewport !== rail) resize.observe(viewport);
    for (const tab of rail.children) resize.observe(tab);
    update();
  };

  const selection = new MutationObserver((records) => {
    const relevant = records.filter(
      ({ target }) =>
        !(target instanceof Element && target.closest(".glass-selection-foreground")),
    );
    if (relevant.some(({ type }) => type === "childList")) observeSizes();
    else if (relevant.length) update();
  });
  selection.observe(rail, {
    subtree: true,
    childList: true,
    attributeFilter: selectionAttributes,
  });
  observeSizes();

  return () => {
    selection.disconnect();
    resize.disconnect();
  };
}

export function useGlassTabIndicator(
  railRef: RefObject<HTMLElement>,
  selectedSelector: string,
  enabled = true,
) {
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (enabled && rail)
      return observeGlassTabIndicator(rail, selectedSelector);
  }, [enabled, railRef, selectedSelector]);
}
