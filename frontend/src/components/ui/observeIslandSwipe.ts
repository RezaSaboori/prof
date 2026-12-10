const intentDistance = 10;
const selectionDistance = 36;
const indicatorOffset = "--island-swipe-offset";

export function observeIslandSwipe(
  rail: HTMLElement,
  itemSelector: string,
  selectedSelector: string,
  mobileOnly = false,
) {
  let gesture: {
    id: number;
    x: number;
    y: number;
    selected: HTMLElement;
    dragging: boolean;
    startOffset: number;
  } | null = null;

  const reset = () => {
    const pointer = gesture?.id;
    gesture = null;
    rail.removeAttribute("data-swiping");
    rail.style.removeProperty(indicatorOffset);
    if (pointer !== undefined && rail.hasPointerCapture(pointer))
      rail.releasePointerCapture(pointer);
  };

  const adjacentItem = (selected: HTMLElement, dx: number) => {
    const items = [...rail.querySelectorAll<HTMLElement>(itemSelector)].filter(
      (item) => !item.matches(':disabled, [aria-disabled="true"]'),
    );
    const index = items.indexOf(selected);
    return index < 0 || !dx ? undefined : items[index + (dx > 0 ? 1 : -1)];
  };

  const down = (event: PointerEvent) => {
    if (event.pointerType !== "touch" || !event.isPrimary) return;
    if (mobileOnly && !matchMedia("(max-width: 960px)").matches) return;
    const selected = rail.querySelector<HTMLElement>(selectedSelector);
    if (selected)
      gesture = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        selected,
        dragging: false,
        startOffset: 0,
      };
  };

  const move = (event: PointerEvent) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < intentDistance) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        reset();
        return;
      }
      const { transform } = getComputedStyle(rail, "::after");
      const settledLeft = parseFloat(
        rail.style.getPropertyValue("--active-indicator-left"),
      );
      if (transform !== "none" && Number.isFinite(settledLeft))
        gesture.startOffset =
          new DOMMatrixReadOnly(transform).m41 - settledLeft;
      gesture.dragging = true;
      rail.setPointerCapture(event.pointerId);
      rail.setAttribute("data-swiping", "");
    }
    const limit = gesture.selected.offsetWidth * 0.4;
    const min = adjacentItem(gesture.selected, -1) ? -limit : 0;
    const max = adjacentItem(gesture.selected, 1) ? limit : 0;
    const offset = Math.max(min, Math.min(max, gesture.startOffset + dx));
    rail.style.setProperty(indicatorOffset, `${offset}px`);
  };

  const up = (event: PointerEvent) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const { dragging, selected, x } = gesture;
    const dx = event.clientX - x;
    const next =
      dragging &&
      Math.abs(dx) >= selectionDistance &&
      selected.matches(selectedSelector)
        ? adjacentItem(selected, dx)
        : undefined;
    reset();
    next?.click();
  };

  const cancel = (event: PointerEvent) => {
    if (event.pointerId === gesture?.id) reset();
  };

  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  rail.ownerDocument.addEventListener(
    "pointerdown",
    (event) => {
      if (gesture && event.pointerType === "touch" && !event.isPrimary)
        reset();
    },
    options,
  );
  rail.addEventListener("pointerdown", down, options);
  rail.addEventListener("pointermove", move, options);
  rail.addEventListener("pointerup", up, options);
  rail.addEventListener("pointercancel", cancel, options);
  rail.addEventListener(
    "lostpointercapture",
    (event) => {
      // Taking capture from the pressed child also emits a bubbling loss event.
      if (event.target === rail) cancel(event);
    },
    options,
  );
  return () => {
    listeners.abort();
    reset();
  };
}
