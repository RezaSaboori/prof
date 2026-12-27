import { useId, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { ExpandableInput } from "./inputs/ExpandableInput";
import { useReducedMotionPreference } from "./motion/useReducedMotionPreference";
import "./TagInput.css";

function tagWithLineBreaks(tag: string) {
  return tag.replaceAll("/n", "\n").replaceAll("\\n", "\n").trim();
}

function TagChip({
  label,
  inputId,
  disabled,
  delay,
  onRemove,
}: {
  label: string;
  inputId: string;
  disabled?: boolean;
  delay: number;
  onRemove: () => void;
}) {
  const present = useIsPresent();
  const reduced = useReducedMotionPreference();
  const chip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = chip.current;
    if (!element) return;
    if (!present) transferTagFocus(element, inputId);
    element.inert = !present;
  }, [present, inputId]);
  const hidden = { "--tag-reveal": 0 };
  return (
    <motion.div
      ref={chip}
      className="ui-tags__chip blue-glass"
      data-reduced-motion={reduced || undefined}
      initial={hidden}
      animate={{
        "--tag-reveal": 1,
        transition: { duration: reduced ? 0.08 : 0.18, delay },
      }}
      exit={{ ...hidden, transition: { duration: 0.12 } }}
      aria-hidden={!present || undefined}
    >
      <span className="ui-tags__label" data-reveal-face>
        {label}
      </span>
      <button
        type="button"
        className="ui-tags__remove"
        disabled={disabled || !present}
        aria-label={`Remove ${label}`}
        onClick={() => {
          if (chip.current) transferTagFocus(chip.current, inputId);
          onRemove();
        }}
      >
        <span aria-hidden="true">×</span>
      </button>
    </motion.div>
  );
}

function transferTagFocus(element: HTMLElement, inputId: string) {
  if (!element.contains(document.activeElement)) return;
  const neighbor = [element.nextElementSibling, element.previousElementSibling]
    .map((item) => item?.querySelector<HTMLButtonElement>("button:enabled"))
    .find((button) => button && !button.closest("[inert]"));
  (neighbor ?? document.getElementById(inputId))?.focus({
    preventScroll: true,
  });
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
  const previous = useRef(value);
  const reduced = useReducedMotionPreference();
  const added = value.filter((tag) => !previous.current.includes(tag));
  useLayoutEffect(() => {
    previous.current = value;
  }, [value]);

  const add = () => {
    if (!draftTag) return;
    if (!value.some((saved) => tagWithLineBreaks(saved) === draftTag))
      onChange([...new Set([...value, draftTag])]);
    setDraft("");
  };

  return (
    <div className="ui-tags ui-tags--expandable">
      <div
        className="ui-tags__list custom-scrollbar container-scroll-pad"
        role="group"
        aria-label="Added tags"
      >
        <AnimatePresence initial={false}>
          {value.map((tag) => (
            <TagChip
              key={tag}
              label={tagWithLineBreaks(tag)}
              inputId={inputId}
              disabled={disabled}
              delay={
                reduced
                  ? 0
                  : Math.min(6, Math.max(0, added.indexOf(tag))) * 0.065
              }
              onRemove={() => onChange(value.filter((saved) => saved !== tag))}
            />
          ))}
        </AnimatePresence>
      </div>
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
