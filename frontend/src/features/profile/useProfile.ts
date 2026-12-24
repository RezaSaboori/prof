import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, post } from "@/lib/api";
import { emptyProfile, type Education, type Profile } from "./types";
import {
  isResumeProcessing,
  type ResumeOnboarding,
} from "../dashboard/useResumeOnboarding";
export function useProfile(resume: ResumeOnboarding) {
  const [value, setValue] = useState<Profile>(emptyProfile),
    [saved, setSaved] = useState<Profile>(emptyProfile),
    [loaded, setLoaded] = useState(false),
    [loadFailed, setLoadFailed] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const controller = useRef<AbortController>(),
    lock = useRef(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const analysisReady = resume.resource.data?.resume_analysis;
  const needsConfirmation = Boolean(
    analysisReady && !resume.resource.data?.resume_confirmation,
  );
  const [analysisLoaded, setAnalysisLoaded] = useState(false);
  const load = useCallback(async (forReview = false) => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setLoadFailed(false);
    try {
      const personal = await api<Partial<Profile>>(
        "/dashboard/api/user-info/personal/",
        { signal: request.signal },
      );
      if (!request.signal.aborted && !dirtyRef.current && !forReview) {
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
      if (!request.signal.aborted && (forReview || !dirtyRef.current)) {
        const baseline = savedRef.current;
        setValue((current) =>
          forReview
            ? {
                ...profile,
                ...Object.fromEntries(
                  (Object.keys(baseline) as (keyof Profile)[])
                    .filter(
                      (key) =>
                        JSON.stringify(current[key]) !==
                        JSON.stringify(baseline[key]),
                    )
                    .map((key) => [key, current[key]]),
                ),
              }
            : profile,
        );
        setSaved(profile);
        setLoaded(true);
        if (forReview) setAnalysisLoaded(true);
      }
    } catch {
      if (!request.signal.aborted) setLoadFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);
  const resumeProcessing = isResumeProcessing(resume.resource.data);
  useEffect(() => {
    if (needsConfirmation && !analysisLoaded) void load(true);
  }, [needsConfirmation, analysisLoaded, load]);
  const save = async () => {
    if (lock.current || !loaded || (needsConfirmation && !analysisLoaded))
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { education_from_table, education, ...fields } = value;
      const educationChanged = JSON.stringify(education) !== JSON.stringify(saved.education);
      const currentIds = new Set(education.map(({ id }) => id));
      const removedIds = education_from_table
        ? saved.education.flatMap(({ id }) => id != null && !currentIds.has(id) ? [id] : [])
        : [];
      const payload = educationChanged
        ? {
            ...fields,
            education_records: education_from_table
              ? education
              : education.map((record) => ({ ...record, id: undefined })),
            removed_education_ids: removedIds,
          }
        : fields;
      const response = await post<{ education?: Education[] }>(
        "/dashboard/api/user-info/save/",
        needsConfirmation ? { ...payload, confirm_resume: true } : payload,
      );
      const updated = response.education
        ? { ...value, education: response.education, education_from_table: true }
        : value;
      setValue(updated);
      setSaved(updated);
      setNotice(
        needsConfirmation
          ? "Your information is confirmed."
          : "Your information has been saved.",
      );
      void resume.resource.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return {
    needsConfirmation,
    analysisLoaded,
    resumeProcessing,
    value,
    setValue,
    saved,
    loaded,
    loadFailed,
    error,
    busy,
    notice,
    dirty,
    save,
  };
}
