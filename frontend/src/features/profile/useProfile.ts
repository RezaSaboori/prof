import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage, post } from "@/lib/api";
import { useToast } from "@/components/ui/motion/useToast";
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
export interface ProfileActionResult {
  section: ProfileSectionKey;
  kind: "save" | "confirm";
  hadHistory: boolean;
  startedAt: number;
}

function sectionValues(profile: Profile, section: ProfileSectionKey) {
  return Object.fromEntries(
    sectionFields[section].map((key) => [key, profile[key]]),
  ) as Partial<Profile>;
}

export function useProfile(resume: ResumeOnboarding) {
  const toast = useToast();
  const [value, setValue] = useState<Profile>(emptyProfile),
    [saved, setSaved] = useState<Profile>(emptyProfile),
    [loaded, setLoaded] = useState(false),
    [loadFailed, setLoadFailed] = useState(false),
    [busy, setBusy] = useState(false),
    [results, setResults] = useState<
      Partial<Record<ProfileSectionKey, ProfileActionResult>>
    >({}),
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
  const load = useCallback(
    async (forReview = false) => {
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
        if (!request.signal.aborted) {
          setLoadFailed(true);
          toast({
            tone: "error",
            message:
              "Your profile couldn’t be loaded. Please refresh to try again.",
          });
        }
      }
    },
    [toast],
  );
  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);
  const resumeProcessing = isResumeProcessing(resume.resource.data);
  useEffect(() => {
    if (needsConfirmation && !analysisLoaded) void load(true);
    if (!needsConfirmation) setAnalysisLoaded(false);
  }, [needsConfirmation, analysisLoaded, load]);
  const sectionDirty = (section: ProfileSectionKey) =>
    JSON.stringify(sectionValues(value, section)) !==
    JSON.stringify(sectionValues(saved, section));
  const canConfirm = (section: ProfileSectionKey) =>
    needsConfirmation &&
    analysisLoaded &&
    !resume.resource.data?.reviewed_sections?.includes(section);

  const clearResult = useCallback((result: ProfileActionResult) => {
    setResults((current) =>
      current[result.section] === result
        ? { ...current, [result.section]: undefined }
        : current,
    );
  }, []);

  const clearUndo = (section: ProfileSectionKey) => {
    setUndone((current) => ({ ...current, [section]: undefined }));
  };

  const update = (section: ProfileSectionKey, fields: Partial<Profile>) => {
    setValue((current) => ({ ...current, ...fields }));
    clearUndo(section);
    const result = results[section];
    if (result) clearResult(result);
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
      (confirm
        ? sectionDirty(section) || (!undone[section] && !canConfirm(section))
        : !sectionDirty(section))
    )
      return false;
    const result: ProfileActionResult = {
      section,
      kind: confirm ? "confirm" : "save",
      hadHistory: !confirm || Boolean(undone[section]),
      startedAt: performance.now(),
    };
    setActiveSave(section);
    if (confirm && !canConfirm(section)) {
      if (needsConfirmation && !analysisLoaded) return false;
      clearUndo(section);
      setResults((current) => ({ ...current, [section]: result }));
      return true;
    }
    lock.current = true;
    setBusy(true);
    try {
      const { education_from_table, education } = value;
      const fields =
        section === "education" ? {} : sectionValues(value, section);
      const educationChanged =
        section === "education" && sectionDirty("education");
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
      const response = await post<{
        education?: Education[];
        reviewed_sections?: string[];
        resume_confirmation?: boolean;
        review_error?: string;
      }>(
        "/dashboard/api/user-info/save/",
        confirm
          ? { confirm_resume_section: section }
          : needsConfirmation
            ? { ...payload, review_section: section }
            : payload,
      );
      const committed = sectionValues(value, section);
      const updated = response.education
        ? {
            ...committed,
            education: response.education,
            education_from_table: true,
          }
        : committed;
      setValue((current) => ({ ...current, ...updated }));
      setSaved((current) => ({ ...current, ...updated }));
      clearUndo(section);
      const status = resume.resource.data;
      if (status && response.reviewed_sections) {
        resume.resource.replace({
          ...status,
          reviewed_sections: response.reviewed_sections,
          resume_confirmation:
            response.resume_confirmation ?? status.resume_confirmation,
        });
      }
      if (response.review_error)
        toast({ tone: "warning", message: response.review_error });
      setResults((current) => ({ ...current, [section]: result }));
      if (response.resume_confirmation) void resume.resource.reload();
      return true;
    } catch (e) {
      const message =
        e instanceof ApiError && e.data.code === "education_save_unavailable"
          ? "Education saving is temporarily unavailable. Your edits are still on this page."
          : e instanceof ApiError && e.status >= 500
            ? confirm
              ? "We couldn’t verify the confirmation. Please try again."
              : "We couldn’t verify the save. Your edits are still on this page."
            : errorMessage(e);
      toast({ tone: "error", message });
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return {
    canConfirm,
    resumeProcessing,
    value,
    update,
    sectionDirty,
    undone,
    toggleUndo,
    activeSave,
    loaded,
    loadFailed,
    busy,
    results,
    clearResult,
    dirty,
    save,
    discard: () => {
      setValue(saved);
      setUndone({});
    },
  };
}
