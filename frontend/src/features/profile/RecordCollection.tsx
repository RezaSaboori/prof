import { useLayoutEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { Field } from "@/components/ui/Field";
import { SingleLineInput } from "@/components/ui/inputs/SingleLineInput";
import { SelectInput } from "@/components/ui/inputs/SelectInput";
import { TagInput } from "@/components/ui/TagInput";
import { GlassButton } from "@/components/ui/GlassButton";
import { GlassCard } from "@/components/ui/GlassCard";
import { ProfileSection } from "./ProfileSection";
import { useMotionVariants } from "@/components/ui/motion/useMotionVariants";

function RecordSlot({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  const variants = useMotionVariants("surface");
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.inert = !present;
  }, [present]);
  return (
    <motion.div
      ref={ref}
      variants={variants}
      initial="exit"
      animate="enter"
      exit="exit"
      aria-hidden={!present || undefined}
    >
      {children}
    </motion.div>
  );
}
type RecordField = {
  key: string;
  label: string;
} & (
  | { type: "tags"; addLabel: string }
  | { type?: "date" | "number" | "degree" | "year" | "graduation" }
);
const latestYear = new Date().getFullYear() + 10;
const years = Array.from({ length: latestYear - 1899 }, (_, i) => {
  const year = String(latestYear - i);
  return { label: year, value: year };
});
const graduationOptions = [
  { label: "Unspecified", value: "unset" },
  { label: "Graduated", value: "yes" },
  { label: "Not graduated", value: "no" },
];
export function RecordCollection<T extends object>({
  heading,
  records,
  fields,
  create,
  onChange,
  disabled,
  label,
  changes,
}: {
  heading: string;
  records: T[];
  fields: RecordField[];
  create: () => T;
  onChange: (records: T[]) => void;
  disabled?: boolean;
  label: string;
  changes?: ReactNode;
}) {
  const keys = useRef<string[]>([]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const revealAddedRecord = useRef(false);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const header = body?.previousElementSibling;
    const footer = body?.nextElementSibling;
    if (!body || !header || !footer) return;

    const measure = () => {
      const slotHeight =
        header.getBoundingClientRect().height +
        footer.getBoundingClientRect().height;
      body.style.setProperty(
        "--profile-section-slot-height",
        `${slotHeight}px`,
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(footer);
    measure();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (revealAddedRecord.current && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
      revealAddedRecord.current = false;
    }
  }, [records.length]);
  while (keys.current.length < records.length)
    keys.current.push(crypto.randomUUID());
  keys.current.length = records.length;
  return (
    <ProfileSection
      heading={heading}
      bodyRef={bodyRef}
      changes={changes}
      footer={
        <GlassButton
          isDisabled={disabled}
          onPress={() => {
            revealAddedRecord.current = true;
            onChange([...records, create()]);
          }}
        >
          Add {label}
        </GlassButton>
      }
    >
      <div className="ui-stack profile-records">
        <AnimatePresence initial={false}>
          {records.map((record, index) => (
            <RecordSlot key={keys.current[index]}>
              <GlassCard
                variant="container_compact_3xl"
                className="profile-record"
                bodyProps={{
                  className:
                    "profile-scroll-body container-scroll-pad custom-scrollbar",
                  role: "region",
                  "aria-label": `${heading} record ${index + 1} fields`,
                  tabIndex: 0,
                }}
                footer={
                  <GlassButton
                    color="danger"
                    isDisabled={disabled}
                    aria-label={`Remove ${label} ${index + 1}`}
                    onPress={(event) => {
                      if (document.activeElement === event.target)
                        bodyRef.current?.focus({ preventScroll: true });
                      keys.current.splice(index, 1);
                      onChange(records.filter((_, i) => i !== index));
                    }}
                  >
                    Remove
                  </GlassButton>
                }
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
                            addLabel={field.addLabel}
                            disabled={disabled}
                            value={
                              Array.isArray(value)
                                ? value
                                : typeof value === "string" && value
                                  ? [value]
                                  : []
                            }
                            onChange={update}
                          />
                        ) : field.type === "year" ? (
                          <SelectInput
                            disabled={disabled}
                            options={[
                              { label: "Unspecified", value: "unset" },
                              ...(value &&
                              !years.some((year) => year.value === value)
                                ? [
                                    {
                                      label: String(value),
                                      value: String(value),
                                    },
                                  ]
                                : []),
                              ...years,
                            ]}
                            value={String(value ?? "unset")}
                            onChange={(year) =>
                              update(year === "unset" ? null : year)
                            }
                          />
                        ) : field.type === "graduation" ? (
                          <SelectInput
                            disabled={disabled}
                            options={graduationOptions}
                            value={
                              value == null ? "unset" : value ? "yes" : "no"
                            }
                            onChange={(status) =>
                              update(
                                status === "unset" ? null : status === "yes",
                              )
                            }
                          />
                        ) : field.type === "degree" ? (
                          <SelectInput
                            disabled={disabled}
                            options={Array.from(
                              new Set([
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
                                ...(value ? [String(value)] : []),
                              ]),
                            ).map((s) => ({ label: s, value: s }))}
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
              </GlassCard>
            </RecordSlot>
          ))}
        </AnimatePresence>
      </div>
    </ProfileSection>
  );
}
