import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from "react";
import { GlassButton, type GlassButtonProps } from "../GlassButton";
import { InputSendButton } from "./InputSendButton";
import { MessageInput } from "./MessageInput";
import { useAutosizeTextarea } from "./useAutosizeTextarea";
import "./ExpandableInput.css";

type ExpandableInputProps = Omit<
  ComponentPropsWithoutRef<"textarea">,
  "value" | "rows" | "className"
> & {
  value: string;
  submitLabel: string;
  inputName: string;
  onSubmitValue: () => void;
  busy?: boolean;
  submitDisabled?: boolean;
  busyColor?: GlassButtonProps["color"];
  showSubmitLabel?: boolean;
  onExpand?: () => void;
};

export function ExpandableInput({
  id,
  value,
  submitLabel,
  inputName,
  onSubmitValue,
  busy,
  submitDisabled,
  busyColor,
  showSubmitLabel,
  onExpand,
  disabled,
  readOnly,
  ...props
}: ExpandableInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const field = useRef<HTMLTextAreaElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const canSubmit = !disabled && !readOnly && !submitDisabled && Boolean(value.trim());
  const isExpanded = expanded && Boolean(value);
  const measure = useCallback(
    (input: HTMLTextAreaElement) => {
      if (!isExpanded)
        setCanExpand(input.scrollHeight > input.clientHeight + 1);
    },
    [isExpanded],
  );
  useAutosizeTextarea(field, value, true, measure);
  useLayoutEffect(() => {
    if (isExpanded)
      field.current?.parentElement?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
  }, [isExpanded]);

  return (
    <MessageInput
      {...props}
      id={inputId}
      value={value}
      disabled={disabled}
      readOnly={readOnly}
      ref={field}
      rows={1}
      className="ui-expandable-input ui-input-field--shell-focus custom-scrollbar"
      data-expanded={isExpanded}
      onChange={(event) => {
        if (!event.target.value) setExpanded(false);
        props.onChange?.(event);
      }}
      onKeyDown={(event) => {
        if (
          event.key !== "Enter" ||
          event.shiftKey ||
          event.nativeEvent.isComposing
        )
          return;
        event.preventDefault();
        if (canSubmit && !busy) onSubmitValue();
      }}
      trailingAction={
        <span className="ui-input-action-slot ui-expandable-input__actions">
          {(isExpanded ||
            canExpand ||
            (onExpand && readOnly && Boolean(value))) && (
            <GlassButton
              type="button"
              color="neutral"
              isIconOnly
              inset
              isDisabled={disabled}
              aria-label={`${isExpanded ? "Collapse" : "Expand"} ${inputName}`}
              aria-controls={onExpand ? undefined : inputId}
              aria-expanded={onExpand ? undefined : isExpanded}
              aria-haspopup={onExpand ? "dialog" : undefined}
              onPress={() => {
                if (onExpand) {
                  onExpand();
                  return;
                }
                setExpanded(!isExpanded);
                field.current?.focus({ preventScroll: true });
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path
                  d={
                    isExpanded
                      ? "M5 14H10V19M19 10H14V5"
                      : "M10 19H5V14M14 5H19V10"
                  }
                />
              </svg>
            </GlassButton>
          )}
          <InputSendButton
            label={submitLabel}
            showLabel={showSubmitLabel}
            color={busy ? busyColor : undefined}
            aria-busy={busy || undefined}
            className="ui-expandable-input__send"
            isDisabled={!canSubmit}
            isLoading={busy}
            type="button"
            onPress={() => {
              field.current?.focus({ preventScroll: true });
              onSubmitValue();
            }}
          />
        </span>
      }
    />
  );
}
