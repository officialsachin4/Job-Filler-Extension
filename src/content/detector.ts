// Form detection: finds every fillable control and gathers the text clues (Signals) about it.
import type { FieldInfo, FieldKind, Signals } from '../shared/types';
import { norm, clip, hash } from '../shared/text';
import { BLOCKED_FIELD } from '../shared/taxonomy';

const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'password', 'search', 'range', 'color']);
const CONTROL = 'input,select,textarea,[role=combobox],[role=listbox]';
const YESNO = /^(yes|no)$/i;
export const OVERLAY_ID = 'jobfill-ai-overlay';

/** querySelectorAll that also walks open shadow roots (some ATS widgets use them). */
export function queryDeep(root: ParentNode, sel: string, out: Element[] = [], depth = 0): Element[] {
  root.querySelectorAll(sel).forEach((e) => out.push(e));
  if (depth < 4) root.querySelectorAll('*').forEach((e) => { const sr = (e as HTMLElement).shadowRoot; if (sr) queryDeep(sr, sel, out, depth + 1); });
  return out;
}
const text = (el: Element | null): string => clip((el?.textContent || '').replace(/\s+/g, ' ').trim(), 300);
const hasControl = (el: Element) => !!el.querySelector(CONTROL) || el.matches(CONTROL);

export function isHidden(el: Element): boolean {
  const view = el.ownerDocument.defaultView; if (!view) return false;
  for (let n: Element | null = el, i = 0; n && i < 12; n = n.parentElement, i++) {
    if (n.hasAttribute('hidden') && n.tagName !== 'INPUT') return true;
    const cs = view.getComputedStyle(n);
    if (cs.display === 'none' || (i === 0 && cs.visibility === 'hidden')) return true;
  }
  return false;
}

/** Short text that sits *before* the control: label div, legend, preceding sibling — works for table, flex and grid layouts. */
function precedingText(el: Element): string {
  let branch: Element = el;
  for (let depth = 0; depth < 5 && (branch.parentElement || branch.parentNode); depth++) {
    const parent = (branch.parentElement || branch.parentNode) as Element;
    const kids = Array.from(parent.children); const idx = kids.indexOf(branch);
    for (let i = idx - 1; i >= 0 && i >= idx - 4; i--) {
      const k = kids[i]; const t = text(k);
      if (k.id === OVERLAY_ID || !/[A-Za-z]{2}/.test(t) || t.length > 180 || hasControl(k)) continue;
      return t;
    }
    const ps = parent.previousElementSibling ?? null; // label column of a two-column row
    if (ps) { const t = text(ps); if (t && t.length <= 180 && !hasControl(ps)) return t; }
    if (!parent.matches || parent.matches('fieldset,form,[role=dialog],body')) break;
    branch = parent;
  }
  return '';
}

function labelOf(el: HTMLElement): string {
  const doc = el.ownerDocument; const parts: string[] = [];
  const by = el.getAttribute('aria-labelledby');
  if (by) by.split(/\s+/).forEach((id) => parts.push(text(doc.getElementById(id))));
  const labels = (el as HTMLInputElement).labels ? Array.from((el as HTMLInputElement).labels!) : [];
  if (!labels.length && el.id) { try { doc.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach((l) => labels.push(l as HTMLLabelElement)); } catch { /* ignore */ } }
  labels.forEach((l) => parts.push(text(l)));
  const wrap = el.closest('label'); if (wrap && !labels.includes(wrap as HTMLLabelElement)) parts.push(text(wrap));
  let t = parts.filter(Boolean).join(' ');
  if (!t) t = precedingText(el);
  return t;
}

function sectionOf(el: Element): string {
  const fs = el.closest('fieldset'); const lg = fs?.querySelector('legend'); if (lg) return text(lg);
  let n: Element | null = el;
  for (let i = 0; n && i < 6; i = i + 1, n = n.parentElement) {
    let s: Element | null = n.previousElementSibling;
    for (let j = 0; s && j < 6; j++, s = s.previousElementSibling) if (/^H[1-6]$/.test(s.tagName)) return text(s);
  }
  return '';
}

function optionTexts(el: HTMLElement): string[] {
  if (el instanceof (el.ownerDocument.defaultView as any).HTMLSelectElement)
    return Array.from((el as HTMLSelectElement).options).filter((o) => o.value !== '' || o.text.trim()).map((o) => o.text.trim()).filter((t) => t && !/^(select|choose|please select|--+)/i.test(t));
  return [];
}

