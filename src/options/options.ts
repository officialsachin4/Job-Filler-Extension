// Options page: profile wizard (schema-driven), resume import + review, answers, dashboard, settings.
import { getProfile, saveProfile, getSettings, saveSettings, getSecrets, saveSecrets, getHistory, deleteAll, getDocMeta, saveDoc, removeDoc, exportBackup, importBackup, MAX_DOC_BYTES, MAX_ADDITIONAL, type StoredDoc, type DocSlot } from '../shared/storage';
import { completion, emptyJob, emptyEdu, mergeProfile } from '../shared/profile';
import { parseResumeText, type ParsedResume } from '../shared/resume';
import { extractText, toBase64 } from './extract';
import { providerOrigin, DEFAULT_MODELS } from '../ai/providers';
import type { Profile, Settings, Tri } from '../shared/types';

type Def = { path: string; label: string; type?: 'text' | 'email' | 'tel' | 'date' | 'textarea' | 'tri' | 'select' | 'list'; opts?: string[]; hint?: string; wide?: boolean };
const SECTIONS: { id: string; title: string; defs: Def[] }[] = [
  { id: 'personal', title: 'Personal', defs: [
    { path: 'personal.firstName', label: 'First name' }, { path: 'personal.middleName', label: 'Middle name' }, { path: 'personal.lastName', label: 'Last name' },
    { path: 'personal.fullName', label: 'Full name', hint: 'Leave empty to combine first + last' }, { path: 'personal.preferredName', label: 'Preferred name' }, { path: 'personal.email', label: 'Email', type: 'email' },
    { path: 'personal.phoneCountryCode', label: 'Phone country code', hint: 'e.g. +91' }, { path: 'personal.phone', label: 'Phone (national number)', type: 'tel' }, { path: 'personal.dob', label: 'Date of birth', type: 'date' },
    { path: 'personal.gender', label: 'Gender', type: 'select', opts: ['', 'Male', 'Female', 'Non-binary', 'Prefer not to say'] }, { path: 'personal.currentLocation', label: 'Current location', hint: 'e.g. Ghaziabad' },
    { path: 'personal.city', label: 'City' }, { path: 'personal.state', label: 'State' }, { path: 'personal.country', label: 'Country' }, { path: 'personal.postalCode', label: 'ZIP / PIN' },
    { path: 'personal.address', label: 'Address', wide: true }, { path: 'personal.linkedin', label: 'LinkedIn' }, { path: 'personal.github', label: 'GitHub' }, { path: 'personal.portfolio', label: 'Portfolio' }, { path: 'personal.website', label: 'Personal website' }] },
  { id: 'professional', title: 'Professional', defs: [
    { path: 'professional.currentTitle', label: 'Current job title' }, { path: 'professional.currentCompany', label: 'Current company' }, { path: 'professional.yearsExperience', label: 'Years of experience', hint: 'Number, e.g. 5' },
    { path: 'professional.skills', label: 'Skills', type: 'list', hint: 'Comma separated' }, { path: 'professional.primarySkills', label: 'Primary skills', type: 'list' }, { path: 'professional.secondarySkills', label: 'Secondary skills', type: 'list' },
    { path: 'professional.languages', label: 'Programming languages', type: 'list' }, { path: 'professional.frameworks', label: 'Frameworks', type: 'list' }, { path: 'professional.databases', label: 'Databases', type: 'list' },
    { path: 'professional.cloud', label: 'Cloud technologies', type: 'list' }, { path: 'professional.tools', label: 'Tools', type: 'list' }, { path: 'professional.certifications', label: 'Certifications', type: 'list' },
    { path: 'professional.skillYears', label: 'Years per skill', type: 'textarea', wide: true, hint: 'One per line or comma separated, e.g. Java=6, Spring Boot=4. Used for "Years of experience with X". Skills you don’t list are never guessed.' },
    { path: 'professional.degree', label: 'Highest degree' }, { path: 'professional.university', label: 'University' }, { path: 'professional.graduationYear', label: 'Graduation year' }, { path: 'professional.gpa', label: 'GPA (optional)' }] },
  { id: 'prefs', title: 'Job preferences', defs: [
    { path: 'preferences.currentSalary', label: 'Current salary / CTC', hint: 'Numbers only, in the unit your forms use' }, { path: 'preferences.expectedSalary', label: 'Expected salary / CTC' }, { path: 'preferences.salaryCurrency', label: 'Currency', hint: 'INR, USD…' },
    { path: 'preferences.noticePeriodDays', label: 'Notice period (days)', hint: 'Also used for "available to join" fields' }, { path: 'preferences.servingNotice', label: 'Currently serving notice?', type: 'tri' }, { path: 'preferences.lastWorkingDay', label: 'Last working day', type: 'date' },
    { path: 'preferences.offerInHand', label: 'Any offer in hand?', type: 'tri' }, { path: 'preferences.preferredLocations', label: 'Preferred locations', type: 'list' },
    { path: 'preferences.workMode', label: 'Work mode', type: 'select', opts: ['', 'Remote', 'Hybrid', 'Onsite'] }, { path: 'preferences.employmentType', label: 'Employment type', type: 'select', opts: ['', 'Full-time', 'Part-time', 'Contract', 'Internship'] },
    { path: 'preferences.relocate', label: 'Willing to relocate?', type: 'tri' }, { path: 'preferences.workAuthorized', label: 'Authorized to work in your target country?', type: 'tri' }, { path: 'preferences.needsSponsorship', label: 'Need visa sponsorship?', type: 'tri' },
    { path: 'preferences.howDidYouHear', label: '“How did you hear about us?” default', hint: 'e.g. LinkedIn' }] }
];

