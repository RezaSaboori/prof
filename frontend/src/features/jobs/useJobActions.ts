import { useRef, useState } from "react";
import { errorMessage, post } from "@/lib/api";
import type { JobAction } from "./JobCard";
import type { Job } from "./types";

export function useJobActions(
  reload: () => Promise<unknown>,
  updateJob: (id: Job["id"], paid: number) => void,
) {
  const running = useRef(new Set<Job["id"]>());
  const [pending, setPending] = useState<Partial<Record<Job["id"], JobAction>>>(
    {},
  );
  const [errors, setErrors] = useState<Partial<Record<Job["id"], string>>>({});

  const act = async (id: Job["id"], action: JobAction) => {
    if (running.current.has(id)) return;
    running.current.add(id);
    setPending((current) => ({ ...current, [id]: action }));
    setErrors((current) => ({ ...current, [id]: undefined }));
    try {
      await post(`/dashboard/api/jobs/${action}/`, { id });
      updateJob(id, action === "unlock" ? 1 : 2);
    } catch (error) {
      setErrors((current) => ({ ...current, [id]: errorMessage(error) }));
    } finally {
      running.current.delete(id);
      setPending((current) => ({ ...current, [id]: undefined }));
      if (!running.current.size) void reload();
    }
  };

  return { act, pending, errors };
}
