import { useLayoutEffect, type RefObject } from "react";

const selectionAttributes = ["aria-current", "aria-pressed", "aria-selected"];

export function observeGlassTabIndicator(
  rail: HTMLElement,
  selectedSelector: string,
  revealTab?: (tab: HTMLElement) => void,
  viewport?: HTMLElement | null,
  expandingLabels = false,
) {
  const update = () => {
    const selected = rail.querySelector<HTMLElement>(selectedSelector);
    rail.style.setProperty("--active-indicator-opacity", selected ? "1" : "0");
    if (!selected) return;

    // Measure a settled, invisible copy so label transitions cannot keep
    // retargeting the indicator. The live controls and their focus stay intact.
    let measurement = selected;
    let copy: HTMLElement | undefined;
    if (expandingLabels && matchMedia("(max-width: 960px)").matches) {
      copy = rail.cloneNode(true) as HTMLElement;
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      Object.assign(copy.style, {
        position: "absolute",
        visibility: "hidden",
        pointerEvents: "none",
      });
      copy
        .querySelectorAll<HTMLElement>(".prof-navigation__label")
        .forEach((label) => {
          label.style.transition = "none";
        });
      rail.parentElement?.append(copy);
      measurement =
        copy.querySelector<HTMLElement>(selectedSelector) ?? selected;
    }
    rail.style.setProperty(
      "--active-indicator-width",
      `${measurement.offsetWidth}px`,
    );
    rail.style.setProperty(
      "--active-indicator-height",
      `${measurement.offsetHeight}px`,
    );
    rail.style.setProperty(
      "--active-indicator-left",
      `${measurement.offsetLeft}px`,
    );
    rail.style.setProperty(
      "--active-indicator-top",
      `${measurement.offsetTop}px`,
    );
    copy?.remove();
    revealTab?.(selected);
  };

  const resize = new ResizeObserver(() => {
    // Selection already supplied the final destination. Ignore intermediate
    // layout samples; a new selection still retargets immediately.
    if (
      expandingLabels &&
      rail
        .getAnimations({ subtree: true })
        .some(
          (animation) =>
            animation.playState === "running" &&
            (animation.effect as KeyframeEffect | null)?.target instanceof
              HTMLElement &&
            (
              (animation.effect as KeyframeEffect).target as HTMLElement
            ).classList.contains("prof-navigation__label"),
        )
    )
      return;
    update();
  });
  const observeSizes = () => {
    resize.disconnect();
    resize.observe(rail);
    if (viewport && viewport !== rail) resize.observe(viewport);
    for (const tab of rail.children) resize.observe(tab);
    update();
  };

  const selection = new MutationObserver((records) => {
    if (records.some(({ type }) => type === "childList")) observeSizes();
    else update();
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
