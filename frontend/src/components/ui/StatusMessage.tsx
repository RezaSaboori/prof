import type { ReactNode } from "react";
export function StatusMessage({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={`ui-status${error ? " ui-status--error" : ""}`}
      role={error ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
