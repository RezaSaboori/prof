import { GlassButton, type GlassButtonProps } from "../GlassButton";
import "../inputs.css";

type InputSendButtonProps = Omit<
  GlassButtonProps,
  "children" | "aria-label" | "isIconOnly" | "inset"
> & {
  label: string;
  showLabel?: boolean;
};

export function InputSendButton({
  label,
  showLabel,
  className = "",
  color = "success",
  ...props
}: InputSendButtonProps) {
  return (
    <GlassButton
      {...props}
      className={`ui-input-send ${className}`}
      aria-label={label}
      color={color}
      isIconOnly={!showLabel}
      inset
    >
      {showLabel ? (
        label
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 19V5m-6 6 6-6 6 6" />
        </svg>
      )}
    </GlassButton>
  );
}
