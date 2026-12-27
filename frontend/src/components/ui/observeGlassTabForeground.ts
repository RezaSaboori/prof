export function observeGlassTabForeground(rail: HTMLElement) {
  const layer = rail.ownerDocument.createElement("div");
  layer.className =
    "glass-tab-rail glass-selection-foreground ui-glass-tabs__foreground";
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  rail.append(layer);

  const tabs = () =>
    rail.querySelectorAll<HTMLElement>(':scope > [role="tab"]');
  const paint = () => {
    const copies = [...tabs()].flatMap((tab) => {
      const label = tab.querySelector<HTMLElement>(".ui-glass-tabs__label");
      if (!label) return [];

      const copy = rail.ownerDocument.createElement("span");
      copy.className = `${tab.className} ui-glass-tabs__tab--paint`;
      const labelCopy = label.cloneNode(true) as HTMLElement;
      labelCopy.removeAttribute("id");
      labelCopy.querySelectorAll("[id]").forEach((child) => {
        child.removeAttribute("id");
      });
      copy.append(labelCopy);
      return [copy];
    });
    layer.replaceChildren(...copies);
  };

  const titles = new MutationObserver((records) => {
    if (records.some(({ target }) => !layer.contains(target))) paint();
  });
  titles.observe(rail, { childList: true, characterData: true, subtree: true });
  paint();

  return () => {
    titles.disconnect();
    layer.remove();
  };
}
