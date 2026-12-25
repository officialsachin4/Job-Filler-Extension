import { describe, it, expect } from 'vitest';
import { load, keysByLabel } from './helpers';
import { mapField, bandOf } from '../src/content/mapper';
import { resolveValue } from '../src/content/values';
import { emptyProfile } from '../src/shared/profile';

const kinds = (fs: ReturnType<typeof load>) => Object.fromEntries(fs.map((f) => [f.signals.label || f.signals.placeholder, f.kind]));

describe('detection on mock pages (layouts from real ATS screenshots)', () => {
  it('generic two-column table-like form with intl-phone widget', () => {
    const k = keysByLabel(load('shot1-generic.html'));
    expect(k['name']).toBe('FULL_NAME'); expect(k['email']).toBe('EMAIL'); expect(k['phone']).toBe('PHONE'); expect(k['ctc']).toBe('CURRENT_SALARY');
    expect(k['current location']).toBe('CURRENT_LOCATION'); expect(k['attach resume']).toBe('RESUME');
  });
  it('Yes/No button groups are detected as choice fields with their question', () => {
    const fs = load('shot2-buttons.html'); const choices = fs.filter((f) => f.kind === 'choice');
    expect(choices.map((c) => mapField(c).key).sort()).toEqual(['OFFER_IN_HAND', 'RELOCATION', 'SERVING_NOTICE']);
    const k = keysByLabel(fs); expect(k['experience in years']).toBe('TOTAL_EXPERIENCE'); expect(k['current ctc annually']).toBe('CURRENT_SALARY'); expect(k['expected ctc annually']).toBe('EXPECTED_SALARY');
    expect(k['earliest joining weeks']).toBe('JOINING_TIME'); expect(k['offered ctc annually']).toBe('OFFERED_SALARY');
  });
  it('phone country select and salary currency select are not mistaken for text fields', () => {
    const fs = load('shot3-phone-select.html'); const maps = fs.map((f) => ({ f, m: mapField(f) }));
    expect(maps.filter((x) => x.f.kind === 'select').map((x) => x.m.key)).toContain('PHONE_COUNTRY_CODE');
    expect(maps.filter((x) => x.f.kind === 'select').map((x) => x.m.key)).toContain('GENDER');
    expect(maps.some((x) => x.f.kind === 'select' && x.m.key === 'CURRENCY')).toBe(true);
    expect(maps.find((x) => x.f.kind === 'file')!.m.key).toBe('ADDITIONAL_DOCUMENT');
  });
  it('grouped checkboxes (notice period buckets) become one field with options', () => {
    const fs = load('shot4-additional.html'); const g = fs.find((f) => f.kind === 'checkboxGroup')!;
    expect(g.options).toEqual(['15 days or less', '30 days', '60 days', '90 days']); expect(mapField(g).key).toBe('NOTICE_PERIOD');
    expect(keysByLabel(fs)["what s your current ctc"]).toBe('CURRENT_SALARY');
  });
  it('modal ATS form: every field maps and referral email is not EMAIL', () => {
    const fs = load('shot5-modal.html'); const k = keysByLabel(fs);
    expect(k['first name']).toBe('FIRST_NAME'); expect(k['mobile number']).toBe('PHONE'); expect(k['zip code']).toBe('POSTAL_CODE'); expect(k['job title']).toBe('CURRENT_TITLE'); expect(k['current ctc']).toBe('CURRENT_SALARY');
    expect(k['expected pay']).toBe('EXPECTED_SALARY'); expect(k['source']).toBe('REFERRAL_SOURCE'); expect(Object.values(k).filter((v) => v === 'EMAIL')).toHaveLength(1);
    expect(Object.values(k)).toContain('REFERRAL_EMAIL');
  });
  it('workday-like custom dropdowns (aria-haspopup) are comboboxes', () => {
    const fs = load('shot6-workday.html'); expect(fs.filter((f) => f.kind === 'combobox')).toHaveLength(3);
    const k = keysByLabel(fs); expect(k['given name western script']).toBe('FIRST_NAME'); expect(k['phone device type']).toBe('PHONE_TYPE'); expect(k['country']).toBe('COUNTRY'); expect(k['how did you hear about us']).toBe('REFERRAL_SOURCE');
  });
  it('greenhouse-like page: radios, selects, consent, demographics, skill questions', () => {
    const fs = load('greenhouse.html'); const byKey = Object.fromEntries(fs.map((f) => [mapField(f).key, f]));
    expect(byKey.RELOCATION.kind).toBe('radio'); expect(byKey.WORK_AUTHORIZATION.kind).toBe('select'); expect(byKey.SPONSORSHIP.kind).toBe('select');
    expect(byKey.CONSENT.kind).toBe('checkbox'); expect(byKey.DEMOGRAPHIC.kind).toBe('radio'); expect(byKey.SKILL_EXPERIENCE).toBeDefined(); expect(byKey.RESUME.kind).toBe('file');
    expect(byKey.WHY_COMPANY.kind).toBe('textarea'); expect(byKey.LINKEDIN).toBeDefined();
  });
  it('lever-like page: label wraps the whole input block', () => {
    const k = keysByLabel(load('lever.html'));
    expect(k['full name']).toBe('FULL_NAME'); expect(k['current company']).toBe('CURRENT_COMPANY'); expect(k['linkedin url']).toBe('LINKEDIN'); expect(k['github url']).toBe('GITHUB'); expect(k['compensation expectations']).toBe('EXPECTED_SALARY');
  });
  it('never touches password / card / ssn / aadhaar fields', () => {
    document.body.innerHTML = '<label>Password</label><input type="password"><label>Aadhaar Number</label><input name="aadhaar"><label>Card number</label><input autocomplete="cc-number"><label>Email</label><input>';
    const fs = (load as any) && require_collect(); expect(fs.map((f: any) => f.signals.label)).toEqual(['email']);
  });
  it('does not detect hidden fields', () => {
    document.body.innerHTML = '<div style="display:none"><label>Email</label><input></div><label>Phone</label><input>';
    expect(require_collect().map((f: any) => f.signals.label)).toEqual(['phone']);
  });
  it('detects fields inside open shadow roots', () => {
    document.body.innerHTML = '<div id="h"></div>'; const sr = document.getElementById('h')!.attachShadow({ mode: 'open' }); sr.innerHTML = '<label>Email address</label><input>';
    expect(require_collect().map((f: any) => f.signals.label)).toEqual(['email address']);
  });
  it('resolves values from the profile for each field kind', () => {
    const p = emptyProfile(); p.personal.firstName = 'Asha'; p.personal.phone = '9876543210'; p.personal.phoneCountryCode = '+91'; p.preferences.noticePeriodDays = '30';
    const fs = load('shot1-generic.html'); const phone = fs.find((f) => f.signals.label === 'phone')!;
    expect(resolveValue(mapField(phone), phone, p)!.text).toBe('9876543210'); // intl widget present → national number only
    expect(kinds(load('shot2-buttons.html'))['serving notice period']).toBe('choice');
  });
});
import { collectFields } from '../src/content/detector';
function require_collect() { return collectFields(document); }
void bandOf;