function signalsFor(el: HTMLElement, kind: FieldKind, label?: string, options: string[] = []): Signals {
  const g = (a: string) => el.getAttribute(a) || '';
  const extra = ['data-automation-id', 'data-testid', 'data-qa', 'data-field', 'data-name', 'formcontrolname', 'ng-model', 'v-model', 'data-test'].map(g).join(' ');
  const own = text(el); // placeholder-like text of custom dropdowns ("Select Week")
  return {
    name: norm(g('name').replace(/^.*\[([^\]]+)\]\s*$/, '$1')), id: norm(g('id')), label: norm(label ?? labelOf(el)),
    placeholder: norm(g('placeholder') || (kind === 'combobox' && el.tagName !== 'INPUT' ? own : '')),
    aria: norm(g('aria-label') + ' ' + g('title')), autocomplete: g('autocomplete').toLowerCase(),
    type: g('type').toLowerCase(), attrs: norm(extra + ' ' + g('class').split(/\s+/).filter((c) => c.length < 30).join(' ')),
    nearby: norm(clip(text(el.parentElement), 160)), section: norm(sectionOf(el)), options
  };
}
const info = (el: HTMLElement, kind: FieldKind, signals: Signals, members: HTMLElement[] = [el], options: string[] = signals.options): FieldInfo => ({
  uid: hash([el.tagName, signals.type, signals.name, signals.id, signals.label, signals.placeholder].join('|')), kind, el, members, signals, options,
  displayLabel: (signals.label || signals.aria || signals.placeholder || signals.name || signals.id || 'Unlabelled field').replace(/\b\w/g, (c) => c.toUpperCase())
});

function groupQuestion(members: HTMLElement[]): string {
  const first = members[0];
  const grp = first.closest('fieldset,[role=radiogroup],[role=group]');
  const lg = grp?.querySelector('legend'); if (lg) return text(lg);
  const al = grp?.getAttribute('aria-label') || ''; if (al) return al;
  const lb = grp?.getAttribute('aria-labelledby'); if (lb) { const t = text(first.ownerDocument.getElementById(lb)); if (t) return t; }
  let common: Element | null = first.parentElement;
  while (common && !members.every((m) => common!.contains(m))) common = common.parentElement;
  return precedingText(first) || (common ? precedingText(common) : '');
}

