import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage, post } from "@/lib/api";
import { emptyProfile, type Education, type Profile } from "./types";
import {
  isResumeProcessing,
  type ResumeOnboarding,
} from "../dashboard/useResumeOnboarding";
const sectionFields = {
  personal: ["name", "phone", "linkedin", "email", "location"],
  education: ["education"],
  certifications: ["certifications"],
  experience: ["experience"],
  skills: ["skills"],
} satisfies Record<string, (keyof Profile)[]>;

export type ProfileSectionKey = keyof typeof sectionFields;

function sectionValues(profile: Profile, section: ProfileSectionKey) {
  return Object.fromEntries(
    sectionFields[section].map((key) => [key, profile[key]]),
  ) as Partial<Profile>;
}

export function useProfile(resume: ResumeOnboarding) {
  const [value, setValue] = useState<Profile>(emptyProfile),
    [saved, setSaved] = useState<Profile>(emptyProfile),
    [loaded, setLoaded] = useState(false),
    [loadFailed, setLoadFailed] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [activeSave, setActiveSave] = useState<ProfileSectionKey>("personal"),
    [undone, setUndone] = useState<
      Partial<Record<ProfileSectionKey, Partial<Profile>>>
    >({});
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
        setUndone({});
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
  const sectionDirty = (section: ProfileSectionKey) =>
    JSON.stringify(sectionValues(value, section)) !==
    JSON.stringify(sectionValues(saved, section));

  const confirmUndo = (section: ProfileSectionKey) => {
    setUndone((current) => ({ ...current, [section]: undefined }));
  };

  const update = (section: ProfileSectionKey, fields: Partial<Profile>) => {
    setValue((current) => ({ ...current, ...fields }));
    confirmUndo(section);
  };

  const toggleUndo = (section: ProfileSectionKey) => {
    if (undone[section]) {
      update(section, undone[section]);
    } else {
      setUndone((current) => ({
        ...current,
        [section]: sectionValues(value, section),
      }));
      setValue((current) => ({ ...current, ...sectionValues(saved, section) }));
    }
  };

  const save = async (section: ProfileSectionKey, confirm = false) => {
    if (
      lock.current ||
      !loaded ||
      resumeProcessing ||
      (confirm ? !needsConfirmation || !analysisLoaded : !sectionDirty(section))
    )
      return;
    lock.current = true;
    setBusy(true);
    setActiveSave(section);
    setError("");
    setNotice("");
    try {
      const { education_from_table, education, ...allFields } = value;
      const fields = confirm
        ? allFields
        : section === "education"
          ? {}
          : sectionValues(value, section);
      const educationChanged =
        (confirm || section === "education") && sectionDirty("education");
      const currentIds = new Set(education.map(({ id }) => id));
      const removedIds = education_from_table
        ? saved.education.flatMap(({ id }) =>
            id != null && !currentIds.has(id) ? [id] : [],
          )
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
        confirm ? { ...payload, confirm_resume: true } : payload,
      );
      const committed = confirm ? value : sectionValues(value, section);
      const updated = response.education
        ? {
            ...committed,
            education: response.education,
            education_from_table: true,
          }
        : committed;
      setValue((current) => ({ ...current, ...updated }));
      setSaved((current) => ({ ...current, ...updated }));
      if (confirm) setUndone({});
      setNotice(
        confirm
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
    update,
    sectionDirty,
    undone,
    confirmUndo,
    toggleUndo,
    activeSave,
    loaded,
    loadFailed,
    error,
    busy,
    notice,
    dirty,
    save,
  };
}
