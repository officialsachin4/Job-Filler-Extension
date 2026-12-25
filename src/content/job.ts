// Job-description analysis: JSON-LD JobPosting first, then headings/meta; keyword-based skill detection.
import type { JobInfo, MatchInfo, Profile } from '../shared/types';

const SKILLS = ['Java', 'Spring Boot', 'Hibernate', 'Kafka', 'RabbitMQ', 'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'Jenkins', 'CI/CD', 'Git', 'SQL', 'MySQL', 'PostgreSQL', 'MongoDB', 'Redis', 'Elasticsearch',
  'Microservices', 'REST', 'GraphQL', 'JavaScript', 'TypeScript', 'React', 'Angular', 'Vue', 'Node.js', 'Python', 'Django', 'Flask', 'Go', 'Golang', 'Rust', 'C++', 'C#', '.NET', 'Kotlin', 'Scala', 'PHP', 'Ruby', 'Rails', 'Swift',
  'Spark', 'Hadoop', 'Airflow', 'Snowflake', 'Machine Learning', 'TensorFlow', 'PyTorch', 'Linux', 'Selenium', 'JUnit', 'Maven', 'Gradle', 'Agile', 'Scrum', 'Jira', 'HTML', 'CSS', 'Tailwind', 'Next.js', 'Express', 'Salesforce', 'SAP', 'Power BI', 'Tableau', 'Excel'];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RX = SKILLS.map((s) => ({ s, rx: new RegExp(`(^|[^A-Za-z0-9+#.])${esc(s)}(?![A-Za-z0-9+#])`, s.length <= 3 ? '' : 'i') }));

export function detectSkills(text: string): string[] { return RX.filter(({ rx }) => rx.test(text)).map(({ s }) => s).slice(0, 25); }

export function extractJob(doc: Document): JobInfo | null {
  let title = '', company = '', location = '', body = '';
  doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      const walk = (n: any) => {
        if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== 'object') return;
        if (n['@graph']) walk(n['@graph']);
        if (String(n['@type']).includes('JobPosting')) {
          title ||= String(n.title || ''); company ||= String(n.hiringOrganization?.name || '');
          const loc = Array.isArray(n.jobLocation) ? n.jobLocation[0] : n.jobLocation; const ad = loc?.address;
          location ||= [ad?.addressLocality, ad?.addressRegion, ad?.addressCountry?.name || ad?.addressCountry].filter((x) => typeof x === 'string' && x).join(', ');
          body ||= String(n.description || '').replace(/<[^>]+>/g, ' ') + ' ' + String(n.skills || '') + ' ' + String(n.qualifications || '');
        }
      }; walk(JSON.parse(s.textContent || 'null'));
    } catch { /* malformed JSON-LD is ignored */ }
  });
  const meta = (p: string) => doc.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.getAttribute('content') || '';
  if (!title) title = doc.querySelector('h1')?.textContent?.trim() || meta('og:title') || '';
  if (!company) company = meta('og:site_name') || '';
  if (!body) { const main = doc.querySelector('[class*=description],[id*=description],article,main') || doc.body; body = (main?.textContent || '').slice(0, 30000); }
  const skills = detectSkills(body); const exp = body.match(/(\d{1,2})\s*(?:\+|-|to|–)?\s*(\d{1,2})?\s*\+?\s*years?[^.]{0,40}experience/i)?.[0] || '';
  if (!title || (skills.length === 0 && !exp)) return null;
  return { title: title.replace(/\s+/g, ' ').slice(0, 120), company: company.slice(0, 80), location, skills, experience: exp.replace(/\s+/g, ' ') };
}

export function matchJob(job: JobInfo, p: Profile): MatchInfo {
  const mine = new Set([...p.professional.skills, ...p.professional.primarySkills, ...p.professional.secondarySkills, ...p.professional.languages, ...p.professional.frameworks,
    ...p.professional.databases, ...p.professional.cloud, ...p.professional.tools].map((s) => s.trim().toLowerCase()));
  const matched = job.skills.filter((s) => mine.has(s.toLowerCase())); const missing = job.skills.filter((s) => !mine.has(s.toLowerCase()));
  const need = parseFloat(job.experience.match(/\d+/)?.[0] || '0'); const have = parseFloat(p.professional.yearsExperience || '0');
  const expScore = need ? Math.min(1, have / need) : 1;
  const skillScore = job.skills.length ? matched.length / job.skills.length : 0;
  return { matched, missing, years: p.professional.yearsExperience, score: Math.round((job.skills.length ? skillScore * 80 : 0) + expScore * (job.skills.length ? 20 : 100) * (job.skills.length ? 1 : 0.5)) };
}
