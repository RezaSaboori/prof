export interface Education {
  degree: string;
  major: string;
  institution: string;
  start_year: string | null;
  end_year: string | null;
  gpa: string;
  honors: string;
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
  name: string;
  phone: string;
  linkedin: string;
  website: string;
  location: string;
  skills: string[];
  education: Education[];
  certifications: Certification[];
  experience: Experience[];
}
export const emptyProfile: Profile = {
  name: "",
  phone: "",
  linkedin: "",
  website: "",
  location: "",
  skills: [],
  education: [],
  certifications: [],
  experience: [],
};
