// Heuristic resume parser. Pure functions (no browser APIs) so it is unit-tested. Results are always shown to the user for review —
// the extension never saves parsed data silently and never invents anything that is not in the text.
import type { Job, Edu } from './types';
import { emptyJob, emptyEdu } from './profile';

export interface ParsedResume {
  personal: { firstName?: string; lastName?: string; fullName?: string; email?: string; phone?: string; phoneCountryCode?: string; linkedin?: string; github?: string; website?: string };
  professional: { skills: string[]; yearsExperience?: string; currentTitle?: string; currentCompany?: string; degree?: string; university?: string; graduationYear?: string };
  employment: Job[]; education: Edu[];
}
const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE = `(?:${MON}\\s+\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4})`;
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to)\\s*(${DATE}|present|current|till date|now|ongoing)`, 'i');
const HEAD = /^(work\s+)?(experience|employment|work history|professional experience|education|academic|projects?|certifications?|skills?|technical skills|summary|profile|achievements|awards|languages|interests)\b/i;
const CODES = ['971', '91', '44', '61', '65', '49', '1'];

export function parseResumeText(raw: string): ParsedResume {
  const lines = raw.replace(/\r/g, '').split('\n').map((l) => l.replace(/[\u2022•▪●◦]/g, '•').trim());
  const nonEmpty = lines.filter(Boolean); const out: ParsedResume = { personal: {}, professional: { skills: [] }, employment: [], education: [] };
  const whole = raw;

  out.personal.email = whole.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0];
  out.personal.linkedin = whole.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_\-%]+\/?/i)?.[0];
  out.personal.github = whole.match(/(?:https?:\/\/)?github\.com\/[A-Za-z0-9_\-]+/i)?.[0];
  out.personal.website = whole.match(/https?:\/\/(?!(?:www\.)?(?:linkedin|github)\.)[^\s)]+/i)?.[0];
  for (const m of whole.matchAll(/(\+?\d[\d\s().-]{8,17}\d)/g)) {
    const digits = m[1].replace(/\D/g, ''); if (digits.length < 10 || digits.length > 13 || /^(19|20)\d{2}/.test(digits)) continue;
    const plus = m[1].trim().startsWith('+'); let code = '', national = digits;
    if (plus || digits.length > 10) { const c = CODES.find((x) => digits.startsWith(x) && digits.length - x.length >= 9); if (c) { code = '+' + c; national = digits.slice(c.length); } }
    out.personal.phone = national; if (code) out.personal.phoneCountryCode = code; break;
  }
  const nameLine = nonEmpty.slice(0, 6).find((l) => /^[A-Za-z][A-Za-z.'\- ]{3,40}$/.test(l) && l.split(' ').length >= 2 && l.split(' ').length <= 4 && !/resume|curriculum|vitae|summary|profile|engineer|developer|manager|analyst|objective/i.test(l));
  if (nameLine) { const p = nameLine.replace(/\s+/g, ' ').split(' '); out.personal.fullName = nameLine; out.personal.firstName = p[0]; out.personal.lastName = p.slice(1).join(' '); }

  // Skills section
  const si = lines.findIndex((l) => /^(technical\s+|key\s+|core\s+)?skills?\b/i.test(l) && l.length < 60 || /^technical skills?\b/i.test(l));
  if (si >= 0) {
    const skills = new Set<string>(); let n = 0;
    for (let i = si; i < lines.length && n < 25; i++, n++) {
      let l = lines[i]; if (i > si && HEAD.test(l) && !l.includes(':') && !/skills/i.test(l)) break; if (i === si) l = l.replace(/^(technical\s+|key\s+|core\s+)?skills?\s*[:\-]?/i, '');
      if (l.includes(':')) l = l.slice(l.indexOf(':') + 1);
      l.split(/[,|•;/]+/).map((s) => s.trim().replace(/^[-–]\s*/, '')).filter((s) => s.length >= 2 && s.length <= 30 && !/^\d+$/.test(s)).forEach((s) => skills.add(s));
    }
    out.professional.skills = Array.from(skills).slice(0, 60);
  }

  // Employment (lines with a date range outside the education section)
  const ei = lines.findIndex((l) => /^(education|academic)/i.test(l));
  const jobs: Job[] = [];
  lines.forEach((l, i) => {
    if (ei >= 0 && i >= ei && !/^(work|experience)/i.test(lines.slice(ei, i + 1).find((x) => HEAD.test(x) && !/^education|academic/i.test(x)) || '')) return;
    const m = l.match(RANGE); if (!m) return;
    const head = l.replace(RANGE, '').replace(/[|,–—\-\s]+$/g, '').replace(/^[|,–—\-\s]+/g, '').trim();
    const prev = [lines[i - 1], lines[i - 2]].find((x) => x && !HEAD.test(x) && !RANGE.test(x) && !x.startsWith('•')) || '';
    const text = head || prev; const j = emptyJob(); j.startDate = m[1]; j.endDate = m[2];
    const at = text.split(/\s+(?:at|@)\s+|\s+[|–—-]\s+|,\s+/); j.title = (at[0] || '').trim(); j.company = (at[1] || (head && prev ? prev : '')).trim();
    const desc: string[] = []; for (let k = i + 1; k < lines.length && desc.length < 10; k++) { if (RANGE.test(lines[k]) || HEAD.test(lines[k])) break; if (lines[k]) desc.push(lines[k].replace(/^•\s*/, '')); }
    j.description = desc.join('\n'); if (j.title || j.company) jobs.push(j);
  });
  out.employment = jobs.slice(0, 8);
  if (jobs[0]) { out.professional.currentTitle = jobs[0].title; out.professional.currentCompany = jobs[0].company; }

  // Experience years
  const yrs = whole.match(/(\d{1,2}(?:\.\d)?)\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:professional\s+|total\s+|relevant\s+|hands-on\s+)?experience/i)?.[1];
  if (yrs) out.professional.yearsExperience = yrs;
  else if (jobs.length) { const ys = jobs.map((j) => +(j.startDate.match(/\d{4}/)?.[0] || 0)).filter(Boolean); if (ys.length) out.professional.yearsExperience = String(Math.max(0, new Date().getFullYear() - Math.min(...ys))); }

  // Education
  const DEG = /\b(b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|b\.?c\.?a|bachelor[a-z' ]*|m\.?\s?tech|m\.?\s?sc|m\.?c\.?a|mba|master[a-z' ]*|ph\.?d|diploma|b\.?\s?com|m\.?\s?com)\b/i;
  const UNI = /(university|institute|college|school|iit|nit|iiit)/i;
  const edus: Edu[] = [];
  lines.forEach((l, i) => {
    if (!DEG.test(l) || l.length > 140 || (ei >= 0 && i < ei - 2 && jobs.length > 0 && RANGE.test(l) === false && !UNI.test(lines.slice(i, i + 3).join(' ')))) return;
    const win = lines.slice(Math.max(0, i - 1), i + 3); const e = emptyEdu();
    e.degree = l.match(DEG)![0].trim(); const uni = win.find((x) => UNI.test(x)); e.university = (uni || '').replace(/[,|–—-]?\s*(?:19|20)\d{2}.*$/, '').trim().slice(0, 100);
    const yr = win.join(' ').match(/(?:19|20)\d{2}(?!.*(?:19|20)\d{2})/); e.graduationYear = yr?.[0] || '';
    const g = win.join(' ').match(/(?:cgpa|gpa)\s*[:\-]?\s*(\d(?:\.\d{1,2})?)/i); e.gpa = g?.[1] || '';
    if (!edus.some((x) => x.degree.toLowerCase() === e.degree.toLowerCase() && x.university === e.university)) edus.push(e);
  });
  out.education = edus.slice(0, 4);
  if (edus[0]) { out.professional.degree = edus[0].degree; out.professional.university = edus[0].university; out.professional.graduationYear = edus[0].graduationYear; }
  return out;
}
