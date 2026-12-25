import type { Profile, Settings, Job, Edu } from './types';

export const emptyJob = (): Job => ({ company: '', title: '', startDate: '', endDate: '', location: '', description: '', responsibilities: '', technologies: '' });
export const emptyEdu = (): Edu => ({ degree: '', university: '', fieldOfStudy: '', startYear: '', graduationYear: '', gpa: '' });

export const emptyProfile = (): Profile => ({
  personal: { firstName: '', middleName: '', lastName: '', fullName: '', preferredName: '', email: '', phoneCountryCode: '+91', phone: '', dob: '', gender: '',
    currentLocation: '', city: '', state: '', country: '', postalCode: '', address: '', linkedin: '', github: '', portfolio: '', website: '' },
  professional: { currentTitle: '', currentCompany: '', yearsExperience: '', skills: [], primarySkills: [], secondarySkills: [], languages: [], frameworks: [],
    databases: [], cloud: [], tools: [], certifications: [], skillYears: '', degree: '', university: '', graduationYear: '', gpa: '' },
  employment: [], education: [],
  preferences: { currentSalary: '', expectedSalary: '', salaryCurrency: 'INR', noticePeriodDays: '', servingNotice: null, lastWorkingDay: '', offerInHand: null,
    preferredLocations: [], workMode: '', relocate: null, employmentType: '', needsSponsorship: null, workAuthorized: null, howDidYouHear: '' },
  answers: { whyCompany: '', whyRole: '', whyHire: '', aboutYou: '' },
  qa: [], coverLetter: { text: '', templates: [], active: -1 }, consentPhrases: [], resume: null
});

export const defaultSettings = (): Settings => ({
  enabled: true, confirmBeforeFill: true, autoFillHigh: false, showConfidence: true,
  localOnly: true, aiProvider: 'none', aiModel: '', ollamaUrl: 'http://localhost:11434', history: false, showJobMatch: true, alwaysOn: false
});

/** Deep-merge saved data over defaults so new schema fields never break old profiles. */
export function mergeProfile(saved: Partial<Profile> | undefined): Profile {
  const d = emptyProfile(); if (!saved) return d;
  const out: any = { ...d };
  for (const k of Object.keys(d) as (keyof Profile)[]) {
    const dv: any = d[k], sv: any = (saved as any)[k];
    out[k] = dv && typeof dv === 'object' && !Array.isArray(dv) && sv && typeof sv === 'object' ? { ...dv, ...sv } : sv ?? dv;
  }
  return out as Profile;
}

/** Fields that count towards "Profile completion". */
const REQUIRED: string[] = ['personal.firstName', 'personal.lastName', 'personal.email', 'personal.phone', 'personal.currentLocation', 'personal.country',
  'professional.currentTitle', 'professional.currentCompany', 'professional.yearsExperience', 'professional.skills',
  'preferences.currentSalary', 'preferences.expectedSalary', 'preferences.noticePeriodDays', 'preferences.workAuthorized', 'preferences.relocate',
  'personal.linkedin', 'education', 'employment', 'resume'];
export function completion(p: Profile): number {
  const get = (path: string): any => path.split('.').reduce((o: any, k) => (o ? o[k] : undefined), p);
  const filled = REQUIRED.filter((path) => { const v = get(path); return Array.isArray(v) ? v.length > 0 : v !== '' && v !== null && v !== undefined; }).length;
  return Math.round((filled / REQUIRED.length) * 100);
}
export const fullName = (p: Profile) => p.personal.fullName || [p.personal.firstName, p.personal.middleName, p.personal.lastName].filter(Boolean).join(' ');