export function collectFields(root: ParentNode = document): FieldInfo[] {
  const out: FieldInfo[] = []; const claimed = new Set<Element>();
  const claim = (...els: Element[]) => els.forEach((e) => claimed.add(e));
  const all = queryDeep(root, 'input,select,textarea,[role=combobox],[aria-haspopup=listbox],[role=radio],[role=checkbox]') as HTMLElement[];

  // 1. Radio groups
  const radios = all.filter((e): e is HTMLInputElement => e.tagName === 'INPUT' && (e as HTMLInputElement).type === 'radio');
  const rGroups = new Map<string, HTMLInputElement[]>();
  radios.forEach((r) => { const k = (r.form ? 'f' : '') + (r.name || r.id || hash(r.outerHTML)); (rGroups.get(k) || rGroups.set(k, []).get(k)!).push(r); });
  rGroups.forEach((members) => {
    if (members.every(isHidden)) return;
    const opts = members.map((m) => labelOf(m) || m.value);
    const s = signalsFor(members[0], 'radio', groupQuestion(members), opts);
    s.name = norm(members[0].name); out.push(info(members[0], 'radio', s, members, opts)); claim(...members);
  });

  // 2. Checkboxes: grouped when they share a name or container, otherwise single (consent etc.)
  const boxes = all.filter((e): e is HTMLInputElement => e.tagName === 'INPUT' && (e as HTMLInputElement).type === 'checkbox' && !claimed.has(e) && !isHidden(e));
  const bGroups = new Map<Element | string, HTMLInputElement[]>();
  boxes.forEach((b) => {
    const container = b.closest('fieldset,[role=group]') || (b.name ? (b.form || b.ownerDocument).querySelectorAll(`input[type=checkbox][name="${CSS.escape(b.name)}"]`).length > 1 ? 'n:' + b.name : null : null) ||
      [b.parentElement?.parentElement, b.parentElement?.parentElement?.parentElement].find((c) => c && c.querySelectorAll('input[type=checkbox]').length > 1 && c.querySelectorAll('input[type=checkbox]').length <= 8) || null;
    const k = container || b; (bGroups.get(k) || bGroups.set(k, []).get(k)!).push(b);
  });
  bGroups.forEach((members) => {
    if (members.length === 1) { const b = members[0]; const s = signalsFor(b, 'checkbox'); out.push(info(b, 'checkbox', s)); claim(b); return; }
    const opts = members.map((m) => labelOf(m) || m.value);
    const s = signalsFor(members[0], 'checkboxGroup', groupQuestion(members), opts);
    out.push(info(members[0], 'checkboxGroup', s, members, opts)); claim(...members);
  });

  // 3. Yes/No button groups (non-input toggles such as <div><button>Yes</button><button>No</button></div>)
  const toggles = queryDeep(root, 'button,[role=button],[role=radio],[role=tab],li,label,div,span').filter((e) => {
    if (e.id === OVERLAY_ID || claimed.has(e) || e.querySelector('input,select,textarea')) return false;
    return YESNO.test(text(e)) && !(e.parentElement && YESNO.test(text(e.parentElement)));
  }) as HTMLElement[];
  const tGroups = new Map<Element, HTMLElement[]>();
  toggles.forEach((t) => { const p = t.parentElement; if (p) (tGroups.get(p) || tGroups.set(p, []).get(p)!).push(t); });
  tGroups.forEach((members, parent) => {
    const t = members.map((m) => text(m).toLowerCase());
    if (!(t.includes('yes') && t.includes('no')) || parent.children.length > 4 || isHidden(parent)) return;
    const ph = parent as HTMLElement; const s = signalsFor(ph, 'choice', precedingText(ph), members.map((m) => text(m)));
    out.push(info(ph, 'choice', s, members)); claim(parent, ...members, ...Array.from(parent.querySelectorAll('*')));
  });

  // 4. Everything else
  for (const el of all) {
    if (claimed.has(el) || el.closest(`#${OVERLAY_ID}`)) continue;
    const tag = el.tagName; const type = (el.getAttribute('type') || '').toLowerCase();
    const role = el.getAttribute('role');
    if (tag === 'INPUT' && (SKIP_TYPES.has(type) || type === 'radio' || type === 'checkbox')) continue;
    if (role === 'radio' || role === 'checkbox') continue;
    if (tag === 'INPUT' && type !== 'file' && isHidden(el)) continue;
    if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA' && isHidden(el)) continue;
    if ((el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly) continue;
    const hint = [el.getAttribute('name'), el.id, el.getAttribute('autocomplete'), el.getAttribute('aria-label'), el.getAttribute('placeholder')].join(' ');
    if (BLOCKED_FIELD.test(hint) || /^(cc-|one-time|new-password|current-password)/.test(el.getAttribute('autocomplete') || '')) continue;
    // hidden helper inputs inside a custom combobox wrapper
    const wrap = tag === 'INPUT' ? el.closest('[role=combobox],[aria-haspopup=listbox]') : null;
    if (wrap && wrap !== el && all.includes(wrap as HTMLElement)) continue;
    let kind: FieldKind = 'text';
    if (tag === 'SELECT') kind = 'select';
    else if (tag === 'TEXTAREA') kind = 'textarea';
    else if (type === 'file') kind = 'file';
    else if (type === 'date' || type === 'month') kind = 'date';
    else if (role === 'combobox' || el.getAttribute('aria-haspopup') === 'listbox' || el.hasAttribute('list') || el.getAttribute('aria-autocomplete') === 'list') kind = 'combobox';
    const opts = kind === 'select' ? optionTexts(el) : [];
    const s = signalsFor(el, kind, undefined, opts);
    if (kind === 'text' && /date|dd.?mm|mm.?dd|yyyy/.test(s.placeholder + ' ' + s.label + ' ' + s.name) && !/update|candidate/.test(s.name)) kind = /date|birth|dob|day/.test(s.label + s.name) ? 'date' : kind;
    if (!s.label && !s.placeholder && !s.aria && !s.name && !s.id && kind !== 'file') continue; // nothing to identify it
    out.push(info(el, kind, s, [el], opts));
  }
  return out;
}

/** Counts accessible vs cross-origin iframes (we never try to bypass the same-origin policy). */
export function describeFrames(doc: Document = document): { same: number; cross: number } {
  let same = 0, cross = 0;
  doc.querySelectorAll('iframe,frame').forEach((f) => { try { if ((f as HTMLIFrameElement).contentDocument) same++; else cross++; } catch { cross++; } });
  return { same, cross };
}
