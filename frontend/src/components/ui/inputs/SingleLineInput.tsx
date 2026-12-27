import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { InputShell } from "./InputShell";

export const SingleLineInput = forwardRef<
  HTMLInputElement,
  ComponentPropsWithoutRef<"input"> & { trailingAction?: ReactNode }
>(function SingleLineInput({ className = "", trailingAction, ...props }, ref) {
  return (
    <InputShell trailingAction={trailingAction}>
      <input {...props} ref={ref} className={`ui-input-field ${className}`} />
    </InputShell>
  );
});
