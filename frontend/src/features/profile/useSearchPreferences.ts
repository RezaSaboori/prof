import { useEffect, useRef, useState } from "react";
import { api, errorMessage, post } from "@/lib/api";
const empty = {
  work_style: [],
  blocked_industries: [],
  blocked_companies: [],
  blocked_titles: [],
  blocked_details: [],
} satisfies Record<string, string[]>;
type PreferencesData = Record<keyof typeof empty, string[]>;
export type PreferenceKey = keyof PreferencesData;
const keys = Object.keys(empty) as PreferenceKey[];

export function useSearchPreferences(isOpen: boolean) {
  const [value, setValue] = useState<PreferencesData>(empty),
    [saved, setSaved] = useState<PreferencesData>(),
    [pending, setPending] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const saving = useRef<Promise<unknown>>();
  const settled = useRef(false);
  const [loaded, setLoaded] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isOpen && settled.current) return;
    setPending(true);
    setError("");
    setLoaded(false);
    const controller = new AbortController();
    const load = async () => {
      try {
        // A quick reopen must read the result of an in-flight save.
        await saving.current?.catch(() => undefined);
        if (controller.signal.aborted) return;
        const data = await api<Partial<PreferencesData>>(
          "/dashboard/api/user-info/?scope=search-preferences",
          {
            signal: controller.signal,
          },
        );
        if (controller.signal.aborted) return;
        const result: PreferencesData = { ...empty };
        keys.forEach((key) => {
          const tags = data[key];
          result[key] = Array.isArray(tags)
            ? tags.filter((tag) => typeof tag === "string" && tag.trim())
            : [];
        });
        setValue(result);
        setSaved(result);
        setLoaded(true);
      } catch (error) {
        if (!controller.signal.aborted) setError(errorMessage(error));
      } finally {
        if (!controller.signal.aborted) {
          settled.current = true;
          setPending(false);
        }
      }
    };
    void load();
    return () => controller.abort();
  }, [isOpen, attempt]);
  const dirty =
    saved !== undefined && JSON.stringify(saved) !== JSON.stringify(value);
  const save = async () => {
    if (saving.current || !loaded || !dirty) return;
    setBusy(true);
    setError("");
    try {
      saving.current = post("/dashboard/api/user-info/save/", value);
      await saving.current;
      setSaved(value);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      saving.current = undefined;
      setBusy(false);
    }
  };
  return {
    value,
    pending,
    loaded,
    error,
    busy,
    dirty,
    savedCount:
      saved && keys.reduce((count, key) => count + saved[key].length, 0),
    save,
    setTags: (key: PreferenceKey, tags: string[]) =>
      setValue((previous) => ({ ...previous, [key]: tags })),
    undo: () => setValue(saved ?? empty),
    retry: () => setAttempt((previous) => previous + 1),
  };
}
