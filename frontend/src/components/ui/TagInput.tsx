import { useId, useState, type KeyboardEvent } from "react";
import { ExpandableInput } from "./inputs/ExpandableInput";
import { InputSendButton } from "./inputs/InputSendButton";
import { SingleLineInput } from "./inputs/SingleLineInput";
import { GlassButton } from "./GlassButton";
import "./TagInput.css";

function tagWithLineBreaks(tag: string) {
  return tag.replaceAll("/n", "\n").replaceAll("\\n", "\n").trim();
}

export function TagInput({
  value,
  onChange,
  id,
  disabled,
  addLabel,
  expandable = false,
  placeholder = "Type and press Enter",
  "aria-describedby": describedBy,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  id?: string;
  disabled?: boolean;
  addLabel?: string;
  expandable?: boolean;
  placeholder?: string;
  "aria-describedby"?: string;
}) {
  const [draft, setDraft] = useState("");
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const draftTag = expandable ? tagWithLineBreaks(draft) : draft.trim();
  const add = () => {
    const tags = expandable
      ? [draftTag].filter(Boolean)
      : draft
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean);
    if (!tags.length) return;
    if (
      !expandable ||
      !value.some((saved) => tagWithLineBreaks(saved) === draftTag)
    )
      onChange([...new Set([...value, ...tags])]);
    setDraft("");
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "," || event.key === "Enter") {
      event.preventDefault();
      add();
    }
  };
  const fieldProps = {
    id: inputId,
    "aria-describedby": describedBy,
    disabled,
    value: draft,
    placeholder,
    onKeyDown: handleKeyDown,
  };
  const addButton = addLabel ? (
    <InputSendButton
      label={addLabel ?? "Add"}
      showLabel={!addLabel}
      color="neutral"
      isDisabled={disabled || !draftTag}
      type="button"
      onPress={add}
    />
  ) : (
    <GlassButton type="button" isDisabled={disabled || !draftTag} onPress={add}>
      Add
    </GlassButton>
  );
  return (
    <div className={`ui-tags${expandable ? " ui-tags--expandable" : ""}`}>
      {(!expandable || value.length > 0) && (
        <div
          className={`ui-tags__list${expandable ? " custom-scrollbar container-scroll-pad" : ""}`}
          role={expandable ? "group" : undefined}
          aria-label={expandable ? "Added tags" : undefined}
        >
          {value.map((tag) => {
            const label = expandable ? tagWithLineBreaks(tag) : tag;
            return (
              <GlassButton
                key={tag}
                className={expandable ? "ui-tags__chip" : undefined}
                density={expandable ? "micro" : "compact"}
                inset={expandable || undefined}
                isDisabled={disabled}
                aria-label={`Remove ${label}`}
                onPress={() => onChange(value.filter((v) => v !== tag))}
              >
                {expandable ? (
                  <>
                    <span>{label}</span>
                    <span aria-hidden="true">×</span>
                  </>
                ) : (
                  `${tag} ×`
                )}
              </GlassButton>
            );
          })}
        </div>
      )}
      {expandable ? (
        <ExpandableInput
          id={inputId}
          aria-describedby={describedBy}
          disabled={disabled}
          value={draft}
          placeholder={placeholder}
          inputName="tag input"
          submitLabel={addLabel ?? "Add"}
          showSubmitLabel={!addLabel}
          onChange={(event) => setDraft(event.target.value)}
          onSubmitValue={add}
        />
      ) : (
        <div className="ui-inline">
          <SingleLineInput
            {...fieldProps}
            onChange={(event) => setDraft(event.target.value)}
            trailingAction={
              addLabel && (
                <span className="ui-input-action-slot">{addButton}</span>
              )
            }
          />
          {!addLabel && addButton}
        </div>
      )}
    </div>
  );
}
