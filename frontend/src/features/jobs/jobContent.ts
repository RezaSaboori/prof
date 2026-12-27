import type { Job } from "./types";

const companyFields = {
  core_values: "Company Core Values",
  core_mission: "Company Core Mission",
  culture_tone: "Company Culture Tone",
  recent_news_or_focus: "Recent News or Focus",
};

export function researchText(job: Job, field: string) {
  const value = job.company_research_content?.[field];
  return typeof value === "string" ? value.trim() : "";
}

export function companySections(job: Job) {
  return Object.entries(companyFields)
    .map(([field, title]) => ({ title, text: researchText(job, field) }))
    .filter(({ text }) => text);
}

export function jobMarkdown(text = "") {
  return text
    .replace(/\r\n?/g, "\n")
    .trim()
    .replace(/(^|[ \t]+)\*(?=[ \t]+\S)/gm, (_match, prefix) =>
      prefix ? "\n*" : "*",
    );
}

export function safeJobUrl(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}