const $v = document.getElementById('view') as HTMLElement; const $tabs = document.getElementById('tabs') as HTMLElement;
let profile: Profile; let settings: Settings; let tab = (location.hash || '#profile').slice(1).replace('resume', 'docs');
const get = (o: any, p: string) => p.split('.').reduce((a, k) => a?.[k], o);
const set = (o: any, p: string, v: unknown) => { const ks = p.split('.'); const last = ks.pop()!; ks.reduce((a, k) => a[k], o)[last] = v; };
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { class?: string; style?: string } = {}, ...kids: (Node | string)[]) => { const e = document.createElement(tag); const { class: c, ...rest } = props as any; if (c) e.className = c; Object.assign(e, rest); e.append(...kids); return e; };
function toast(m: string) { const t = document.getElementById('toast')!; t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 1800); }
const refreshMeter = () => { const p = completion(profile); (document.getElementById('pct') as HTMLElement).textContent = p + '%'; (document.querySelector('#bar') as HTMLElement).style.width = p + '%'; };
const persist = async () => { await saveProfile(profile); refreshMeter(); };

function input(def: Def): HTMLElement {
  const wrap = h('div', { class: 'f' + (def.wide ? ' wide' : '') }); const id = 'f_' + def.path.replace('.', '_'); wrap.append(h('label', { htmlFor: id }, def.label));
  const val = get(profile, def.path); let el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  if (def.type === 'tri') { el = h('select'); [['', 'Not set (ask me / skip)'], ['yes', 'Yes'], ['no', 'No']].forEach(([v, t]) => el.append(h('option', { value: v, textContent: t }))); el.value = val === true ? 'yes' : val === false ? 'no' : ''; el.onchange = () => { set(profile, def.path, (el.value === '' ? null : el.value === 'yes') as Tri); void persist(); }; }
  else if (def.type === 'select') { el = h('select'); def.opts!.forEach((o) => el.append(h('option', { value: o, textContent: o || '—' }))); el.value = val || ''; el.onchange = () => { set(profile, def.path, el.value); void persist(); }; }
  else if (def.type === 'textarea') { el = h('textarea', { rows: 3 }); el.value = val || ''; el.oninput = () => { set(profile, def.path, el.value); void persist(); }; }
  else if (def.type === 'list') { el = h('input', { type: 'text' }); el.value = (val || []).join(', '); el.onchange = () => { set(profile, def.path, el.value.split(',').map((s) => s.trim()).filter(Boolean)); void persist(); }; }
  else { el = h('input', { type: def.type || 'text' }); el.value = val || ''; el.oninput = () => { set(profile, def.path, el.value.trim()); void persist(); }; }
  el.id = id; wrap.append(el); if (def.hint) wrap.append(h('small', {}, def.hint)); return wrap;
}
function textField(label: string, get_: () => string, set_: (v: string) => void, opts: { area?: boolean; wide?: boolean } = {}) {
  const wrap = h('div', { class: 'f' + (opts.wide ? ' wide' : '') }, h('label', {}, label)); const el = opts.area ? h('textarea', { rows: 4 }) : h('input', { type: 'text' }); el.value = get_(); el.oninput = () => { set_(el.value); void persist(); }; wrap.append(el); return wrap;
}
function repeater<T>(title: string, list: T[], make: () => T, fields: { key: keyof T; label: string; area?: boolean; wide?: boolean }[]) {
  const box = h('div', { class: 'card sec' }, h('h2', {}, title));
  const draw = () => { box.querySelectorAll('.rep,.add').forEach((n) => n.remove());
    list.forEach((item, i) => { const rep = h('div', { class: 'rep' }); const top = h('div', { class: 'top' }, h('b', {}, `#${i + 1}`), h('button', { class: 'btn sm danger', textContent: 'Remove', onclick: () => { list.splice(i, 1); void persist(); draw(); } }));
      const g = h('div', { class: 'fields' }); fields.forEach((f) => g.append(textField(f.label, () => String(item[f.key] ?? ''), (v) => ((item as any)[f.key] = v), { area: f.area, wide: f.wide }))); rep.append(top, g); box.append(rep); });
    box.append(h('button', { class: 'btn sm add', textContent: '+ Add', onclick: () => { list.push(make()); void persist(); draw(); } })); };
  draw(); return box;
}

