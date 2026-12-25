// Option matching: chooses the best <option>/radio/dropdown entry for a profile value.
import { norm, hasPhrase } from '../shared/text';
import type { Resolved } from '../shared/types';

const GROUPS: string[][] = [
  ['india', 'in', 'ind', 'republic of india', 'bharat'],
  ['united states', 'us', 'usa', 'u s', 'united states of america', 'america'],
  ['united kingdom', 'uk', 'gb', 'gbr', 'great britain', 'england'],
  ['united arab emirates', 'uae', 'ae'], ['canada', 'ca', 'can'], ['australia', 'au', 'aus'], ['germany', 'de', 'deutschland'], ['singapore', 'sg'],
  ['male', 'man', 'm'], ['female', 'woman', 'f'], ['non binary', 'nonbinary', 'other', 'x'],
  ['prefer not to say', 'decline to answer', 'decline', 'not to disclose', 'rather not say', 'prefer not to disclose'],
  ['mobile', 'cell', 'cellular', 'mobile phone'], ['full time', 'fulltime', 'permanent', 'full-time'], ['part time', 'parttime'], ['contract', 'contractor', 'contractual'],
  ['remote', 'work from home', 'wfh'], ['onsite', 'on site', 'in office', 'office'], ['hybrid'],
  ['inr', 'rs', 'indian rupee'], ['usd', 'us dollar', 'dollar'], ['eur', 'euro'], ['gbp', 'pound']
];
const grpOf = (n: string) => GROUPS.find((g) => g.includes(n));

/** Converts "15 days or less", "1 month", "2 weeks", "immediate" → days. */
export function parseDuration(t: string): number | null {
  const n = norm(t); if (/immediate|right away|asap/.test(n)) return 0;
  const m = n.match(/(\d+(?:\.\d+)?)\s*(day|week|wk|month|mo|year|yr)?/); if (!m) return null;
  const v = parseFloat(m[1]); const u = m[2] || 'day';
  return Math.round(v * (/^(week|wk)/.test(u) ? 7 : /^(month|mo)/.test(u) ? 30 : /^(year|yr)/.test(u) ? 365 : 1));
}
/** "5-7 years" / "5+" / "less than 1" / "5" → [lo, hi]. */
export function parseRange(t: string): [number, number] | null {
  const n = norm(t).replace(/\byears?|yrs?\b/g, '').trim();
  let m = n.match(/^(?:less than|under|below|<)\s*(\d+)/); if (m) return [0, parseFloat(m[1]) - 0.01];
  m = n.match(/^(\d+(?:\.\d+)?)(?:\s+|\s*(?:to|and)\s*)(\d+(?:\.\d+)?)$/); if (m) return [parseFloat(m[1]), parseFloat(m[2])];
  m = t.match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/); if (m) return [parseFloat(m[1]), parseFloat(m[2])];
  m = n.match(/^(\d+(?:\.\d+)?)\s*(?:plus|more|above|and above|or more)?$/); if (m) return /plus|more|above/.test(n) || /\+/.test(t) ? [parseFloat(m[1]), 99] : [parseFloat(m[1]), parseFloat(m[1])];
  m = t.match(/(\d+)\s*\+/); if (m) return [parseFloat(m[1]), 99];
  return null;
}

function textScore(opt: string, targets: string[]): number {
  const o = norm(opt); if (!o) return 0; let best = 0;
  for (const raw of targets) {
    const t = norm(raw); if (!t) continue;
    if (o === t) return 1;
    const g = grpOf(t);
    if (g) {
      if (g.includes(o)) best = Math.max(best, 0.95);
      else if (g.some((a) => a.length >= 3 && hasPhrase(o, a))) best = Math.max(best, 0.85);
    }
    if (t.length >= 3 && (hasPhrase(o, t) || hasPhrase(t, o))) best = Math.max(best, 0.82);
    else if (t.length >= 3 && (o.startsWith(t) || t.startsWith(o)) && o.length >= 3) best = Math.max(best, 0.7);
    const ot = new Set(o.split(' ')), tt = t.split(' ');
    const inter = tt.filter((w) => ot.has(w)).length; const j = inter / (ot.size + tt.length - inter);
    best = Math.max(best, j * 0.9);
  }
  return best;
}

/** Returns the index of the best option or -1. */
export function matchOption(options: string[], r: Resolved): number {
  let best = -1, bestScore = 0.6;
  const consider = (i: number, s: number) => { if (s > bestScore) { bestScore = s; best = i; } };
  if (r.kind === 'bool') {
    options.forEach((o, i) => {
      const w = norm(o).split(' ')[0];
      const yes = /^(yes|y|true|yeah)$/.test(w) || /\b(i am|i do|i will|i have)\b/.test(norm(o)) && !/\bnot\b|\bno\b/.test(norm(o));
      const no = /^(no|n|false|nope)$/.test(w) || /\b(i am not|i do not|i don t|i will not|not)\b/.test(norm(o));
      if (r.bool && yes && !no) consider(i, 1); if (!r.bool && no) consider(i, 1);
    });
    return best;
  }
  if (r.kind === 'days' && r.days !== undefined) {
    const d = options.map((o) => ({ days: parseDuration(o), orLess: /or less|less than|upto|up to|within|<|under/i.test(o), orMore: /more than|\+|above|over/i.test(o) }));
    // nearest option wins; "or less" / "or more" buckets only count when they contain the value; ties prefer the longer period
    let cand = -1, cd = Infinity, cdays = -1;
    d.forEach((x, i) => {
      if (x.days === null) return;
      if (x.orLess && r.days! > x.days) return; if (x.orMore && r.days! < x.days) return;
      const gap = x.orLess || x.orMore ? 0 : Math.abs(x.days - r.days!);
      if (gap < cd || (gap === cd && x.days > cdays)) { cd = gap; cand = i; cdays = x.days; }
    });
    if (cand >= 0) return cand;
    // value larger than every bucket → last numeric option
    for (let i = d.length - 1; i >= 0; i--) if (d[i].days !== null) return i;
  }
  if ((r.kind === 'number' || r.kind === 'days') && (r.num !== undefined)) {
    options.forEach((o, i) => { const rg = parseRange(o); if (rg && r.num! >= rg[0] && r.num! <= rg[1]) consider(i, 0.95 - (rg[1] - rg[0] > 50 ? 0.05 : 0)); });
    if (best >= 0) return best;
  }
  const targets = [r.text, ...(r.alts || [])];
  options.forEach((o, i) => consider(i, textScore(o, targets)));
  return best;
}
