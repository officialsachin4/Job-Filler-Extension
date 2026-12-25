import { describe, it, expect } from 'vitest';
import { mapRaw } from './helpers';
import { BAND_HIGH, BAND_REVIEW, bandOf, extractSkill } from '../src/content/mapper';

type Row = [string, Parameters<typeof mapRaw>[0], string, ('text' | 'select' | 'textarea' | 'file' | 'combobox' | 'checkbox')?];
const cases: Row[] = [
  // the three examples from the spec: id / name / aria-label
  ['id candidate_email + placeholder', { id: 'candidate_email', placeholder: 'Email address' }, 'EMAIL'],
  ['name emailAddress', { name: 'emailAddress' }, 'EMAIL'],
  ['aria-label Contact email', { aria: 'Contact email' }, 'EMAIL'],
  ['label Email*', { label: 'Email *' }, 'EMAIL'],
  ['type=email only', { type: 'email', name: 'x1' }, 'EMAIL'],
  ['autocomplete email', { autocomplete: 'email' }, 'EMAIL'],
  ['Mobile Phone', { label: 'Mobile Phone *' }, 'PHONE'],
  ['Phone Number', { label: 'Phone Number' }, 'PHONE'],
  ['tel type', { type: 'tel', name: 'f2' }, 'PHONE'],
  ['Contact Number', { label: 'Contact Number' }, 'PHONE'],
  ['First Name', { label: 'First Name' }, 'FIRST_NAME'],
  ['name first_name', { name: 'first_name' }, 'FIRST_NAME'],
  ['Given Name - Western Script', { label: 'Given Name - Western Script' }, 'FIRST_NAME'],
  ['autocomplete given-name', { autocomplete: 'given-name' }, 'FIRST_NAME'],
  ['Last Name', { label: 'Last Name *' }, 'LAST_NAME'],
  ['Family Name', { label: 'Family Name - Western Script' }, 'LAST_NAME'],
  ['Surname', { label: 'Surname' }, 'LAST_NAME'],
  ['Middle Name', { label: 'Middle Name' }, 'MIDDLE_NAME'],
  ['Full Name', { label: 'Full Name', placeholder: 'e.g. John Doe' }, 'FULL_NAME'],
  ['Name*', { label: 'Name*' }, 'FULL_NAME'],
  ['Preferred Name', { label: 'Preferred Name' }, 'PREFERRED_NAME'],
  ['Current Location', { label: 'Current Location*' }, 'CURRENT_LOCATION'],
  ['Preferred Location select', { label: 'Preferred Location' }, 'PREFERRED_LOCATION', 'select'],
  ['City', { label: 'City *', placeholder: 'City' }, 'CITY'],
  ['State select', { label: 'State *' }, 'STATE', 'select'],
  ['Country select', { label: 'Country*' }, 'COUNTRY', 'select'],
  ['country options', { label: 'Where', options: ['India', 'United States', 'Canada'] }, 'COUNTRY', 'select'],
  ['Zip Code', { label: 'Zip Code *' }, 'POSTAL_CODE'],
  ['PIN code', { label: 'PIN Code' }, 'POSTAL_CODE'],
  ['Address', { label: 'Address *', placeholder: 'Address' }, 'ADDRESS'],
  ['Email Address is not Address', { label: 'Email Address' }, 'EMAIL'],
  ['LinkedIn URL', { label: 'LinkedIn URL' }, 'LINKEDIN'],
  ['GitHub', { label: 'GitHub URL' }, 'GITHUB'],
  ['Portfolio', { label: 'Portfolio URL' }, 'PORTFOLIO'],
  ['Personal website', { label: 'Personal Website' }, 'WEBSITE'],
  ['Current Company', { label: 'Current Company *', placeholder: 'e.g. ABC Pvt. Ltd.' }, 'CURRENT_COMPANY'],
  ['Current Employer', { label: 'Current Employer' }, 'CURRENT_COMPANY'],
  ['Job Title', { label: 'Job Title *' }, 'CURRENT_TITLE'],
  ['Designation', { label: 'Current Designation' }, 'CURRENT_TITLE'],
  ['Experience (in years)', { label: 'Experience (in years) *', placeholder: 'e.g. 5' }, 'TOTAL_EXPERIENCE'],
  ['Experience select', { label: 'Experience' }, 'TOTAL_EXPERIENCE', 'select'],
  ['Total years of experience', { label: 'Total years of experience' }, 'TOTAL_EXPERIENCE'],
  ['Years in Current Profession', { label: 'Years in Current Profession' }, 'TOTAL_EXPERIENCE'],
  ['Primary Skills', { label: 'Primary Skills', placeholder: 'Type the skill and hit enter to add' }, 'SKILLS'],
  ['Skills tag input', { label: 'Skills', placeholder: 'Add new skill' }, 'SKILLS'],
  ['CTC alone', { label: 'CTC*' }, 'CURRENT_SALARY'],
  ['Current CTC Annually', { label: 'Current CTC Annually', placeholder: 'e.g. 600000' }, 'CURRENT_SALARY'],
  ["What's your current ctc?", { label: "What's your current ctc? *" }, 'CURRENT_SALARY'],
  ['Expected CTC Annually', { label: 'Expected CTC Annually' }, 'EXPECTED_SALARY'],
  ['Expected Pay', { label: 'Expected Pay', placeholder: 'Expected Pay' }, 'EXPECTED_SALARY'],
  ['Desired remuneration', { label: 'Desired remuneration' }, 'EXPECTED_SALARY'],
  ['Compensation Expectations (semantic)', { label: 'Compensation Expectations' }, 'EXPECTED_SALARY'],
  ['Salary Expectations', { label: 'What are your salary expectations?' }, 'EXPECTED_SALARY'],
  ['Offered CTC', { label: 'Offered CTC Annually' }, 'OFFERED_SALARY'],
  ['Notice Period', { label: 'Notice Period (in days)' }, 'NOTICE_PERIOD'],
  ['Mention your Notice Period', { label: 'Mention your Notice Period *' }, 'NOTICE_PERIOD'],
  ['Serving Notice Period', { label: 'Serving Notice Period' }, 'SERVING_NOTICE'],
  ['Yes/No notice period → serving', { label: 'Notice Period', options: ['Yes', 'No'] }, 'SERVING_NOTICE', 'select'],
  ['Last Working Day', { label: 'Last Working Day' }, 'LAST_WORKING_DAY'],
  ['Any Offer in Hand', { label: 'Any Offer in Hand' }, 'OFFER_IN_HAND'],
  ['Ready to Relocate', { label: 'Ready to Relocate' }, 'RELOCATION'],
  ['Willing to relocate', { label: 'Are you willing to relocate?' }, 'RELOCATION'],
  ['Earliest Joining (Weeks)', { label: 'Earliest Joining (Weeks)' }, 'JOINING_TIME'],
  ['Available To Join (in days)', { label: 'Available To Join (in days)' }, 'JOINING_TIME'],
  ['Authorized to work', { label: 'Are you legally authorized to work in the United States?' }, 'WORK_AUTHORIZATION', 'select'],
  ['Sponsorship', { label: 'Will you now or in the future require sponsorship for employment visa status?' }, 'SPONSORSHIP', 'select'],
  ['Gender select', { label: 'Gender *', options: ['Male', 'Female'] }, 'GENDER', 'select'],
  ['Date of birth', { label: 'Date of Birth' }, 'DOB'],
  ['Resume file', { label: 'Attach Resume *', type: 'file' }, 'RESUME', 'file'],
  ['Resume/CV file', { label: 'Resume/CV', type: 'file' }, 'RESUME', 'file'],
  ['Cover letter file', { label: 'Cover Letter', type: 'file' }, 'COVER_LETTER', 'file'],
  ['Additional Documents file', { label: 'Additional Documents', type: 'file' }, 'ADDITIONAL_DOCUMENT', 'file'],
  ['Why work here', { label: 'Why do you want to work here?' }, 'WHY_COMPANY', 'textarea'],
  ['Why this role', { label: 'Why are you interested in this role?' }, 'WHY_ROLE', 'textarea'],
  ['Why hire', { label: 'Why should we hire you?' }, 'WHY_HIRE', 'textarea'],
  ['Tell us about yourself', { label: 'Tell us about yourself' }, 'ABOUT_YOU', 'textarea'],
  ['How did you hear', { label: 'How Did You Hear About Us?*' }, 'REFERRAL_SOURCE'],
  ['Source (exact)', { label: 'Source' }, 'REFERRAL_SOURCE', 'select'],
  ['Referral email must not be EMAIL', { label: 'If source is Candidate Referral Program, please enter Referral employee email ID', placeholder: 'If source is Candidate Referral Program, please e' }, 'REFERRAL_EMAIL'],
  ['Phone Device Type', { label: 'Phone Device Type*' }, 'PHONE_TYPE', 'combobox'],
  ['Phone dropdown → country code', { label: 'Mobile Phone' }, 'PHONE_COUNTRY_CODE', 'select'],
  ['Veteran status never auto', { label: 'Veteran Status' }, 'DEMOGRAPHIC'],
  ['Consent checkbox', { label: 'I certify that all information provided is accurate and complete.' }, 'CONSENT', 'checkbox'],
  ['Job alerts checkbox', { label: 'Send me job alerts' }, 'CONSENT', 'checkbox'],
  ['Skill question', { label: 'Years of experience with Java' }, 'SKILL_EXPERIENCE'],
  ['Skill question 2', { label: 'How many years of experience do you have in Spring Boot?' }, 'SKILL_EXPERIENCE'],
  ['CGPA', { label: 'CGPA' }, 'GPA'],
  ['University', { label: 'University / College' }, 'UNIVERSITY'],
  ['Highest qualification', { label: 'Highest Qualification' }, 'DEGREE'],
  ['Graduation year', { label: 'Year of Graduation' }, 'GRADUATION_YEAR']
];

