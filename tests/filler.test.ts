import { describe, it, expect, vi } from 'vitest';
import { load } from './helpers';
import { mapField } from '../src/content/mapper';
import { resolveValue } from '../src/content/values';
import { fillField, setNativeValue } from '../src/content/filler';
import { matchOption, parseDuration, parseRange } from '../src/content/options';
import { emptyProfile } from '../src/shared/profile';
import type { Resolved } from '../src/shared/types';

const profile = () => { const p = emptyProfile(); p.personal = { ...p.personal, firstName: 'Asha', lastName: 'Rao', email: 'asha@example.com', phone: '98765 43210', phoneCountryCode: '+91', country: 'India', gender: 'Female', currentLocation: 'Ghaziabad', city: 'Ghaziabad', state: 'Uttar Pradesh', postalCode: '201001', dob: '1994-03-07' };
  p.professional = { ...p.professional, yearsExperience: '6', currentCompany: 'Acme', currentTitle: 'Backend Engineer', primarySkills: ['Java', 'Spring Boot'], skillYears: 'Java=6, Spring Boot=4' };
  p.preferences = { ...p.preferences, currentSalary: '1200000', expectedSalary: '1800000', noticePeriodDays: '30', servingNotice: false, offerInHand: false, relocate: true, workAuthorized: true, needsSponsorship: false, howDidYouHear: 'LinkedIn' };
  p.answers.whyCompany = 'Because of the product.'; return p; };
const run = async (file: string, p = profile()) => { const fs = load(file); const out: Record<string, any> = {};
  for (const f of fs) { const m = mapField(f); const r = m.key === 'UNKNOWN' ? null : resolveValue(m, f, p); const res = r ? await fillField(f, r) : null; out[m.key] = { f, res }; } return out; };

describe('framework-safe value setting', () => {
  it('works on a React-style controlled input (instance value tracker)', () => {
    document.body.innerHTML = '<input id="i">'; const el = document.getElementById('i') as HTMLInputElement;
    let tracked = ''; const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    Object.defineProperty(el, 'value', { configurable: true, get() { return proto.get!.call(this); }, set(v) { tracked = String(v); proto.set!.call(this, v); } }); // React's tracker
    const seen = vi.fn(); el.addEventListener('input', () => { if (el.value !== tracked) seen(el.value); });
    el.value = 'naive'; el.dispatchEvent(new Event('input')); expect(seen).not.toHaveBeenCalled(); // the naive way is invisible to React
    setNativeValue(el, 'Asha'); el.dispatchEvent(new Event('input')); expect(seen).toHaveBeenCalledWith('Asha');
  });
  it('fires focus/input/change/blur', async () => {
    document.body.innerHTML = '<label>Email<input></label>'; const ev: string[] = []; const el = document.querySelector('input')!;
    ['focus', 'input', 'change', 'blur'].forEach((t) => el.addEventListener(t, () => ev.push(t)));
    const f = (await import('../src/content/detector')).collectFields(document)[0]; await fillField(f, { text: 'a@b.co', kind: 'text' });
    expect(ev).toEqual(['focus', 'input', 'change', 'blur']);
  });
});

