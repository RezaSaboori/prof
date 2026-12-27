import { motionEasing, motionItemStaggerMs } from "./motionPresets";

function visibleInScrollports(item: HTMLElement) {
  if (item.closest("[inert], [hidden], [aria-hidden=true]")) return false;
  const { top, bottom, left, right, width, height } =
    item.getBoundingClientRect();
  if (
    !width ||
    !height ||
    bottom <= 0 ||
    top >= innerHeight ||
    right <= 0 ||
    left >= innerWidth
  )
    return false;
  for (let parent = item.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
      const bounds = parent.getBoundingClientRect();
      if (bottom <= bounds.top || top >= bounds.bottom) return false;
    }
  }
  return getComputedStyle(item).visibility === "visible";
}

export function revealGroup(
  root: HTMLElement,
  candidates: Iterable<HTMLElement>,
) {
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  if (preference.matches) return;
  const visible = Array.from(candidates).filter(visibleInScrollports);
  const parents = new Set(
    visible.flatMap((item) => {
      const ancestors: HTMLElement[] = [];
      for (
        let parent = item.parentElement;
        parent && parent !== root;
        parent = parent.parentElement
      )
        ancestors.push(parent);
      return ancestors;
    }),
  );
  const items = visible.filter((item) => !parents.has(item));
  const interval = Math.min(
    motionItemStaggerMs,
    276 / Math.max(1, items.length - 1),
  );
  const animations = items.map((item, index) => {
    const foreground = item.matches("h1, h2, h3, p, label")
      ? item
      : item.querySelector<HTMLElement>(
          ":scope > [data-reveal-face], :scope > .container__header, :scope > label",
        );
    const delay = index * interval;
    const timing = {
      duration: 230,
      delay,
      easing: motionEasing,
      fill: "backwards",
    } as const;
    const shell = item.animate(
      [
        { opacity: 0, translate: "0 5px", scale: "0.97" },
        { opacity: 1, translate: "none", scale: "none" },
      ],
      timing,
    );
    const optics = foreground?.animate(
      [
        { filter: "blur(3px) brightness(1.16)" },
        { filter: "blur(0px) brightness(1)" },
      ],
      { ...timing, duration: 125 },
    );
    return { item, shell, optics };
  });
  if (!animations.length) return;

  const stop = () => {
    for (const { shell, optics } of animations) {
      shell.cancel();
      optics?.cancel();
    }
    cleanUp();
  };
  const settleFocusedItem = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return;
    for (const { item, shell, optics } of animations) {
      if (item.contains(target)) {
        shell.cancel();
        optics?.cancel();
      }
    }
  };
  const onFocus = (event: FocusEvent) => settleFocusedItem(event.target);
  const cleanUp = () => {
    root.removeEventListener("focusin", onFocus);
    preference.removeEventListener("change", stop);
  };
  root.addEventListener("focusin", onFocus);
  preference.addEventListener("change", stop);
  settleFocusedItem(document.activeElement);
  void Promise.allSettled(animations.map(({ shell }) => shell.finished)).then(
    cleanUp,
  );
  return stop;
}

export function revealChildren(root: HTMLElement) {
  const explicit = Array.from(
    root.querySelectorAll<HTMLElement>("[data-reveal-item]"),
  );
  const groups = explicit.filter(
    (item) => !item.parentElement?.closest("[data-reveal-item]"),
  );
  if (groups.length) return groups;
  let children = Array.from(root.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement,
  );
  while (
    children.length === 1 &&
    children[0].matches("div, section, fieldset") &&
    children[0].children.length
  ) {
    children = Array.from(children[0].children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement,
    );
  }
  return children;
}