describe('field mapping (50+ cases)', () => {
  it('has at least 50 cases', () => expect(cases.length).toBeGreaterThanOrEqual(50));
  it.each(cases)('%s → %s', (_n, raw, expected, kind) => {
    const m = mapRaw(raw, (kind as any) || 'text');
    expect(m.key).toBe(expected);
    expect(m.confidence).toBeGreaterThanOrEqual(BAND_REVIEW);
  });
});

describe('confidence scoring', () => {
  it('multiple signals raise confidence', () => {
    const one = mapRaw({ label: 'Email' }).confidence; const three = mapRaw({ label: 'Email', name: 'email', placeholder: 'Email', type: 'email' }).confidence;
    expect(three).toBeGreaterThan(one); expect(three).toBeGreaterThanOrEqual(95); expect(three).toBeLessThanOrEqual(99);
  });
  it('bands follow the spec thresholds', () => { expect(bandOf(BAND_HIGH)).toBe('high'); expect(bandOf(89)).toBe('review'); expect(bandOf(BAND_REVIEW)).toBe('review'); expect(bandOf(69)).toBe('unknown'); });
  it('salary / legal answers are capped below auto-fill band', () => {
    expect(mapRaw({ label: 'Expected CTC', name: 'expected_ctc', placeholder: 'Expected CTC' }).confidence).toBeLessThanOrEqual(89);
    expect(mapRaw({ label: 'Are you authorized to work?' }, 'select').confidence).toBeLessThanOrEqual(89);
  });
  it('unknown labels are not mapped', () => { expect(mapRaw({ label: 'Favourite colour of your first pet' }).key).toBe('UNKNOWN'); expect(mapRaw({ label: 'Zzz' }).confidence).toBe(0); });
  it('semantic level handles paraphrases', () => { const m = mapRaw({ label: 'Remuneration expectations' }); expect(m.key).toBe('EXPECTED_SALARY'); });
  it('saved Q&A fuzzy matching', () => {
    const f = { label: 'Describe your greatest professional achievement' }; const m = mapRaw(f, 'textarea');
    expect(m.key).toBe('UNKNOWN');
  });
  it('extractSkill ignores generic experience questions', () => { expect(extractSkill('total years of experience')).toBeNull(); expect(extractSkill('years of experience with kafka')).toBe('kafka'); });
});
