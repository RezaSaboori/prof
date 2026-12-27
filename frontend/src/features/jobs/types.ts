export interface Job {
  id: number | string;
  title: string;
  company: string;
  location?: string;
  link?: string;
  salary?: string;
  score?: number;
  paid: number;
  is_available: boolean;
  date_posted_display?: string;
  date_posted_sort?: string;
  applicants_display?: string;
  qualifications_title?: string;
  qualifications_text?: string;
  score_analysis?: string;
  company_research_content?: Record<string, unknown>;
  resume?: string;
  cover_letter?: string;
}
export type DocumentField = "resume" | "cover_letter";
export interface Revision {
  id: string | number;
  content: string;
  version: number;
  instruction?: string;
  metadata?: { status?: string };
}
export interface DocumentState {
  job_id: string | number;
  field: DocumentField;
  saved_value: string;
  saved_revision_id: string | number | null;
  latest_revision_id: string | number | null;
  open_revision_id: string | number | null;
  latest_status: string;
  processing: boolean;
  latest_dismissed: boolean;
  revision_error?: string;
  revision_error_revision_id?: string | number;
  revisions: Revision[];
}
