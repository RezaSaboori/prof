import { useState } from "react";
import { SingleLineInput } from "./inputs/SingleLineInput";
import { GlassButton } from "./GlassButton";
export function TagInput({
  value,
  onChange,
  id,
  disabled,
  "aria-describedby": describedBy,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  id?: string;
  disabled?: boolean;
  "aria-describedby"?: string;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const tags = draft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (tags.length) {
      onChange([...new Set([...value, ...tags])]);
      setDraft("");
    }
  };
  return (
    <div className="ui-tags">
      <div className="ui-tags__list">
        {value.map((tag) => (
          <GlassButton
            key={tag}
            density="compact"
            isDisabled={disabled}
            aria-label={`Remove ${tag}`}
            onPress={() => onChange(value.filter((v) => v !== tag))}
          >
            {tag} ×
          </GlassButton>
        ))}
      </div>
      <div className="ui-inline">
        <SingleLineInput
          id={id}
          aria-describedby={describedBy}
          disabled={disabled}
          value={draft}
          placeholder="Type and press Enter"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              !e.nativeEvent.isComposing &&
              (e.key === "Enter" || e.key === ",")
            ) {
              e.preventDefault();
              add();
            }
          }}
        />
        <GlassButton
          isDisabled={disabled || !draft.trim()}
          type="button"
          onPress={add}
        >
          Add
        </GlassButton>
      </div>
    </div>
  );
}
