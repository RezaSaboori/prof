import type { ReactNode } from "react";
import "../inputs.css";

export function InputShell({
  children,
  grow,
  trailingAction,
}: {
  children: ReactNode;
  grow?: boolean;
  trailingAction?: ReactNode;
}) {
  const classes =
    "ui-input-shell" +
    (grow ? " ui-input-shell--grow" : "") +
    (trailingAction ? " ui-input-shell--with-action" : "");

  return (
    <span className={classes}>
      {children}
      {trailingAction}
    </span>
  );
}
