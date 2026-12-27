import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { InputShell } from "./InputShell";

export const MessageInput = forwardRef<
  HTMLTextAreaElement,
  ComponentPropsWithoutRef<"textarea"> & { trailingAction?: ReactNode }
>(function MessageInput({ className = "", trailingAction, ...props }, ref) {
  return (
    <InputShell grow trailingAction={trailingAction}>
      <textarea
        {...props}
        ref={ref}
        className={`ui-input-field ui-input-field--textarea ${className}`}
      />
    </InputShell>
  );
});
