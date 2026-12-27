import {
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
  type ModalProps,
} from "@heroui/react";
import type {
  CSSProperties,
  Key,
  KeyboardEventHandler,
  MouseEventHandler,
  ReactNode,
  Ref,
} from "react";
import type { ContainerVariant } from "@/components/ui/containerVariant";
import { CloseButton } from "@/components/ui/iconButtons";
import { dialogResizeDuration } from "@/components/ui/motion/motionPresets";
import { useMotionVariants } from "@/components/ui/motion/useMotionVariants";
import { DialogBody } from "./DialogBody";
import "./Dialog.css";

type DialogProps = Pick<
  ModalProps,
  | "isOpen"
  | "onOpenChange"
  | "onClose"
  | "size"
  | "isDismissable"
  | "isKeyboardDismissDisabled"
> & {
  title: string;
  description?: ReactNode;
  className?: string;
  children: ReactNode;
  lang?: "fa" | "en";
  footer?: ReactNode;
  headerActions?: ReactNode;
  closeButton?: false | ((onClose: () => void) => ReactNode);
  onBackdropClick?: () => void;
  onContentClick?: MouseEventHandler<HTMLElement>;
  onContentKeyDown?: KeyboardEventHandler<HTMLElement>;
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
  description,
  className = "",
  children,
  footer,
  headerActions,
  closeButton,
  onBackdropClick,
  onContentClick,
  onContentKeyDown,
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
  const measuredBody =
    animateSize || bodyKey !== undefined || estimatedBodySize !== undefined;

  return (
    <Modal
      {...props}
      isDismissable={onBackdropClick ? false : props.isDismissable}
      backdrop="transparent"
      placement="center"
      scrollBehavior="inside"
      hideCloseButton
      motionProps={{
        variants,
        initial: false,
        onClick: onBackdropClick
          ? (event) => {
              // Only clicks that land on this backdrop dismiss this dialog.
              if (event.target === event.currentTarget) onBackdropClick();
            }
          : undefined,
      }}
      classNames={{
        wrapper: "ui-dialog__viewport",
        base: `${surface} modal_container ${variant} ui-dialog ${className}`,
        header: "ui-dialog__title",
        body: "container__body container-scroll-pad ui-dialog__body custom-scrollbar scrollbar-inline-start",
        footer: "container__footer ui-dialog__footer ui-button-row",
      }}
    >
      <ModalContent
        dir={lang === "fa" ? "rtl" : "ltr"}
        lang={lang}
        data-motion-surface
        data-estimated-size={estimatedBodySize ? "true" : undefined}
        data-measured-body={measuredBody || undefined}
        style={dialogTimingStyle}
        onClick={onContentClick}
        onKeyDown={onContentKeyDown}
        className={`ui-surface-enter${headerNavigationRef ? " ui-dialog--with-navigation" : ""}`}
      >
        {(onClose) => (
          <>
            <div className="container__header ui-dialog__header">
              <div className="ui-dialog__heading" data-reveal-face>
                <ModalHeader>
                  <h2>{title}</h2>
                </ModalHeader>
                {description && (
                  <p className="ui-dialog__description">{description}</p>
                )}
              </div>
              {headerActions && (
                <div className="ui-dialog__actions ui-button-row">
                  {headerActions}
                </div>
              )}
              {closeButton === undefined ? (
                <CloseButton
                  size="var(--control-height)"
                  inset
                  className="ui-dialog__close"
                  aria-label={lang === "fa" ? "بستن" : "Close"}
                  onClick={onClose}
                />
              ) : (
                closeButton && closeButton(onClose)
              )}
              {headerNavigationRef && (
                <div
                  className="ui-dialog__navigation"
                  ref={headerNavigationRef}
                />
              )}
            </div>
            <DialogBody
              resize={animateSize}
              reveal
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
