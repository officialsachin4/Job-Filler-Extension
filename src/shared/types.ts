// Shared data model used by every part of the extension.
export type FieldKind = 'text' | 'textarea' | 'select' | 'radio' | 'checkboxGroup' | 'checkbox' | 'choice' | 'combobox' | 'date' | 'file';
export type Band = 'high' | 'review' | 'unknown';
export type Tri = boolean | null; // null = "not answered / ask me"

/** Every text clue we can collect about one form control. */
export interface Signals {
  name: string; id: string; label: string; placeholder: string; aria: string;
  autocomplete: string; type: string; attrs: string; nearby: string; section: string; options: string[];
}
export interface FieldInfo {
  uid: string; kind: FieldKind; el: HTMLElement; members: HTMLElement[];
  signals: Signals; options: string[]; displayLabel: string;
}
export interface Mapping {
  key: string; confidence: number; reasons: string[];
  source: 'rule' | 'synonym' | 'semantic' | 'ai' | 'none';
  meta?: { skill?: string; qaIndex?: number };
}
export interface Resolved {
  text: string;
  kind: 'text' | 'bool' | 'days' | 'number' | 'list';
  bool?: boolean; days?: number; num?: number; list?: string[]; alts?: string[];
}

export interface Job { company: string; title: string; startDate: string; endDate: string; location: string; description: string; responsibilities: string; technologies: string }
export interface Edu { degree: string; university: string; fieldOfStudy: string; startYear: string; graduationYear: string; gpa: string }
export interface QA { q: string; a: string }

export interface Profile {
  personal: { firstName: string; middleName: string; lastName: string; fullName: string; preferredName: string; email: string;
    phoneCountryCode: string; phone: string; dob: string; gender: string; currentLocation: string; city: string; state: string;
    country: string; postalCode: string; address: string; linkedin: string; github: string; portfolio: string; website: string };
  professional: { currentTitle: string; currentCompany: string; yearsExperience: string; skills: string[]; primarySkills: string[];
    secondarySkills: string[]; languages: string[]; frameworks: string[]; databases: string[]; cloud: string[]; tools: string[];
    certifications: string[]; skillYears: string; degree: string; university: string; graduationYear: string; gpa: string };
  employment: Job[];
  education: Edu[];
  preferences: { currentSalary: string; expectedSalary: string; salaryCurrency: string; noticePeriodDays: string; servingNotice: Tri;
    lastWorkingDay: string; offerInHand: Tri; preferredLocations: string[]; workMode: string; relocate: Tri; employmentType: string;
    needsSponsorship: Tri; workAuthorized: Tri; howDidYouHear: string };
  answers: { whyCompany: string; whyRole: string; whyHire: string; aboutYou: string };
  qa: QA[];
  coverLetter: { text: string; templates: QA[]; active: number }; // templates: q = name, a = body; active: -1 = default text
  consentPhrases: string[];
  resume: { name: string; mime: string; size: number } | null;
}

export type AIProviderId = 'none' | 'openai' | 'anthropic' | 'gemini' | 'ollama';
export interface Settings {
  enabled: boolean; confirmBeforeFill: boolean; autoFillHigh: boolean; showConfidence: boolean;
  localOnly: boolean; aiProvider: AIProviderId; aiModel: string; ollamaUrl: string;
  history: boolean; showJobMatch: boolean; alwaysOn: boolean;
}

export interface JobInfo { title: string; company: string; location: string; skills: string[]; experience: string }
export interface MatchInfo { matched: string[]; missing: string[]; score: number; years: string }
export interface ReportItem { label: string; key: string; conf: number; status: 'filled' | 'review' | 'unknown' | 'failed' | 'high'; note?: string }
export interface Report {
  cmd: string; url: string; isTop: boolean; detected: number; high: number; review: number; unknown: number;
  filled: number; failed: number; formDetected: boolean; items: ReportItem[]; job?: JobInfo; match?: MatchInfo;
  frames: { same: number; cross: number };
}
