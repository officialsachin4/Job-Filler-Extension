// Turns a taxonomy key + the user's profile into the concrete value for one specific field.
import type { FieldInfo, Profile, Resolved } from '../shared/types';
import { fullName } from '../shared/profile';
import { norm } from '../shared/text';
import type { Mapping } from '../shared/types';

const T = (text: string, extra: Partial<Resolved> = {}): Resolved | null => (text ? { text, kind: 'text', ...extra } : null);
const B = (v: boolean | null): Resolved | null => (v === null || v === undefined ? null : { text: v ? 'Yes' : 'No', kind: 'bool', bool: v });
const num = (s: string): number | undefined => { const n = parseFloat(s); return Number.isFinite(n) ? n : undefined; };
const uniq = (a: string[]) => Array.from(new Set(a.map((x) => x.trim()).filter(Boolean)));

export function formatDate(iso: string, f: FieldInfo): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return iso;
  if (f.signals.type === 'date') return iso;
  const hint = (f.el.getAttribute('placeholder') || '') + ' ' + f.signals.label;
  if (/dd\s*[/.-]\s*mm/i.test(hint)) return `${m[3]}/${m[2]}/${m[1]}`;
  if (/mm\s*[/.-]\s*dd/i.test(hint)) return `${m[2]}/${m[3]}/${m[1]}`;
  return iso;
}
const hasCountrySelector = (f: FieldInfo): boolean => {
  const el = f.el; if (el.closest('.iti,.intl-tel-input,[class*=phone-input],[class*=country-code]')) return true;
  for (let n: HTMLElement | null = el.parentElement, i = 0; n && i < 2; n = n.parentElement, i++)
    if (n.querySelector('select,[class*=flag],[class*=dial],[class*=country],[role=combobox],[aria-haspopup=listbox]') && n.querySelector('select,[class*=flag],[class*=dial],[class*=country],[role=combobox],[aria-haspopup=listbox]') !== el) return true;
  return false;
};

