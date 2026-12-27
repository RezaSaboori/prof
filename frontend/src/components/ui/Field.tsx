import { cloneElement, useId, type ReactElement } from "react";
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactElement;
}) {
  const id = useId();
  return (
    <div className="ui-field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": hint || error ? `${id}-hint` : undefined,
      })}
      {(hint || error) && (
        <small id={`${id}-hint`} role={error ? "alert" : undefined}>
          {error || hint}
        </small>
      )}
    </div>
  );
}
