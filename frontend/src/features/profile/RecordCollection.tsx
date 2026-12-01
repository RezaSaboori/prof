import { useRef } from "react";
import { Surface } from "@/components/ui/Surface";
import { Field } from "@/components/ui/Field";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { SelectInput } from "@/components/ui/inputs/SelectInput";
import { TagInput } from "@/components/ui/TagInput";
import { GlassButton } from "@/components/ui/GlassButton";
interface RecordField {
  key: string;
  label: string;
  type?: "tags" | "date" | "number" | "degree";
}
export function RecordCollection<T extends object>({
  records,
  fields,
  create,
  onChange,
  disabled,
  label,
}: {
  records: T[];
  fields: RecordField[];
  create: () => T;
  onChange: (records: T[]) => void;
  disabled?: boolean;
  label: string;
}) {
  const keys = useRef<string[]>([]);
  while (keys.current.length < records.length)
    keys.current.push(crypto.randomUUID());
  keys.current.length = records.length;
  return (
    <div className="ui-stack">
      {records.map((record, index) => (
        <Surface
          as="div"
          key={keys.current[index]}
          variant="container_standard_xl"
          className="profile-record"
        >
          <div className="profile-fields">
            {fields.map((field) => {
              const value = record[field.key as keyof T];
              const update = (v: unknown) =>
                onChange(
                  records.map((row, i) =>
                    i === index ? { ...row, [field.key]: v } : row,
                  ),
                );
              return (
                <Field label={field.label} key={field.key}>
                  {field.type === "tags" ? (
                    <TagInput
                      disabled={disabled}
                      value={Array.isArray(value) ? value : []}
                      onChange={update}
                    />
                  ) : field.type === "degree" ? (
                    <SelectInput
                      disabled={disabled}
                      options={[
                        "High School",
                        "Associate",
                        "BSc",
                        "BA",
                        "MSc",
                        "MA",
                        "MBA",
                        "PhD",
                        "MD",
                        "Other",
                      ].map((s) => ({ label: s, value: s }))}
                      value={String(value ?? "")}
                      onChange={update}
                    />
                  ) : (
                    <SingleLineInput
                      disabled={disabled}
                      type={field.type || "text"}
                      value={String(value ?? "")}
                      onChange={(e) => update(e.target.value)}
                    />
                  )}
                </Field>
              );
            })}
          </div>
          <GlassButton
            color="danger"
            isDisabled={disabled}
            aria-label={`Remove ${label} ${index + 1}`}
            onPress={() => {
              keys.current.splice(index, 1);
              onChange(records.filter((_, i) => i !== index));
            }}
          >
            Remove
          </GlassButton>
        </Surface>
      ))}
      <GlassButton
        isDisabled={disabled}
        onPress={() => onChange([...records, create()])}
      >
        Add {label}
      </GlassButton>
    </div>
  );
}