export function resolveValue(m: Mapping, f: FieldInfo, p: Profile): Resolved | null {
  const { personal: a, professional: pro, preferences: pr } = p; const label = f.signals.label + ' ' + f.signals.aria;
  switch (m.key) {
    case 'FIRST_NAME': return T(a.firstName || fullName(p).split(' ')[0] || '');
    case 'MIDDLE_NAME': return T(a.middleName);
    case 'LAST_NAME': return T(a.lastName || fullName(p).split(' ').slice(1).join(' '));
    case 'FULL_NAME': return T(fullName(p));
    case 'PREFERRED_NAME': return T(a.preferredName || a.firstName);
    case 'EMAIL': return T(a.email);
    case 'PHONE': {
      const national = a.phone.replace(/[^\d]/g, ''); if (!national) return null;
      const code = a.phoneCountryCode.trim();
      if (!hasCountrySelector(f) && (f.el.getAttribute('placeholder') || '').trim().startsWith('+') && code) return T(code + national);
      return T(national);
    }
    case 'PHONE_COUNTRY_CODE': { const c = a.phoneCountryCode.trim(); return c ? T(c, { alts: [c, c.replace('+', ''), a.country] }) : null; }
    case 'PHONE_TYPE': return T('Mobile', { alts: ['Mobile', 'Cell'] });
    case 'DOB': return T(a.dob ? formatDate(a.dob, f) : '');
    case 'GENDER': return T(a.gender);
    case 'ADDRESS': return T(a.address);
    case 'CURRENT_LOCATION': return T(a.currentLocation || [a.city, a.state].filter(Boolean).join(', '), { alts: [a.city] });
    case 'CITY': return T(a.city || a.currentLocation.split(',')[0].trim());
    case 'STATE': return T(a.state);
    case 'COUNTRY': return T(a.country);
    case 'POSTAL_CODE': return T(a.postalCode);
    case 'LINKEDIN': return T(a.linkedin);
    case 'GITHUB': return T(a.github);
    case 'PORTFOLIO': return T(a.portfolio || a.website);
    case 'WEBSITE': return T(a.website || a.portfolio);
    case 'CURRENT_COMPANY': return T(pro.currentCompany);
    case 'CURRENT_TITLE': return T(pro.currentTitle);
    case 'TOTAL_EXPERIENCE': return T(pro.yearsExperience, { kind: 'number', num: num(pro.yearsExperience) });
    case 'SKILLS': { const list = uniq([...pro.primarySkills, ...pro.skills, ...pro.secondarySkills]); return list.length ? { text: list.join(', '), kind: 'list', list: list.slice(0, 15) } : null; }
    case 'CERTIFICATIONS': return T(pro.certifications.join(', '));
    case 'DEGREE': return T(pro.degree || p.education[0]?.degree || '');
    case 'UNIVERSITY': return T(pro.university || p.education[0]?.university || '');
    case 'FIELD_OF_STUDY': return T(p.education[0]?.fieldOfStudy || '');
    case 'GRADUATION_YEAR': return T(pro.graduationYear || p.education[0]?.graduationYear || '', { kind: 'number', num: num(pro.graduationYear) });
    case 'GPA': return T(pro.gpa || p.education[0]?.gpa || '');
    case 'CURRENT_SALARY': return T(pr.currentSalary, { kind: 'number', num: num(pr.currentSalary) });
    case 'EXPECTED_SALARY': return T(pr.expectedSalary, { kind: 'number', num: num(pr.expectedSalary) });
    case 'CURRENCY': return T(pr.salaryCurrency);
    case 'NOTICE_PERIOD': case 'JOINING_TIME': {
      const d = num(pr.noticePeriodDays); if (d === undefined) return null; const l = norm(label + ' ' + f.signals.placeholder);
      const unit = /week/.test(l) ? 'week' : /month/.test(l) ? 'month' : /day/.test(l) ? 'day' : '';
      const n = unit === 'week' ? Math.ceil(d / 7) : unit === 'month' ? Math.ceil(d / 30) : d;
      return { text: unit ? String(n) : `${d} days`, kind: 'days', days: d, num: n };
    }
    case 'SERVING_NOTICE': return B(pr.servingNotice);
    case 'LAST_WORKING_DAY': return T(pr.lastWorkingDay ? formatDate(pr.lastWorkingDay, f) : '');
    case 'OFFER_IN_HAND': return B(pr.offerInHand);
    case 'PREFERRED_LOCATION': return T(pr.preferredLocations[0] || '', { alts: pr.preferredLocations });
    case 'WORK_MODE': return T(pr.workMode);
    case 'EMPLOYMENT_TYPE': return T(pr.employmentType);
    case 'WORK_AUTHORIZATION': return B(pr.workAuthorized);
    case 'SPONSORSHIP': return B(pr.needsSponsorship);
    case 'RELOCATION': return B(pr.relocate);
    case 'REFERRAL_SOURCE': return T(pr.howDidYouHear);
    case 'WHY_COMPANY': return T(p.answers.whyCompany);
    case 'WHY_ROLE': return T(p.answers.whyRole);
    case 'WHY_HIRE': return T(p.answers.whyHire);
    case 'ABOUT_YOU': return T(p.answers.aboutYou);
    case 'COVER_LETTER': { if (f.kind === 'file') return null; const t = p.coverLetter.templates[p.coverLetter.active]; return T(t?.a || p.coverLetter.text); }
    case 'SKILL_EXPERIENCE': {
      const skill = (m.meta?.skill || '').toLowerCase(); if (!skill) return null;
      for (const part of pro.skillYears.split(/[\n,;]+/)) { const [k, v] = part.split(/[=:]/); if (k && v && (k.trim().toLowerCase() === skill || skill.includes(k.trim().toLowerCase()))) return T(v.trim(), { kind: 'number', num: num(v) }); }
      return null; // never invent an experience figure
    }
    case 'CUSTOM_QA': return m.meta?.qaIndex !== undefined ? T(p.qa[m.meta.qaIndex]?.a || '') : null;
    default: return null; // DEMOGRAPHIC, OFFERED_SALARY, REFERRAL_EMAIL, UNKNOWN … are never guessed
  }
}

/** Explains why a mapped field has no value (shown in the review list). */
export function missingNote(key: string): string {
  if (key === 'DEMOGRAPHIC') return 'Personal choice — answer manually';
  if (key === 'CONSENT') return 'Requires your confirmation';
  if (['OFFERED_SALARY', 'REFERRAL_EMAIL'].includes(key)) return 'Not stored in profile';
  return 'Missing in your profile';
}