// ---------- tabs ----------
const TABS: [string, string, () => void | Promise<void>][] = [
  ['profile', 'Profile', renderProfile], ['history', 'Employment & Education', renderHistory], ['docs', 'Documents', renderDocs], ['answers', 'Saved answers', renderAnswers], ['dashboard', 'Dashboard', renderDashboard], ['settings', 'Settings', renderSettings]
];
async function go(id: string) { tab = id; history.replaceState(null, '', '#' + id); $tabs.replaceChildren(...TABS.map(([k, t]) => h('button', { class: 'tab' + (k === id ? ' on' : ''), textContent: t, onclick: () => void go(k) }))); $v.replaceChildren(); await (TABS.find((t) => t[0] === id) || TABS[0])[2](); }

function renderProfile() { for (const s of SECTIONS) { const card = h('section', { class: 'card sec' }, h('h2', {}, s.title)); const g = h('div', { class: 'fields' }); s.defs.forEach((d) => g.append(input(d))); card.append(g); $v.append(card); } }
function renderHistory() {
  $v.append(repeater('Employment', profile.employment, emptyJob, [{ key: 'company', label: 'Company' }, { key: 'title', label: 'Job title' }, { key: 'startDate', label: 'Start date' }, { key: 'endDate', label: 'End date' }, { key: 'location', label: 'Location' }, { key: 'technologies', label: 'Technologies' },
    { key: 'description', label: 'Description', area: true, wide: true }, { key: 'responsibilities', label: 'Responsibilities', area: true, wide: true }]));
  $v.append(repeater('Education', profile.education, emptyEdu, [{ key: 'degree', label: 'Degree' }, { key: 'university', label: 'University' }, { key: 'fieldOfStudy', label: 'Field of study' }, { key: 'startYear', label: 'Start year' }, { key: 'graduationYear', label: 'Graduation year' }, { key: 'gpa', label: 'GPA' }]));
}
function renderAnswers() {
  const c = h('section', { class: 'card sec' }, h('h2', {}, 'Common application questions')); const g = h('div', { class: 'fields' });
  ([['answers.whyCompany', 'Why do you want to work here?'], ['answers.whyRole', 'Why are you interested in this role?'], ['answers.whyHire', 'Why should we hire you?'], ['answers.aboutYou', 'Tell us about yourself']] as const)
    .forEach(([p, l]) => g.append(textField(l, () => get(profile, p) || '', (v) => set(profile, p, v), { area: true, wide: true })));
  c.append(g); $v.append(c);
  $v.append(repeater('Other saved questions', profile.qa, () => ({ q: '', a: '' }), [{ key: 'q', label: 'Question (similar wording is matched)', wide: true }, { key: 'a', label: 'Answer', area: true, wide: true }]));
}

