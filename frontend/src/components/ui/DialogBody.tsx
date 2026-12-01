import { ModalBody } from "@heroui/react";
import { useLayoutEffect, type Key, type ReactNode } from "react";
import { useSurfaceReveal } from "@/components/ui/motion/useSurfaceReveal";

export function DialogBody({
  children,
  contentKey,
  resize,
  pending,
  estimatedBodySize,
}: {
  children: ReactNode;
  contentKey?: Key;
  resize: boolean;
  pending: boolean;
  estimatedBodySize?: string;
}) {
  const { frameRef, contentRef } = useSurfaceReveal({
    resize,
    pending,
    contentKey,
  });

  useLayoutEffect(() => {
    if (contentKey !== undefined && frameRef.current?.parentElement)
      frameRef.current.parentElement.scrollTop = 0;
  }, [contentKey, frameRef]);

  return (
    <ModalBody aria-busy={pending || undefined}>
      <div ref={frameRef}>
        <div
          ref={contentRef}
          className="container-scroll-inset ui-dialog__content ui-optical-content"
          style={pending ? { minBlockSize: estimatedBodySize } : undefined}
        >
          {children}
        </div>
      </div>
    </ModalBody>
  );
}
