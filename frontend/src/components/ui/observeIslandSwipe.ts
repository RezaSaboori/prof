const intentDistance = 10;
const indicatorOffset = "--island-swipe-offset";
const indicatorWidth = "--island-swipe-width";

export function observeIslandSwipe(
  rail: HTMLElement,
  itemSelector: string,
  selectedSelector: string,
  {
    mobileOnly = false,
    canSwipe,
  }: { mobileOnly?: boolean; canSwipe?: () => boolean } = {},
) {
  const mobile = matchMedia("(max-width: 960px)");
  let stops: { item: HTMLElement; offset: number; width: number }[] = [];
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
    stops = [];
    rail.removeAttribute("data-swiping");
    rail.style.removeProperty(indicatorOffset);
    rail.style.removeProperty(indicatorWidth);
    if (pointer !== undefined && rail.hasPointerCapture(pointer))
      rail.releasePointerCapture(pointer);
  };

  const down = (event: PointerEvent) => {
    if (event.pointerType !== "touch" || !event.isPrimary) return;
    if ((mobileOnly && !mobile.matches) || canSwipe?.() === false) return;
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

  const track = (offset: number) => {
    const first = stops[0];
    const last = stops.at(-1);
    if (!first || !last) return;
    const clamped = Math.max(first.offset, Math.min(last.offset, offset));
    const rightIndex = stops.findIndex((stop) => stop.offset >= clamped);
    const right = stops[rightIndex];
    const left = stops[rightIndex - 1] ?? right;
    const progress = left === right ? 0 : (clamped - left.offset) / (right.offset - left.offset);
    rail.style.setProperty(indicatorOffset, `${clamped}px`);
    rail.style.setProperty(
      indicatorWidth,
      `${left.width + (right.width - left.width) * progress}px`,
    );
    return clamped;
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
      const selectedLeft = gesture.selected.offsetLeft;
      stops = [...rail.querySelectorAll<HTMLElement>(itemSelector)]
        .filter((item) => !item.matches(':disabled, [aria-disabled="true"]'))
        .map((item) => ({
          item,
          offset: item.offsetLeft - selectedLeft,
          width: item.offsetWidth,
        }))
        .sort((a, b) => a.offset - b.offset);
      gesture.dragging = true;
      rail.setPointerCapture(event.pointerId);
      rail.setAttribute("data-swiping", "");
    }
    track(gesture.startOffset + dx);
  };

  const up = (event: PointerEvent) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const { dragging, selected, x, startOffset } = gesture;
    const dx = event.clientX - x;
    let next: HTMLElement | undefined;
    if (dragging && selected.matches(selectedSelector)) {
      const offset = track(startOffset + dx);
      if (offset !== undefined)
        next = stops.reduce((best, stop) => {
          const closer =
            Math.abs(stop.offset - offset) < Math.abs(best.offset - offset);
          return closer ? stop : best;
        }).item;
      // Commit the final drag position before CSS takes over the settle.
      getComputedStyle(rail, "::after").getPropertyValue("transform");
    }
    reset();
    if (next !== selected) next?.click();
  };

  const cancel = (event: PointerEvent) => {
    if (event.pointerId === gesture?.id) reset();
  };

  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  if (mobileOnly) mobile.addEventListener("change", reset, options);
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
