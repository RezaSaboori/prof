import { useEffect, useRef, useState } from "react";
import { api, errorMessage, post } from "@/lib/api";
import { Field } from "@/components/ui/Field";
import { TagInput } from "@/components/ui/TagInput";
import { StatefulGlassButton } from "@/components/ui/StatefulGlassButton";
import { GlassButton } from "@/components/ui/GlassButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusMessage } from "@/components/ui/StatusMessage";
const fields = {
  work_style: "Work Style",
  blocked_industries: "Blocked Industries",
  blocked_companies: "Blocked Companies",
  blocked_titles: "Blocked Titles",
  blocked_details: "Blocked Details",
};
type PreferencesData = Record<keyof typeof fields, string[]>;
const empty: PreferencesData = {
  work_style: [],
  blocked_industries: [],
  blocked_companies: [],
  blocked_titles: [],
  blocked_details: [],
};
export function Preferences() {
  const [value, setValue] = useState(empty),
    [saved, setSaved] = useState(empty),
    [pending, setPending] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  const [loaded, setLoaded] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setPending(true);
    setError("");
    const controller = new AbortController();
    api<Partial<PreferencesData>>("/dashboard/api/user-info/", {
      signal: controller.signal,
    })
      .then((data) => {
        const result = { ...empty };
        (Object.keys(fields) as (keyof PreferencesData)[]).forEach((key) => {
          result[key] = Array.isArray(data[key]) ? data[key]! : [];
        });
        setValue(result);
        setSaved(result);
        setLoaded(true);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
  }, [attempt]);
  const save = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await post("/dashboard/api/user-info/save/", value);
      setSaved(value);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (pending) return <Skeleton label="Loading preferences" />;
  if (!loaded)
    return (
      <div className="ui-stack">
        <StatusMessage error>{error}</StatusMessage>
        <GlassButton onPress={() => setAttempt((v) => v + 1)}>
          Retry preferences
        </GlassButton>
      </div>
    );
  return (
    <div className="ui-stack">
      {error && <StatusMessage error>{error}</StatusMessage>}
      {Object.entries(fields).map(([key, label]) => (
        <Field key={key} label={label}>
          <TagInput
            disabled={busy}
            value={value[key as keyof PreferencesData]}
            onChange={(tags) => setValue({ ...value, [key]: tags })}
          />
        </Field>
      ))}
      <div className="ui-button-row">
        <StatefulGlassButton
          state={
            busy
              ? "pending"
              : JSON.stringify(saved) === JSON.stringify(value)
                ? "saved"
                : "ready"
          }
          label={busy ? "Saving…" : "Save preferences"}
          color={busy ? "pending" : "primary"}
          busy={busy}
          disabled={pending || JSON.stringify(saved) === JSON.stringify(value)}
          onPress={save}
        />
        <GlassButton isDisabled={busy} onPress={() => setValue(saved)}>
          Undo changes
        </GlassButton>
      </div>
    </div>
  );
}