describe('autofill end-to-end on mock pages', () => {
  it('generic form: name/email/phone(national)/ctc/location filled, resume left for the user', async () => {
    const r = await run('shot1-generic.html'); const v = (k: string) => (r[k].f.el as HTMLInputElement).value;
    expect(v('FULL_NAME')).toBe('Asha Rao'); expect(v('EMAIL')).toBe('asha@example.com'); expect(v('PHONE')).toBe('9876543210'); expect(v('CURRENT_SALARY')).toBe('1200000'); expect(v('CURRENT_LOCATION')).toBe('Ghaziabad');
    expect(r.RESUME.res).toBeNull(); expect((r.RESUME.f.el as HTMLInputElement).files!.length).toBe(0);
  });
  it('yes/no button groups are clicked', async () => {
    document.body.innerHTML = ''; const fs = load('shot2-buttons.html'); const clicked: string[] = [];
    fs.filter((f) => f.kind === 'choice').forEach((f) => f.members.forEach((m) => m.addEventListener('click', () => clicked.push(mapField(f).key + ':' + m.textContent))));
    const p = profile(); for (const f of fs) { const m = mapField(f); const r = resolveValue(m, f, p); if (r) await fillField(f, r); }
    expect(clicked.sort()).toEqual(['OFFER_IN_HAND:No', 'RELOCATION:Yes', 'SERVING_NOTICE:No']);
  });
  it('weeks select uses notice period converted to weeks', async () => {
    const fs = load('shot2-buttons.html'); const sel = fs.find((f) => f.kind === 'select')!; const r = resolveValue(mapField(sel), sel, profile())!;
    expect(r.kind).toBe('days'); await fillField(sel, r); expect((sel.el as HTMLSelectElement).value).toBe('4 Weeks');
  });
  it('modal form: selects (India, experience range, gender) and referral fields', async () => {
    const r = await run('shot5-modal.html'); const sv = (k: string) => (r[k].f.el as HTMLSelectElement).value;
    expect(sv('COUNTRY')).toBe('India'); expect(sv('STATE')).toBe('Uttar Pradesh'); expect(sv('TOTAL_EXPERIENCE')).toBe('5-7 years'); expect(sv('GENDER')).toBe('Female'); expect(sv('REFERRAL_SOURCE')).toBe('LinkedIn');
    expect((r.REFERRAL_EMAIL.f.el as HTMLInputElement).value).toBe(''); // never guessed
  });
  it('notice-period checkbox buckets pick exactly the matching one', async () => {
    const r = await run('shot4-additional.html'); const boxes = (r.NOTICE_PERIOD.f.members as HTMLInputElement[]).map((b) => b.checked); expect(boxes).toEqual([false, true, false, false]);
  });
  it('radios, selects and skill questions on a Greenhouse-like page; legal checkbox and demographics untouched', async () => {
    const r = await run('greenhouse.html');
    expect((r.RELOCATION.f.members as HTMLInputElement[]).map((m) => m.checked)).toEqual([true, false]);
    expect((r.WORK_AUTHORIZATION.f.el as HTMLSelectElement).value).toBe('Yes'); expect((r.SPONSORSHIP.f.el as HTMLSelectElement).value).toBe('No');
    expect((r.SKILL_EXPERIENCE.f.el as HTMLInputElement).value).toBe('6'); expect((r.WHY_COMPANY.f.el as HTMLTextAreaElement).value).toContain('product');
    expect((r.CONSENT.f.el as HTMLInputElement).checked).toBe(false); expect(r.CONSENT.res).toBeNull();
    expect((r.DEMOGRAPHIC.f.members as HTMLInputElement[]).some((m) => m.checked)).toBe(false);
  });
  it('does not overwrite text the user already typed', async () => {
    document.body.innerHTML = '<label>Email<input value="mine@x.com"></label>'; const f = (await import('../src/content/detector')).collectFields(document)[0];
    const res = await fillField(f, { text: 'asha@example.com', kind: 'text' }); expect(res.ok).toBe(false); expect((f.el as HTMLInputElement).value).toBe('mine@x.com');
  });
  it('custom ARIA dropdown: opens, finds the option, clicks it', async () => {
    document.body.innerHTML = '<label id="l">Country*</label><button aria-haspopup="listbox" aria-labelledby="l" id="b">Select</button><ul role="listbox" id="lb" hidden></ul>';
    const b = document.getElementById('b')!, lb = document.getElementById('lb')!; let picked = '';
    b.addEventListener('click', () => { lb.removeAttribute('hidden'); lb.innerHTML = ['Canada', 'India', 'United States'].map((c) => `<li role="option">${c}</li>`).join(''); lb.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => (picked = li.textContent!))); });
    const f = (await import('../src/content/detector')).collectFields(document).find((x) => x.kind === 'combobox')!;
    const r = await fillField(f, { text: 'India', kind: 'text' }); expect(r.ok).toBe(true); expect(picked).toBe('India');
  });
  it('a failing fill never throws', async () => {
    document.body.innerHTML = '<label>Country<select><option>Canada</option></select></label>'; const f = (await import('../src/content/detector')).collectFields(document)[0];
    const r = await fillField(f, { text: 'India', kind: 'text' }); expect(r.ok).toBe(false); expect(r.reason).toBeTruthy();
  });
  it('dynamic multi-step form: second step fields appear later and are detected', async () => {
    const { collectFields } = await import('../src/content/detector'); document.body.innerHTML = '<div id="s"><label>Email<input></label></div>';
    const first = collectFields(document); expect(first).toHaveLength(1);
    document.getElementById('s')!.innerHTML += '<label>Total years of experience<input></label><label>Notice period<input></label>';
    const all = collectFields(document); expect(all.map((f) => mapField(f).key)).toEqual(['EMAIL', 'TOTAL_EXPERIENCE', 'NOTICE_PERIOD']);
  });
});

