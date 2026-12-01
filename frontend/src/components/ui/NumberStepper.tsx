import { SingleLineInput } from "./inputs/SingleLineInput";
import { GlassButton } from "./GlassButton";
export function NumberStepper({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="ui-stepper">
      <GlassButton
        isDisabled={disabled || value <= 1}
        aria-label="Decrease job count"
        onPress={() => onChange(Math.max(1, value - 1))}
      >
        −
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
        isDisabled={disabled || value >= 2147483647}
        aria-label="Increase job count"
        color="success"
        onPress={() => onChange(value + 1)}
      >
        +
      </GlassButton>
    </div>
  );
}
