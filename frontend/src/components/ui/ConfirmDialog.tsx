import { Dialog } from "./Dialog";
import { GlassButton } from "./GlassButton";
export function ConfirmDialog({
  open,
  title,
  message,
  onCancel,
  onConfirm,
  confirmLabel = "Confirm",
  busy = false,
}: {
  open: boolean;
  title: string;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel?: string;
  busy?: boolean;
}) {
  return (
    <Dialog
      isOpen={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <GlassButton isDisabled={busy} onPress={onCancel}>
            Cancel
          </GlassButton>
          <GlassButton color="primary" isDisabled={busy} onPress={onConfirm}>
            {busy ? "Working…" : confirmLabel}
          </GlassButton>
        </>
      }
    >
      <p>{message}</p>
    </Dialog>
  );
}
