// Framework-safe value setting + per-kind fill strategies. Never clicks Submit / Next.
import type { FieldInfo, Resolved } from '../shared/types';
import { matchOption } from './options';
import { sleep, norm } from '../shared/text';
import { OVERLAY_ID } from './detector';

export interface FillResult { ok: boolean; reason?: string; unchanged?: boolean }
const win = (el: Element) => el.ownerDocument.defaultView as (Window & typeof globalThis);

/**
 * React/Vue/Angular track the value through an instance-level setter ("value tracker").
 * Assigning `el.value = x` updates that tracker, so the framework thinks nothing changed and ignores the event.
 * Calling the *prototype's* native setter bypasses the tracker, so the following `input` event is seen as a real edit.
 */
export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const w = win(el);
  const proto = el instanceof w.HTMLTextAreaElement ? w.HTMLTextAreaElement.prototype : el instanceof w.HTMLSelectElement ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value); else el.value = value;
}
export function fireEvents(el: HTMLElement, value: string) {
  const w = win(el);
  el.dispatchEvent(new w.FocusEvent('focus')); el.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
  el.dispatchEvent(new w.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value }));
  el.dispatchEvent(new w.Event('change', { bubbles: true }));
  el.dispatchEvent(new w.FocusEvent('blur')); el.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true }));
}
const mouse = (el: Element, types = ['mousedown', 'mouseup', 'click']) => types.forEach((t) => el.dispatchEvent(new (win(el).MouseEvent)(t, { bubbles: true, cancelable: true, composed: true })));
const key = (el: Element, k: string, code: number) => ['keydown', 'keypress', 'keyup'].forEach((t) => el.dispatchEvent(new (win(el).KeyboardEvent)(t, { key: k, code: k, keyCode: code, which: code, bubbles: true, cancelable: true })));

function fillText(f: FieldInfo, r: Resolved): FillResult {
  const el = f.el as HTMLInputElement | HTMLTextAreaElement;
  if (el.value && norm(el.value) === norm(r.text)) return { ok: true, unchanged: true };
  if (el.value && el.value.trim() !== '' && f.kind !== 'date') return { ok: false, reason: 'Already has your own text — left untouched' };
  setNativeValue(el, r.text); fireEvents(el, r.text);
  return el.value ? { ok: true } : { ok: false, reason: 'Page rejected the value' };
}

async function fillTagInput(f: FieldInfo, r: Resolved): Promise<FillResult> {
  const el = f.el as HTMLInputElement; let n = 0;
  for (const skill of (r.list || []).slice(0, 12)) {
    setNativeValue(el, skill); fireEvents(el, skill); await sleep(40);
    key(el, 'Enter', 13); await sleep(60); n++;
  }
  return n ? { ok: true } : { ok: false, reason: 'No skills in profile' };
}
const isTagInput = (f: FieldInfo) => f.kind === 'text' && /enter|add (new )?skill|type the skill|press enter/i.test((f.el.getAttribute('placeholder') || '') + f.signals.aria);

function fillSelect(f: FieldInfo, r: Resolved): FillResult {
  const el = f.el as HTMLSelectElement; const opts = Array.from(el.options);
  const idx = matchOption(opts.map((o) => o.text), r);
  if (idx < 0) return { ok: false, reason: `No option matches "${r.text}"` };
  if (el.selectedIndex === idx) return { ok: true, unchanged: true };
  setNativeValue(el, opts[idx].value); fireEvents(el, opts[idx].value); return { ok: true };
}

function fillGroup(f: FieldInfo, r: Resolved): FillResult {
  const idx = matchOption(f.options, r);
  if (idx < 0) return { ok: false, reason: `No option matches "${r.text}"` };
  const target = f.members[idx] as HTMLInputElement;
  if (f.kind === 'checkboxGroup') f.members.forEach((m, i) => { if (i !== idx && (m as HTMLInputElement).checked && r.kind === 'days') mouse(m, ['click']); }); // single-choice buckets
  if (!target.checked) target.click();
  return { ok: true };
}

function fillChoice(f: FieldInfo, r: Resolved): FillResult {
  const idx = matchOption(f.options, r); if (idx < 0) return { ok: false, reason: 'No Yes/No option found' };
  const t = f.members[idx];
  if (t.getAttribute('aria-pressed') === 'true' || t.getAttribute('aria-checked') === 'true' || /\b(active|selected|checked)\b/.test(t.className)) return { ok: true, unchanged: true };
  mouse(t); return { ok: true };
}

