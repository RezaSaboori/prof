export interface Education {
  id?: number;
  graduated?: boolean | null;
  degree: string;
  major: string;
  institution: string;
  start_year: string | null;
  end_year: string | null;
  gpa: string;
  honors: string | string[];
  activities: string[];
}
export interface Certification {
  certification_name: string;
  organization: string;
  date: string | null;
}
export interface Experience {
  job_title: string;
  company: string;
  start_date: string | null;
  end_date: string | null;
  bullets: string[];
}
export interface Profile {
  education_from_table: boolean;
  name: string;
  phone: string;
  linkedin: string;
  email: string;
  location: string;
  skills: string[];
  education: Education[];
  certifications: Certification[];
  experience: Experience[];
}
export const emptyProfile: Profile = {
  education_from_table: false,
  name: "",
  phone: "",
  linkedin: "",
  email: "",
  location: "",
  skills: [],
  education: [],
  certifications: [],
  experience: [],
};
