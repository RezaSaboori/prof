import { SingleLineInput } from "./inputs/SingleLineInput";
import { GlassButton } from "./GlassButton";
export function NumberStepper({
  value,
  onChange,
  disabled,
  layout = "horizontal",
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  layout?: "horizontal" | "arrows";
}) {
  return (
    <div
      className={`ui-stepper${layout === "arrows" ? " ui-stepper--arrows" : ""}`}
    >
      <GlassButton
        type="button"
        isIconOnly={layout === "arrows"}
        color={layout === "arrows" ? "success" : undefined}
        isDisabled={
          disabled || (layout === "arrows" ? value >= 2147483647 : value <= 1)
        }
        aria-label={
          layout === "arrows" ? "Increase job count" : "Decrease job count"
        }
        onPress={() =>
          onChange(
            layout === "arrows"
              ? Math.min(2147483647, value + 1)
              : Math.max(1, value - 1),
          )
        }
      >
        {layout === "arrows" ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m7 14 5-5 5 5" />
          </svg>
        ) : (
          "−"
        )}
      </GlassButton>
      <SingleLineInput
        type="number"
        min="1"
        max="2147483647"
        step="1"
        aria-label="Number of jobs"
        value={value || ""}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <GlassButton
        type="button"
        isIconOnly={layout === "arrows"}
        isDisabled={
          disabled || (layout === "arrows" ? value <= 1 : value >= 2147483647)
        }
        aria-label={
          layout === "arrows" ? "Decrease job count" : "Increase job count"
        }
        color={layout === "arrows" ? "warning" : "success"}
        onPress={() =>
          onChange(
            layout === "arrows"
              ? Math.max(1, value - 1)
              : Math.min(2147483647, value + 1),
          )
        }
      >
        {layout === "arrows" ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="m7 10 5 5 5-5" />
          </svg>
        ) : (
          "+"
        )}
      </GlassButton>
    </div>
  );
}