// ---------- Documents ----------
const kb = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
async function toStored(f: File): Promise<StoredDoc> {
  if (f.size > MAX_DOC_BYTES) throw new Error('File is larger than 8 MB');
  return { name: f.name, mime: f.type || 'application/octet-stream', b64: toBase64(await f.arrayBuffer()), size: f.size };
}
function fileCard(title: string, desc: string, current: { name: string; size: number }[], accept: string, onPick: (f: File) => Promise<void>, onRemove: (i: number) => Promise<void>, canAdd = true) {
  const card = h('section', { class: 'card sec' }, h('h2', {}, title), h('p', { class: 'muted' }, desc)); const msg = h('p', { class: 'err' });
  current.forEach((d, i) => card.append(h('div', { class: 'rep top' }, h('span', {}, `📄 ${d.name} · ${kb(d.size)}`), h('button', { class: 'btn sm danger', textContent: 'Remove', onclick: async () => { if (confirm(`Remove ${d.name}?`)) { await onRemove(i); await go('docs'); } } }))));
  if (canAdd) { const inp = h('input', { type: 'file', accept }); inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; try { await onPick(f); } catch (e) { msg.textContent = (e as Error).message; inp.value = ''; return; } toast('Saved'); }; card.append(h('label', { class: 'muted' }, current.length && title !== 'Additional documents' ? 'Replace with another file:' : 'Choose a file:'), inp); }
  card.append(msg); return card;
}
async function renderDocs() {
  const meta = await getDocMeta(); const out = h('div');
  $v.append(h('p', { class: 'muted' }, 'Saved in this browser and kept until you remove them. PDF, DOCX or TXT, up to 8 MB each. On a job site you attach them with one click on the “Attach file” button.'));
  $v.append(fileCard('Resume', 'Your default resume. It is also read locally so you can import details into your profile.', meta.resume ? [meta.resume] : [], '.pdf,.docx,.txt', async (f) => {
    const doc = await toStored(f); await saveDoc('resume', doc); profile.resume = { name: f.name, mime: doc.mime, size: f.size }; await persist();
    try { review(parseResumeText(await extractText(f)), out); } catch (e) { out.replaceChildren(h('p', { class: 'err' }, 'Saved. Text could not be extracted (' + (e as Error).message + '). You can paste it below to import details.')); }
  }, async () => { await removeDoc('resume'); profile.resume = null; await persist(); }), out);
  const paste = h('section', { class: 'card sec' }, h('h2', {}, 'Import details from resume text'), pasteBox(out)); $v.append(paste);
  $v.append(fileCard('Cover letter file', 'A ready-made cover letter (PDF/DOCX) for upload fields.', meta.coverLetter ? [meta.coverLetter] : [], '.pdf,.docx,.txt', async (f) => { await saveDoc('coverLetter', await toStored(f)); }, async () => { await removeDoc('coverLetter'); }));
  $v.append(fileCard('Additional documents', `Certificates, portfolio, ID… up to ${MAX_ADDITIONAL}.`, meta.additional, '.pdf,.docx,.txt,.png,.jpg,.jpeg', async (f) => { await saveDoc('additional', await toStored(f)); await go('docs'); }, async (i) => { await removeDoc('additional', i); }, meta.additional.length < MAX_ADDITIONAL));
  const cl = h('section', { class: 'card sec' }, h('h2', {}, 'Cover letter text'), h('p', { class: 'muted' }, 'Used for cover-letter text boxes (not file uploads). Drafts from AI are only shown to you for review; nothing is inserted without you.'),
    h('div', { class: 'fields' }, textField('Default cover letter', () => profile.coverLetter.text, (v) => (profile.coverLetter.text = v), { area: true, wide: true })));
  $v.append(cl, repeater('Role-specific templates', profile.coverLetter.templates, () => ({ q: '', a: '' }), [{ key: 'q', label: 'Template name' }, { key: 'a', label: 'Body', area: true, wide: true }]));
  if (profile.coverLetter.templates.length) {
    const sel = h('select'); sel.append(h('option', { value: '-1', textContent: 'Default cover letter' })); profile.coverLetter.templates.forEach((t, i) => sel.append(h('option', { value: String(i), textContent: t.q || `Template ${i + 1}` })));
    sel.value = String(profile.coverLetter.active); sel.onchange = () => { profile.coverLetter.active = +sel.value; void persist(); toast('Saved'); };
    $v.append(h('section', { class: 'card sec' }, h('div', { class: 'f' }, h('label', {}, 'Use this cover letter text when autofilling'), sel)));
  }
}
const pasteBox = (out: HTMLElement) => { const ta = h('textarea', { rows: 5, placeholder: 'Paste resume text…' }); const b = h('button', { class: 'btn sm', textContent: 'Parse text', onclick: () => review(parseResumeText(ta.value), out) }); return h('div', {}, ta, b); };
function review(p: ParsedResume, out: HTMLElement) {
  out.replaceChildren(h('h2', {}, 'Review extracted information'), h('p', { class: 'muted' }, 'Tick what to import. Nothing is saved until you click Apply. Existing values are only replaced if ticked.'));
  const rows: { label: string; path: string; value: string; box: HTMLInputElement; input: HTMLInputElement }[] = [];
  const add = (label: string, path: string, value: string | undefined) => { if (!value) return; const cur = get(profile, path); const cb = h('input', { type: 'checkbox', checked: !cur }); const inp = h('input', { type: 'text', value }); rows.push({ label, path, value, box: cb, input: inp }); };
  const P = p.personal, R = p.professional;
  add('First name', 'personal.firstName', P.firstName); add('Last name', 'personal.lastName', P.lastName); add('Email', 'personal.email', P.email); add('Phone', 'personal.phone', P.phone); add('Country code', 'personal.phoneCountryCode', P.phoneCountryCode);
  add('LinkedIn', 'personal.linkedin', P.linkedin); add('GitHub', 'personal.github', P.github); add('Website', 'personal.website', P.website);
  add('Current title', 'professional.currentTitle', R.currentTitle); add('Current company', 'professional.currentCompany', R.currentCompany); add('Years of experience', 'professional.yearsExperience', R.yearsExperience);
  add('Degree', 'professional.degree', R.degree); add('University', 'professional.university', R.university); add('Graduation year', 'professional.graduationYear', R.graduationYear); add('Skills', 'professional.skills', R.skills.join(', '));
  const t = h('table'); rows.forEach((r) => t.append(h('tr', {}, h('td', {}, r.box), h('td', {}, r.label), h('td', {}, r.input)))); out.append(t);
  const jobs = h('input', { type: 'checkbox', checked: p.employment.length > 0 }), edus = h('input', { type: 'checkbox', checked: p.education.length > 0 });
  if (p.employment.length) out.append(h('label', { class: 'toggle' }, jobs, h('span', {}, `Add ${p.employment.length} employment entr${p.employment.length > 1 ? 'ies' : 'y'} (edit them afterwards)`)));
  if (p.education.length) out.append(h('label', { class: 'toggle' }, edus, h('span', {}, `Add ${p.education.length} education entr${p.education.length > 1 ? 'ies' : 'y'}`)));
  if (!rows.length && !p.employment.length) out.append(h('p', { class: 'muted' }, 'Nothing could be extracted automatically — you can fill the Profile tab by hand.'));
  out.append(h('button', { class: 'btn primary', style: 'margin-top:12px;width:auto;padding:10px 18px', textContent: 'Apply to profile', onclick: async () => {
    rows.forEach((r) => { if (!r.box.checked) return; const v = r.input.value.trim(); set(profile, r.path, r.path.endsWith('skills') ? v.split(',').map((s) => s.trim()).filter(Boolean) : v); });
    if (jobs.checked) profile.employment.push(...p.employment); if (edus.checked) profile.education.push(...p.education);
    await persist(); toast('Profile updated'); out.replaceChildren(); } }));
}

