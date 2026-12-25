import { describe, it, expect } from 'vitest';
import { parseResumeText } from '../src/shared/resume';
import { extractJob, matchJob, detectSkills } from '../src/content/job';
import { emptyProfile, completion, mergeProfile } from '../src/shared/profile';
import { zipSync, strToU8 } from 'fflate';
import { extractText } from '../src/options/extract';

const RESUME = `Asha Rao
Ghaziabad, India | asha.rao@example.com | +91 98765 43210
linkedin.com/in/asharao | github.com/asharao
Senior Java Developer with 6+ years of experience building backend systems.

Technical Skills
Languages: Java, Kotlin, SQL
Frameworks: Spring Boot, Hibernate
Tools: Docker, Kafka, AWS

Work Experience
Senior Software Engineer at Acme Technologies   Jan 2021 - Present
• Built payment microservices on Kafka
Software Engineer, Beta Systems   Jun 2018 - Dec 2020
• Maintained REST APIs

Education
B.Tech in Computer Science
Delhi Technological University, 2014 - 2018  CGPA: 8.4`;

describe('resume parser', () => {
  const r = parseResumeText(RESUME);
  it('contact details', () => { expect(r.personal.email).toBe('asha.rao@example.com'); expect(r.personal.phone).toBe('9876543210'); expect(r.personal.phoneCountryCode).toBe('+91'); expect(r.personal.firstName).toBe('Asha'); expect(r.personal.lastName).toBe('Rao'); expect(r.personal.linkedin).toContain('linkedin.com/in/asharao'); expect(r.personal.github).toContain('github.com/asharao'); });
  it('skills and experience years', () => { expect(r.professional.skills).toEqual(expect.arrayContaining(['Java', 'Spring Boot', 'Kafka', 'AWS'])); expect(r.professional.yearsExperience).toBe('6'); });
  it('employment and education', () => { expect(r.employment.length).toBe(2); expect(r.employment[0].company).toContain('Acme'); expect(r.employment[0].endDate.toLowerCase()).toBe('present'); expect(r.education[0].degree.toLowerCase()).toContain('b.tech'); expect(r.education[0].university).toContain('Technological University'); expect(r.education[0].gpa).toBe('8.4'); });
  it('does not invent data from empty text', () => { const e = parseResumeText(''); expect(e.personal.email).toBeUndefined(); expect(e.employment).toEqual([]); expect(e.professional.skills).toEqual([]); });
  it('extracts text from a DOCX', async () => {
    const xml = '<w:document><w:body><w:p><w:r><w:t>Asha Rao</w:t></w:r></w:p><w:p><w:r><w:t>Java &amp; Kafka</w:t></w:r></w:p></w:body></w:document>';
    const zip = zipSync({ 'word/document.xml': strToU8(xml) }); const file = new File([zip], 'cv.docx');
    (file as any).arrayBuffer = async () => zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength);
    expect((await extractText(file)).trim().split('\n')).toEqual(['Asha Rao', 'Java & Kafka']);
  });
});

describe('job description analysis and matching', () => {
  it('reads JSON-LD JobPosting', () => {
    document.head.innerHTML = `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title: 'Senior Java Developer', hiringOrganization: { name: 'ABC Technologies' }, jobLocation: { address: { addressLocality: 'Noida', addressCountry: 'IN' } }, description: '<p>5+ years of experience. Java, Spring Boot, Kafka, AWS, SQL, Docker required.</p>' })}</script>`;
    const j = extractJob(document)!; expect(j.title).toBe('Senior Java Developer'); expect(j.company).toBe('ABC Technologies'); expect(j.skills).toEqual(expect.arrayContaining(['Java', 'Spring Boot', 'Kafka', 'AWS', 'SQL', 'Docker'])); expect(j.experience).toMatch(/5/);
    const p = emptyProfile(); p.professional.skills = ['java', 'Spring Boot', 'kafka', 'AWS', 'Docker']; p.professional.yearsExperience = '6';
    const m = matchJob(j, p); expect(m.matched).toHaveLength(5); expect(m.missing).toEqual(['SQL']); expect(m.score).toBeGreaterThanOrEqual(80); document.head.innerHTML = '';
  });
  it('skill detection avoids partial words', () => { expect(detectSkills('We use Javascript and Gopher')).toEqual(['JavaScript']); });
  it('returns null on non-job pages', () => { document.body.innerHTML = '<h1>Hello</h1><p>Welcome</p>'; expect(extractJob(document)).toBeNull(); });
});

describe('profile model', () => {
  it('completion grows with data and merge keeps new defaults', () => { const p = emptyProfile(); expect(completion(p)).toBeLessThan(10); p.personal.firstName = 'A'; p.personal.lastName = 'B'; p.personal.email = 'a@b.c'; expect(completion(p)).toBeGreaterThan(10); const m = mergeProfile({ personal: { firstName: 'Z' } } as any); expect(m.personal.firstName).toBe('Z'); expect(m.preferences.salaryCurrency).toBe('INR'); });
});
