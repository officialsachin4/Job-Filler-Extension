// Hybrid field-mapping engine.
//  L1 deterministic rules (autocomplete, input type, option sets, regex patterns)
//  L2 synonym dictionary (noisy-OR combination of per-signal evidence)
//  L3 semantic matching (concept-normalised token overlap)
//  L4 optional LLM (called from content.ts, never here — this file is pure and offline)
import type { FieldInfo, Mapping, QA, Signals } from '../shared/types';
import { TAXONOMY, BY_KEY, type Entry } from '../shared/taxonomy';
import { hasPhrase, norm } from '../shared/text';

type SigName = keyof Pick<Signals, 'label' | 'aria' | 'name' | 'id' | 'placeholder' | 'attrs' | 'nearby' | 'section'>;
// [exact-match probability, contains-match probability] for each kind of evidence
const WEIGHTS: [SigName, number, number][] = [
  ['label', 0.92, 0.85], ['aria', 0.85, 0.65], ['name', 0.85, 0.62], ['id', 0.82, 0.6],
  ['placeholder', 0.72, 0.55], ['attrs', 0.7, 0.5], ['nearby', 0, 0.28], ['section', 0, 0.18]
];
const SALARY = new Set(['CURRENT_SALARY', 'EXPECTED_SALARY', 'OFFERED_SALARY']);
export const BAND_HIGH = 90, BAND_REVIEW = 70;

function matchSignal(e: Entry, text: string): { syn: string; exact: boolean; ratio: number } | null {
  if (e.exact?.includes(text)) return { syn: text, exact: true, ratio: 1 };
  let best: { syn: string; exact: boolean; ratio: number } | null = null;
  const tl = text.split(' ').length;
  for (const s of e.syn) {
    if (s === text) return { syn: s, exact: true, ratio: 1 };
    if (hasPhrase(text, s)) { const ratio = s.split(' ').length / tl; if (!best || ratio > best.ratio) best = { syn: s, exact: false, ratio }; }
  }
  return best;
}
const negHit = (e: Entry, text: string) => !!e.neg?.some((n) => hasPhrase(text, n) || (n.length > 5 && text.includes(n)));

// ---- Level 3: semantic -------------------------------------------------------------------------
const CONCEPT: Record<string, string> = { remuneration: 'salary', compensation: 'salary', pay: 'salary', package: 'salary', ctc: 'salary', earnings: 'salary', wage: 'salary', lpa: 'salary',
  expectation: 'expect', expected: 'expect', expectations: 'expect', desired: 'expect', requirement: 'expect', requirements: 'expect', profession: 'experience', exp: 'experience', yrs: 'year', years: 'year',
  joining: 'join', start: 'join', mobile: 'phone', telephone: 'phone', employer: 'company', organisation: 'company', organization: 'company', designation: 'title', role: 'title', sponsor: 'sponsorship', relocation: 'relocate' };
const STOP = new Set(['of', 'in', 'the', 'your', 'you', 'are', 'is', 'what', 'do', 'a', 'an', 'to', 'for', 's', 'any', 'have', 'will', 'we', 'our', 'please', 'enter', 'provide', 'annually', 'annual', 'and', 'or', 'with', 'this', 'that', 'be', 'can', 'on', 'at', 'how', 'many', 'much', 'my', 'me', 'i']);
const concepts = (t: string): Set<string> => new Set(t.split(' ').filter((w) => w && !STOP.has(w)).map((w) => CONCEPT[w] || w.replace(/(ations?|ing|ed|es|s)$/, (m, _x, off) => (off > 3 ? '' : m))));
const ENTRY_CONCEPTS = TAXONOMY.filter((e) => e.key !== 'CONSENT').map((e) => ({ e, sets: e.syn.map(concepts) }));
export function semanticMatch(text: string): { key: string; sim: number } | null {
  const a = concepts(text); if (a.size === 0 || a.size > 8) return null;
  let best: { key: string; sim: number } | null = null;
  for (const { e, sets } of ENTRY_CONCEPTS) for (const b of sets) {
    if (b.size === 0) continue; let inter = 0; b.forEach((w) => a.has(w) && inter++);
    const sim = inter / (a.size + b.size - inter); if (inter >= 2 || (b.size === 1 && inter === 1 && a.size === 1)) if (!best || sim > best.sim) best = { key: e.key, sim };
  }
  return best && best.sim >= 0.6 ? best : null;
}

