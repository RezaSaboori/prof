/** Keep keyboard position when a user action replaces a card's footer controls. */
export async function withCardFocus(
  action: () => Promise<unknown>,
  target: "body" | "footer" = "body",
) {
  const card = document.activeElement?.closest(".ui-grid-card");
  await action();
  requestAnimationFrame(() => {
    if (!card?.isConnected || document.activeElement !== document.body) return;
    const control = card.querySelector<HTMLElement>(
      target === "body" ? ".container__body" : "footer button",
    );
    if (control?.getClientRects().length)
      control.focus({ preventScroll: true });
  });
}