async function renderDashboard() {
  const card = h('section', { class: 'card sec' }, h('h2', {}, 'Dashboard'));
  if (!settings.history) { card.append(h('p', { class: 'muted' }, 'Application history is off, so nothing is stored. Enable it in Settings → General to see statistics. Only host names and counts are kept — never field values.')); $v.append(card); return; }
  const hs = await getHistory(); const now = Date.now(); const day = 864e5;
  const sum = (f: (x: typeof hs[number]) => number, since = 0) => hs.filter((x) => x.ts >= since).reduce((a, x) => a + f(x), 0);
  const stat = (n: number, l: string) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', { class: 'muted' }, l));
  card.append(h('div', { class: 'stats' }, stat(hs.length, 'Applications autofilled'), stat(hs.filter((x) => x.ts > now - 7 * day).length, 'This week'), stat(hs.filter((x) => x.ts > now - 30 * day).length, 'This month'), stat(sum((x) => x.filled), 'Fields autofilled'), stat(sum((x) => x.review), 'Fields flagged for review'), stat(sum((x) => x.manual), 'Fields needing manual input')));
  const top = new Map<string, number>(); hs.forEach((x) => top.set(x.host, (top.get(x.host) || 0) + 1));
  const t = h('table', {}, h('tr', {}, h('th', {}, 'Most common websites'), h('th', {}, 'Applications'))); [...top].sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([k, v]) => t.append(h('tr', {}, h('td', {}, k), h('td', {}, String(v)))));
  card.append(h('div', { style: 'margin-top:14px' }, t)); $v.append(card);
}