const OPTION_SEL = '[role=option],li[class*=option],div[class*=option],[class*=menu] [class*=option],ul[class*=dropdown] li,[role=listbox] li,datalist option';
function findOptions(f: FieldInfo): HTMLElement[] {
  const doc = f.el.ownerDocument; const ids = (f.el.getAttribute('aria-controls') || f.el.getAttribute('aria-owns') || '').split(/\s+/).filter(Boolean);
  let list: HTMLElement[] = [];
  for (const id of ids) { const box = doc.getElementById(id); if (box) list.push(...(Array.from(box.querySelectorAll('[role=option],li,div')) as HTMLElement[])); }
  if (!list.length) list = Array.from(doc.querySelectorAll(OPTION_SEL)) as HTMLElement[];
  return list.filter((o) => !o.closest(`#${OVERLAY_ID}`) && (o.textContent || '').trim() && !o.hasAttribute('hidden') && o.children.length < 6);
}
const ownText = (el: HTMLElement) => (((el as HTMLInputElement).value || '') + ' ' + (el.textContent || '')).replace(/\s+/g, ' ').trim();
async function waitOptions(f: FieldInfo, ms: number): Promise<HTMLElement[]> {
  const t = Date.now();
  while (Date.now() - t < ms) { const o = findOptions(f); if (o.length) return o; await sleep(100); }
  return [];
}
/** Custom dropdowns / search-as-you-type pickers. Handles: already-selected values, lazy-loaded options, typing to filter, several candidate queries. */
async function fillCombobox(f: FieldInfo, r: Resolved): Promise<FillResult> {
  const el = f.el; const input = (el.tagName === 'INPUT' ? el : el.querySelector('input')) as HTMLInputElement | null;
  const cur = ownText(el);
  if (cur && !/^(select|choose|search|type|please)/i.test(cur) && matchOption([cur], r) === 0) return { ok: true, unchanged: true };
  el.focus?.(); mouse(el); if (input) key(input, 'ArrowDown', 40);
  let opts = await waitOptions(f, 700); let typed = false;
  const queries = input ? Array.from(new Set([r.text, ...(r.alts || [])].filter(Boolean))).slice(0, 3) : [];
  for (let q = 0; q < queries.length; q++) {
    let idx = matchOption(opts.map((o) => (o.textContent || '').trim()), r);
    if (idx >= 0) break;
    typed = true; setNativeValue(input!, queries[q].slice(0, 40)); fireEvents(input!, queries[q]);
    opts = await waitOptions(f, 1500);
  }
  const idx = matchOption(opts.map((o) => (o.textContent || '').trim()), r);
  if (idx < 0) {
    if (typed && input) { setNativeValue(input, ''); fireEvents(input, ''); }
    key(el, 'Escape', 27); return { ok: false, reason: opts.length ? `No option matches "${r.text}"` : 'Dropdown did not open' };
  }
  mouse(opts[idx]); await sleep(120); return { ok: true };
}

/** Public entry point. Never throws — failures come back as {ok:false}. */
export async function fillField(f: FieldInfo, r: Resolved): Promise<FillResult> {
  try {
    switch (f.kind) {
      case 'text': return isTagInput(f) && r.kind === 'list' ? await fillTagInput(f, r) : fillText(f, r);
      case 'textarea': case 'date': return fillText(f, r);
      case 'select': return fillSelect(f, r);
      case 'radio': case 'checkboxGroup': return fillGroup(f, r);
      case 'choice': return fillChoice(f, r);
      case 'combobox': return await fillCombobox(f, r);
      case 'checkbox': {
        const cb = f.el as HTMLInputElement;
        if (r.kind === 'bool' && r.bool && !cb.checked) cb.click();
        return { ok: true };
      }
      default: return { ok: false, reason: 'Files need your click' };
    }
  } catch { return { ok: false, reason: 'Could not fill this field automatically.' }; }
}

/** Attach the stored resume to <input type=file>. Only called from a real user click on the badge. */
export function attachFile(input: HTMLInputElement, name: string, mime: string, b64: string): boolean {
  try {
    const bin = atob(b64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const w = win(input); const dt = new w.DataTransfer(); dt.items.add(new w.File([bytes], name, { type: mime }));
    input.files = dt.files; input.dispatchEvent(new w.Event('input', { bubbles: true })); input.dispatchEvent(new w.Event('change', { bubbles: true }));
    return input.files.length > 0;
  } catch { return false; }
}
