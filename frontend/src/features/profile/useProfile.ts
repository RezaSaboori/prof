import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, post } from "@/lib/api";
import { useResource } from "@/lib/useResource";
import { emptyProfile, type Profile } from "./types";
export function useProfile() {
  const [value, setValue] = useState<Profile>(emptyProfile),
    [saved, setSaved] = useState<Profile>(emptyProfile),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const status = useResource<{ original_resume_status: number }>(
      "/dashboard/api/resume-status/",
      5000,
    ),
    controller = useRef<AbortController>(),
    lock = useRef(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const load = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setError("");
    try {
      const personal = await api<Partial<Profile>>(
        "/dashboard/api/user-info/personal/",
        { signal: request.signal },
      );
      if (!request.signal.aborted && !dirtyRef.current) {
        setValue((v) => ({ ...v, ...personal }));
        setSaved((v) => ({ ...v, ...personal }));
      }
      const data = await api<Partial<Profile>>("/dashboard/api/user-info/", {
        signal: request.signal,
      });
      const profile = {
        ...emptyProfile,
        ...Object.fromEntries(
          Object.keys(emptyProfile).map((key) => [
            key,
            data[key as keyof Profile] ?? emptyProfile[key as keyof Profile],
          ]),
        ),
      } as Profile;
      if (!request.signal.aborted && !dirtyRef.current) {
        setValue(profile);
        setSaved(profile);
        setLoaded(true);
      }
    } catch (e) {
      if (!request.signal.aborted) setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);
  const lastStatus = useRef<number>();
  useEffect(() => {
    const next = status.data?.original_resume_status;
    if (
      next === 3 &&
      lastStatus.current !== undefined &&
      lastStatus.current !== 3 &&
      !dirty
    )
      void load();
    lastStatus.current = next;
  }, [status.data, dirty, load]);
  const save = async () => {
    if (lock.current || !loaded) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    let profileSaved = false;
    try {
      await post("/dashboard/api/user-info/save/", value);
      profileSaved = true;
      setSaved(value);
      if (status.data?.original_resume_status === 3)
        await post("/dashboard/api/resume-status/set/", {
          original_resume_status: 4,
        });
      const result = await post<{ success: boolean }>(
        "/dashboard/webhook/information-confirmed/",
        {},
      );
      if (!result.success)
        throw new Error(
          "Your information was saved, but processing could not be confirmed. Contact support before resubmitting.",
        );
      setNotice("Your information has been saved.");
      void status.reload();
    } catch (e) {
      setError(
        (profileSaved
          ? "Your information was saved, but follow-up processing could not be confirmed. Contact support before resubmitting. "
          : "") + errorMessage(e),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return {
    value,
    setValue,
    saved,
    loaded,
    error,
    busy,
    notice,
    dirty,
    save,
    load,
    status,
  };
}