describe('option matching', () => {
  const T = (text: string, extra: Partial<Resolved> = {}): Resolved => ({ text, kind: 'text', ...extra });
  it('India among noisy options', () => { for (const opts of [['Indonesia', 'India (Republic of)', 'Italy'], ['IN', 'US'], ['IND', 'USA'], ['India', 'Indonesia']]) expect(opts[matchOption(opts, T('India'))]).toMatch(/^(india|in|ind)/i); });
  it('gender, employment type', () => { expect(matchOption(['Male', 'Female', 'Non-binary'], T('Female'))).toBe(1); expect(matchOption(['Contract', 'Full time'], T('Full-time'))).toBe(1); });
  it('booleans', () => { expect(matchOption(['No', 'Yes'], { text: 'Yes', kind: 'bool', bool: true })).toBe(1); expect(matchOption(['Yes, I am', 'No, I am not'], { text: 'No', kind: 'bool', bool: false })).toBe(1); });
  it('experience ranges', () => { expect(matchOption(['0-1', '2-4', '5-7', '8+'], { text: '6', kind: 'number', num: 6 })).toBe(2); expect(matchOption(['Less than 1 year', '1-3 years', '10+ years'], { text: '12', kind: 'number', num: 12 })).toBe(2); });
  it('notice buckets', () => { const o = ['15 days or less', '30 days', '60 days', '90 days']; expect(matchOption(o, { text: '30', kind: 'days', days: 30 })).toBe(1); expect(matchOption(o, { text: '10', kind: 'days', days: 10 })).toBe(0); expect(matchOption(o, { text: '45', kind: 'days', days: 45 })).toBe(2); });
  it('country code options', () => { expect(matchOption(['United States (+1)', 'India (+91)'], T('+91', { alts: ['+91', '91', 'India'] }))).toBe(1); });
  it('returns -1 when nothing fits (no guessing)', () => { expect(matchOption(['Red', 'Blue'], T('India'))).toBe(-1); });
  it('parsers', () => { expect(parseDuration('2 weeks')).toBe(14); expect(parseDuration('1 month')).toBe(30); expect(parseDuration('Immediate')).toBe(0); expect(parseRange('5-7 years')).toEqual([5, 7]); expect(parseRange('8+')![0]).toBe(8); });
});

describe('search-as-you-type and custom pickers (SuccessFactors-style)', () => {
  it('city: types the value, waits for lazy options, picks the matching one', async () => {
    document.body.innerHTML = '<label for="c">City</label><input id="c" role="combobox" aria-autocomplete="list"><ul role="listbox" id="lb"></ul>';
    const input = document.getElementById('c') as HTMLInputElement, lb = document.getElementById('lb')!; let picked = '';
    input.addEventListener('input', () => { setTimeout(() => { lb.innerHTML = input.value ? ['Gaziantep, Turkey', 'Ghaziabad, Uttar Pradesh, India'].map((c) => `<li role="option">${c}</li>`).join('') : ''; lb.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => (picked = li.textContent!))); }, 300); });
    const f = (await import('../src/content/detector')).collectFields(document)[0];
    const r = await fillField(f, { text: 'Ghaziabad', kind: 'text' }); expect(r.ok).toBe(true); expect(picked).toBe('Ghaziabad, Uttar Pradesh, India');
  });
  it('country code already showing +91 is accepted without touching it', async () => {
    document.body.innerHTML = '<label id="l">Country Code</label><div role="combobox" aria-labelledby="l" tabindex="0"><span>+91</span></div>';
    const f = (await import('../src/content/detector')).collectFields(document)[0]; let clicks = 0; f.el.addEventListener('click', () => clicks++);
    const r = await fillField(f, { text: '+91', kind: 'text', alts: ['+91', '91', 'India'] }); expect(r.ok).toBe(true); expect(r.unchanged).toBe(true); expect(clicks).toBe(0);
  });
  it('failed search leaves the box clean instead of half-typed text', async () => {
    document.body.innerHTML = '<label for="c">City</label><input id="c" role="combobox">'; const f = (await import('../src/content/detector')).collectFields(document)[0];
    const r = await fillField(f, { text: 'Nowhere', kind: 'text' }); expect(r.ok).toBe(false); expect((f.el as HTMLInputElement).value).toBe('');
  });
});
