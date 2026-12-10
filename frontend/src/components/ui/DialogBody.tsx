import { ModalBody } from "@heroui/react";
import { useLayoutEffect, type Key, type ReactNode } from "react";
import { useSurfaceReveal } from "@/components/ui/motion/useSurfaceReveal";

export function DialogBody({
  children,
  contentKey,
  resize,
  reveal,
  pending,
  estimatedBodySize,
}: {
  children: ReactNode;
  contentKey?: Key;
  resize: boolean;
  reveal: boolean;
  pending: boolean;
  estimatedBodySize?: string;
}) {
  const { frameRef, contentRef } = useSurfaceReveal({
    enabled: reveal,
    resize,
    pending,
    contentKey,
  });

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const content = contentRef.current;
    const viewport = frame?.parentElement;
    if (!viewport || !frame || !content) return;

    let frameId = 0;
    const measure = () => {
      const style = getComputedStyle(viewport);
      const available =
        viewport.clientHeight -
        parseFloat(style.paddingBlockStart) -
        parseFloat(style.paddingBlockEnd);
      viewport.toggleAttribute(
        "data-scroll-fit",
        Math.max(frame.offsetHeight, content.offsetHeight) <= available + 1,
      );
    };
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(measure);
    });
    resize.observe(viewport);
    resize.observe(frame);
    resize.observe(content);
    measure();
    return () => {
      cancelAnimationFrame(frameId);
      resize.disconnect();
    };
  }, [frameRef, contentRef]);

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