// ---- Level 1 helpers ------------------------------------------------------------------------------
const AC_MAP: Record<string, string> = { email: 'EMAIL', 'given-name': 'FIRST_NAME', 'family-name': 'LAST_NAME', 'additional-name': 'MIDDLE_NAME', name: 'FULL_NAME', tel: 'PHONE', 'tel-national': 'PHONE',
  'street-address': 'ADDRESS', 'address-line1': 'ADDRESS', 'address-level2': 'CITY', 'address-level1': 'STATE', country: 'COUNTRY', 'country-name': 'COUNTRY', 'postal-code': 'POSTAL_CODE',
  organization: 'CURRENT_COMPANY', 'organization-title': 'CURRENT_TITLE', bday: 'DOB', url: 'WEBSITE', sex: 'GENDER', 'tel-country-code': 'PHONE_COUNTRY_CODE' };
const SKILL_STOP = /^(of|in|with|total|overall|current|relevant|this|the|your|a|an|years?|profession|role|field|industry|work|professional|related|similar)\b/;
export function extractSkill(label: string): string | null {
  if (!/\b(years?|yrs?)\b/.test(label) || !/\b(experience|exp)\b/.test(label)) return null;
  let m = label.match(/\b(?:experience|exp)(?:\s+do you have)?\s+(?:with|in|using|of|on)\s+([a-z0-9+#. ]{1,28}?)(?:\s+(?:in years|years?|yrs?))?$/);
  if (!m) m = label.match(/\byears?\s+(?:of\s+)?([a-z0-9+#.]{1,20}(?: [a-z0-9+#.]{1,20})?)\s+(?:experience|exp)\b/);
  if (!m) m = label.match(/^(?:how many )?(?:years?|yrs?)\s+(?:of )?(?:experience|exp)?\s*(?:with|in|using)\s+([a-z0-9+#. ]{1,28})$/);
  const skill = m?.[1]?.trim(); return skill && !SKILL_STOP.test(skill) ? skill : null;
}
const CONSENT_RX = /\b(agree|certify|consent|acknowledge|declare|confirm that|i confirm|terms|privacy|accurate|i understand|i have read|authorize us|job alerts|talent community)\b/;
const stopWords = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'is', 'are', 'you', 'your', 'do', 'what', 'why', 'how', 'we', 'our', 'this', 'for', 'and', 'or', 'with', 'about', 'tell', 'us', 'please', 'describe']);
const toks = (s: string) => new Set(norm(s).split(' ').filter((w) => w.length > 2 && !stopWords.has(w)));

export function mapField(f: FieldInfo, ctx: { qa?: QA[] } = {}): Mapping {
  const s = f.signals; const primary = s.label || s.aria || s.placeholder || s.name || s.id;
  const none: Mapping = { key: 'UNKNOWN', confidence: 0, reasons: [], source: 'none' };

  // File inputs: only document keys are candidates.
  if (f.kind === 'file') {
    const docs = ['RESUME', 'COVER_LETTER', 'ADDITIONAL_DOCUMENT'].map((k) => BY_KEY.get(k)!);
    let best: Mapping = { key: 'RESUME', confidence: 72, reasons: ['file input with no clearer label'], source: 'rule' };
    for (const e of docs) for (const sig of [s.label, s.aria, s.name, s.id, s.attrs]) { const m = matchSignal(e, sig); if (m && !negHit(e, sig)) { const c = m.exact ? 95 : 88; if (c > best.confidence || best.reasons[0]?.startsWith('file')) best = { key: e.key, confidence: c, reasons: [`file label ~ ${m.syn}`], source: 'synonym' }; } }
    return best;
  }

  // Skill-specific experience ("Years of experience with Java").
  const skill = extractSkill(s.label || s.aria || s.placeholder);
  if (skill) return { key: 'SKILL_EXPERIENCE', confidence: 88, reasons: [`skill question: ${skill}`], source: 'rule', meta: { skill } };

  const scores = new Map<string, { miss: number; reasons: string[]; len: number }>();
  const add = (key: string, p: number, reason: string, len = 0) => { const c = scores.get(key) || { miss: 1, reasons: [], len: 0 }; c.miss *= 1 - p; c.reasons.push(reason); c.len = Math.max(c.len, len); scores.set(key, c); };

  // L1: autocomplete / input type / option-set evidence
  for (const tok of s.autocomplete.split(/\s+/)) if (AC_MAP[tok]) add(AC_MAP[tok], 0.97, `autocomplete=${tok}`);
  if (s.type === 'email') add('EMAIL', 0.9, 'type=email');
  if (s.type === 'tel') add('PHONE', 0.88, 'type=tel');
  const opts = s.options.map(norm).join('|');
  if (/(^|\|)(male|man)(\||$)/.test(opts) && /female|woman/.test(opts)) add('GENDER', 0.88, 'options look like genders');
  if (/\bindia\b/.test(opts) && /united states|united kingdom|canada/.test(opts)) add('COUNTRY', 0.9, 'options look like countries');

  // L2: synonym dictionary, per signal
  for (const e of TAXONOMY) {
    if (e.key === 'CONSENT' && f.kind !== 'checkbox') continue;
    if (e.key !== 'CONSENT' && f.kind === 'checkbox') continue;
    for (const [sig, pe, pc] of WEIGHTS) {
      const text = s[sig]; if (!text) continue;
      const m = matchSignal(e, text); if (!m) continue;
      const nt = m.syn.split(' ').length; const r = Math.min(1, m.ratio);
      const factor = nt >= 2 ? 0.8 + 0.2 * r : m.syn.length >= 8 ? 0.9 : m.syn.length >= 5 ? 0.7 + 0.3 * r : 0.55 + 0.45 * r;
      let p = m.exact ? pe : pc * factor; if (p <= 0) continue;
      if (negHit(e, text)) p *= 0.3;
      add(e.key, p, `${sig}${m.exact ? '=' : '~'}"${m.syn}"`, m.syn.length);
    }
  }
  if (f.kind === 'checkbox' && CONSENT_RX.test(s.label + ' ' + s.aria)) add('CONSENT', 0.95, 'declaration wording');

  let best: Mapping = none; let bestLen = 0;
  scores.forEach((v, key) => {
    const conf = Math.min(99, Math.round((1 - v.miss) * 100));
    if (conf > best.confidence || (conf === best.confidence && v.len > bestLen)) { best = { key, confidence: conf, reasons: v.reasons, source: v.reasons.some((r) => r.startsWith('autocomplete')) ? 'rule' : 'synonym' }; bestLen = v.len; }
  });

  // L3: semantic fallback when the dictionary is unsure
  if (best.confidence < BAND_REVIEW && f.kind !== 'checkbox') {
    const sm = primary ? semanticMatch(primary) : null;
    if (sm) { const c = Math.round(Math.min(0.85, 0.85 * sm.sim) * 100); if (c > best.confidence) best = { key: sm.key, confidence: c, reasons: [`semantic ≈ ${BY_KEY.get(sm.key)?.label}`], source: 'semantic' }; }
  }

  // Context-aware corrections
  if (best.key === 'PHONE' && (f.kind === 'select' || f.kind === 'combobox')) best = { ...best, key: 'PHONE_COUNTRY_CODE', confidence: Math.max(70, best.confidence - 8), reasons: [...best.reasons, 'dropdown next to phone'] };
  if (SALARY.has(best.key) && (f.kind === 'select' || f.kind === 'combobox') && /^(inr|usd|eur|gbp|aed|cad|aud|rs|\$|₹)?$/i.test((s.placeholder || '').trim()) ) best = { ...best, key: 'CURRENCY', reasons: [...best.reasons, 'currency dropdown'] };
  if (SALARY.has(best.key) && f.options.length > 0 && f.options.every((o) => /^[A-Za-z]{3}\b/.test(o) && o.length <= 12)) best = { ...best, key: 'CURRENCY', reasons: [...best.reasons, 'currency options'] };
  if (best.key === 'NOTICE_PERIOD' && f.options.length === 2 && f.options.every((o) => /^(yes|no)$/i.test(o.trim()))) best = { ...best, key: 'SERVING_NOTICE', confidence: Math.max(70, best.confidence - 5), reasons: [...best.reasons, 'yes/no options'] };
  if (best.key === 'COUNTRY' && f.options.length === 0 && f.kind === 'combobox' && /code|phone/.test(s.label + s.id + s.name)) best = { ...best, key: 'PHONE_COUNTRY_CODE' };

  // Custom saved Q&A: fuzzy match long free-text questions (e.g. "What is your biggest achievement?")
  if (best.confidence < BAND_REVIEW && (f.kind === 'textarea' || f.kind === 'text') && ctx.qa?.length && primary.length > 12) {
    const q = toks(primary); let bi = -1, bs = 0;
    ctx.qa.forEach((qa, i) => { const t = toks(qa.q); if (!t.size || !q.size) return; let n = 0; t.forEach((w) => q.has(w) && n++); const sim = n / (t.size + q.size - n); if (sim > bs) { bs = sim; bi = i; } });
    if (bi >= 0 && bs >= 0.5) best = { key: 'CUSTOM_QA', confidence: Math.round(60 + bs * 30), reasons: [`similar to saved question #${bi + 1}`], source: 'semantic', meta: { qaIndex: bi } };
  }

  if (BY_KEY.get(best.key)?.sensitive) best.confidence = Math.min(best.confidence, 89); // user must glance at salary / legal answers
  if (best.key === 'DEMOGRAPHIC' || best.key === 'CONSENT') best.confidence = Math.min(best.confidence, 89);
  if (best.confidence < 40) return none;
  return best;
}

export const bandOf = (c: number) => (c >= BAND_HIGH ? 'high' : c >= BAND_REVIEW ? 'review' : 'unknown') as 'high' | 'review' | 'unknown';
