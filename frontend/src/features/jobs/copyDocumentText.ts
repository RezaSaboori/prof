export async function copyDocumentText(value: string) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return;
    }
  } catch {
    // Older browsers and restricted clipboard contexts can still use selection.
  }

  const active = document.activeElement;
  const helper = document.createElement("textarea");
  helper.className = "sr-only";
  helper.readOnly = true;
  helper.tabIndex = -1;
  helper.value = value;
  (active?.closest('[role="dialog"]') ?? document.body).append(helper);
  try {
    helper.focus({ preventScroll: true });
    helper.select();
    if (!document.execCommand("copy"))
      throw new Error("Clipboard copy failed.");
  } finally {
    helper.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
  }
}