function toggle(label: string, hint: string, get_: () => boolean, set_: (v: boolean) => void | Promise<void>) { const cb = h('input', { type: 'checkbox', checked: get_() }); cb.onchange = async () => { await set_(cb.checked); await saveSettings(settings); toast('Saved'); }; return h('label', { class: 'toggle' }, cb, h('span', {}, h('b', {}, label), hint ? h('small', {}, hint) : '')); }
async function renderSettings() {
  const secrets = await getSecrets();
  const gen = h('section', { class: 'card sec' }, h('h2', {}, 'General'),
    toggle('Enable autofill', '', () => settings.enabled, (v) => void (settings.enabled = v)),
    toggle('Show confirmation before filling', 'Shows an analysis summary first.', () => settings.confirmBeforeFill, (v) => void (settings.confirmBeforeFill = v)),
    toggle('Auto-continue on multi-step forms', 'After you start autofill, fill new fields that appear on later steps automatically (otherwise you get a “Continue Autofill” button).', () => settings.autoFillHigh, (v) => void (settings.autoFillHigh = v)),
    toggle('Show confidence in “Analyze Form”', 'Fields are not highlighted while filling; only errors and file buttons appear.', () => settings.showConfidence, (v) => void (settings.showConfidence = v)),
    toggle('Show job match', 'Compare detected job skills with your profile.', () => settings.showJobMatch, (v) => void (settings.showJobMatch = v)),
    toggle('Keep application history', 'Stores only host name and counts so the dashboard works.', () => settings.history, (v) => void (settings.history = v)));
  const always = toggle('Always-on detection (all sites)', 'Detects forms automatically and includes embedded cross-origin frames. Needs broad site access — the browser will ask. Off by default; without it the extension only touches a page when you click it.', () => settings.alwaysOn, async (v) => {
    if (v) { const granted = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] }); if (!granted) { settings.alwaysOn = false; await go('settings'); return; } } else await chrome.permissions.remove({ origins: ['https://*/*', 'http://*/*'] }).catch(() => {});
    settings.alwaysOn = v; await saveSettings(settings); await chrome.runtime.sendMessage({ type: 'SYNC_ALWAYS_ON' }); });
  gen.append(always);

  const priv = h('section', { class: 'card sec' }, h('h2', {}, 'Privacy'),
    toggle('Local-only mode', 'Nothing leaves your browser. AI features are disabled while this is on.', () => settings.localOnly, (v) => { settings.localOnly = v; if (v) settings.aiProvider = 'none'; }));
  const consent = h('div', { class: 'f wide' }, h('label', {}, 'Pre-approved declaration checkboxes'), h('textarea', { rows: 3, value: profile.consentPhrases.join('\n'), onchange: async (e: Event) => { profile.consentPhrases = (e.target as HTMLTextAreaElement).value.split('\n').map((s) => s.trim().toLowerCase()).filter(Boolean); await persist(); toast('Saved'); } }),
    h('small', {}, 'One phrase per line. A checkbox is ticked automatically ONLY if its label contains one of these phrases. Legal declarations are otherwise never ticked for you.'));
  priv.append(consent, h('button', { class: 'btn danger', style: 'margin-top:12px;width:auto', textContent: 'Delete all profile data', onclick: async () => { if (confirm('Delete your profile, resume, settings, API keys and history from this browser? This cannot be undone.')) { await deleteAll(); profile = await getProfile(); settings = await getSettings(); refreshMeter(); toast('All data deleted'); await go('settings'); } } }));

  const imp = h('input', { type: 'file', accept: '.json', style: 'display:none' });
  imp.onchange = async () => { try { await importBackup(JSON.parse(await imp.files![0].text())); profile = await getProfile(); settings = await getSettings(); refreshMeter(); toast('Backup restored'); await go('settings'); } catch (e) { toast((e as Error).message || 'Could not read backup'); } };
  const data = h('section', { class: 'card sec' }, h('h2', {}, 'Your data'), h('p', { class: 'muted' }, 'Everything is stored in this browser (chrome.storage.local) and survives restarts. It is only lost if you remove the extension or delete it here. Keep a backup file to move to another computer or recover after reinstalling. API keys are never included.'),
    h('button', { class: 'btn sm', textContent: 'Export backup', onclick: async () => { const blob = new Blob([JSON.stringify(await exportBackup())], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(blob), download: `job-auto-applier-backup-${new Date().toISOString().slice(0, 10)}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } }),
    h('span', {}, ' '), h('button', { class: 'btn sm', textContent: 'Import backup', onclick: () => imp.click() }), imp);

  const ai = h('section', { class: 'card sec' }, h('h2', {}, 'AI (optional)'));
  const prov = h('select'); (['none', 'openai', 'anthropic', 'gemini', 'ollama'] as const).forEach((p) => prov.append(h('option', { value: p, textContent: p === 'none' ? 'None (rules only)' : p[0].toUpperCase() + p.slice(1) }))); prov.value = settings.aiProvider; prov.disabled = settings.localOnly;
  const model = h('input', { type: 'text', placeholder: 'Model (default shown after choosing a provider)', value: settings.aiModel }); const key = h('input', { type: 'password', placeholder: 'API key', value: secrets[settings.aiProvider] ? '••••••••' : '' }); const url = h('input', { type: 'text', value: settings.ollamaUrl });
  const status = h('p', { class: 'muted' }, settings.localOnly ? 'Turn off Local-only mode to choose a provider.' : 'AI only ever sees a field’s label and options (never your profile) when mapping, and a short non-contact summary when you ask for a cover-letter draft.');
  const saveAI = h('button', { class: 'btn primary', style: 'width:auto;margin-top:10px', textContent: 'Save AI settings', onclick: async () => {
    settings.aiProvider = prov.value as Settings['aiProvider']; settings.aiModel = model.value.trim(); settings.ollamaUrl = url.value.trim() || 'http://localhost:11434';
    if (key.value && !key.value.startsWith('••')) { secrets[settings.aiProvider] = key.value.trim(); await saveSecrets(secrets); key.value = '••••••••'; }
    const origin = providerOrigin(settings); if (origin && !(await chrome.permissions.request({ origins: [origin] }))) { status.textContent = 'Permission to contact the provider was not granted.'; return; }
    await saveSettings(settings); toast('Saved'); } });
  const test = h('button', { class: 'btn sm', style: 'margin-left:8px', textContent: 'Test connection', onclick: async () => { const r = await chrome.runtime.sendMessage({ type: 'AI_TEST' }); status.textContent = r?.ok ? 'Connection works ✓' : 'Connection failed. Check provider, key, model and permission.'; } });
  prov.onchange = () => { model.placeholder = DEFAULT_MODELS[prov.value] || 'Model'; key.value = secrets[prov.value] ? '••••••••' : ''; };
  const g = h('div', { class: 'fields' }, h('div', { class: 'f' }, h('label', {}, 'Provider'), prov), h('div', { class: 'f' }, h('label', {}, 'Model'), model), h('div', { class: 'f' }, h('label', {}, 'API key (stored locally, never exposed to web pages)'), key), h('div', { class: 'f' }, h('label', {}, 'Ollama URL'), url));
  ai.append(g, saveAI, test, status);
  $v.append(gen, data, priv, ai);
}

// If the popup (or another tab) changes the profile, adopt it so this page never overwrites newer data with stale data.
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch.profile?.newValue) return;
  if (JSON.stringify(ch.profile.newValue) === JSON.stringify(profile)) return;
  profile = mergeProfile(ch.profile.newValue); refreshMeter(); if (!document.activeElement || document.activeElement === document.body) void go(tab);
});
async function init() { [profile, settings] = await Promise.all([getProfile(), getSettings()]); refreshMeter(); await go(TABS.some((t) => t[0] === tab) ? tab : 'profile'); }
void init();
