import {
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
  type ModalProps,
} from "@heroui/react";
import type { CSSProperties, Key, ReactNode, Ref } from "react";
import type { ContainerVariant } from "@/components/ui/containerVariant";
import { CloseButton } from "@/components/ui/iconButtons";
import { dialogResizeDuration } from "@/components/ui/motion/motionPresets";
import { useMotionVariants } from "@/components/ui/motion/useMotionVariants";
import { DialogBody } from "./DialogBody";
import "./Dialog.css";

type DialogProps = Pick<
  ModalProps,
  "isOpen" | "onOpenChange" | "onClose" | "size"
> & {
  title: string;
  children: ReactNode;
  lang?: "fa" | "en";
  footer?: ReactNode;
  surface?: "glass" | "glass-transparent";
  variant?: ContainerVariant;
  animateSize?: boolean;
  bodyKey?: Key;
  contentPending?: boolean;
  estimatedBodySize?: string;
  headerNavigationRef?: Ref<HTMLDivElement>;
};

const dialogTimingStyle = {
  "--motion-duration-surface": `${dialogResizeDuration}s`,
} as CSSProperties;

export function Dialog({
  title,
  children,
  footer,
  lang = "en",
  surface = "glass-transparent",
  variant = "container_compact_5xl",
  animateSize = false,
  bodyKey,
  contentPending = false,
  estimatedBodySize,
  headerNavigationRef,
  ...props
}: DialogProps) {
  const variants = useMotionVariants("dialog");

  return (
    <Modal
      {...props}
      backdrop="opaque"
      placement="center"
      scrollBehavior="inside"
      hideCloseButton
      motionProps={{ variants, initial: false }}
      classNames={{
        wrapper: "ui-dialog__viewport",
        backdrop: "ui-dialog__backdrop",
        base: `${surface} modal_container ${variant} ui-dialog`,
        header: "ui-dialog__title",
        body: "container__body container-scroll-viewport ui-dialog__body custom-scrollbar scrollbar-inline-start",
        footer: "container__footer ui-dialog__footer ui-button-row",
      }}
    >
      <ModalContent
        dir={lang === "fa" ? "rtl" : "ltr"}
        lang={lang}
        data-motion-surface
        data-estimated-size={estimatedBodySize ? "true" : undefined}
        style={dialogTimingStyle}
        className={`ui-surface-enter${headerNavigationRef ? " ui-dialog--with-navigation" : ""}`}
      >
        {(onClose) => (
          <>
            <div className="container__header ui-dialog__header">
              <ModalHeader>
                <h2>{title}</h2>
              </ModalHeader>
              <CloseButton
                size="var(--control-height)"
                inset
                className="ui-dialog__close"
                aria-label={lang === "fa" ? "بستن" : "Close"}
                onClick={onClose}
              />
              {headerNavigationRef && (
                <div
                  className="ui-dialog__navigation"
                  ref={headerNavigationRef}
                />
              )}
            </div>
            <DialogBody
              resize={animateSize}
              pending={contentPending}
              contentKey={bodyKey}
              estimatedBodySize={estimatedBodySize}
            >
              {children}
            </DialogBody>
            {footer && <ModalFooter>{footer}</ModalFooter>}
          </>
        )}
      </ModalContent>
    </Modal>
  );
}
