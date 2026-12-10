import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { safeJobUrl } from "./jobContent";

export function useCompanyLogo(link?: string) {
  const [logo, setLogo] = useState<{ link: string; url: string }>();
  useEffect(() => {
    if (!link) return;
    const controller = new AbortController();
    const deadline = Date.now() + 60_000;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const response = await api<{ status?: string; url: string }>(
          `/dashboard/api/company-logo/?link=${encodeURIComponent(link)}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        const url = safeJobUrl(response.url);
        if (url) setLogo({ link, url });
        else if (response.status === "pending" && Date.now() < deadline)
          timer = setTimeout(load, 2500);
      } catch {
        // The company initial remains available if logo lookup fails.
      }
    };
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [link]);
  return logo?.link === link ? logo?.url : undefined;
}
