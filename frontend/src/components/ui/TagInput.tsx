import { useId, useState } from "react";
import { ExpandableInput } from "./inputs/ExpandableInput";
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
  placeholder = "Type and press Enter",
  "aria-label": inputLabel,
  "aria-describedby": describedBy,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  id?: string;
  disabled?: boolean;
  addLabel: string;
  placeholder?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
}) {
  const [draft, setDraft] = useState("");
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const draftTag = tagWithLineBreaks(draft);

  const add = () => {
    if (!draftTag) return;
    if (!value.some((saved) => tagWithLineBreaks(saved) === draftTag))
      onChange([...new Set([...value, draftTag])]);
    setDraft("");
  };

  return (
    <div className="ui-tags ui-tags--expandable">
      {value.length > 0 && (
        <div
          className="ui-tags__list custom-scrollbar container-scroll-pad"
          role="group"
          aria-label="Added tags"
        >
          {value.map((tag) => {
            const label = tagWithLineBreaks(tag);
            return (
              <GlassButton
                key={tag}
                className="ui-tags__chip"
                color="primary"
                density="micro"
                inset
                isDisabled={disabled}
                aria-label={`Remove ${label}`}
                onPress={() => onChange(value.filter((saved) => saved !== tag))}
              >
                <span>{label}</span>
                <span aria-hidden="true">×</span>
              </GlassButton>
            );
          })}
        </div>
      )}
      <ExpandableInput
        id={inputId}
        aria-label={inputLabel}
        aria-describedby={describedBy}
        disabled={disabled}
        value={draft}
        placeholder={placeholder}
        inputName="tag input"
        submitLabel={addLabel}
        submitDisabled={!draftTag}
        onChange={(event) => setDraft(event.target.value)}
        onSubmitValue={add}
      />
    </div>
  );
}
