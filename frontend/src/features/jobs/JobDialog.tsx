import type { ComponentProps } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { GlassButton } from "@/components/ui/GlassButton";
import { JobIcon } from "./JobIcon";

export function JobDialog({
  className = "",
  onClose,
  ...props
}: ComponentProps<typeof Dialog>) {
  return (
    <Dialog
      size="3xl"
      variant="container_compact_6xl"
      className={`job-dialog ${className}`}
      onClose={onClose}
      onBackdropClick={onClose}
      closeButton={(onClose) => (
        <GlassButton
          className="job-dialog__close"
          color="danger"
          isIconOnly
          aria-label="Close"
          onPress={onClose}
        >
          <JobIcon name="close" />
        </GlassButton>
      )}
      {...props}
    />
  );
}
