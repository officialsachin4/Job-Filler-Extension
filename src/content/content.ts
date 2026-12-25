// Content-script orchestrator. One instance per frame (injected on demand by the popup, or always-on if the user opted in).
// detect (detector) → map (mapper) → resolve (values) → fill (filler) → show (overlay) → report (popup).
import type { Report, ReportItem, Settings, Profile, FieldInfo, Mapping, Resolved } from '../shared/types';
import { collectFields, describeFrames } from './detector';
import { mapField, bandOf } from './mapper';
import { resolveValue, missingNote } from './values';
import { fillField, attachFile } from './filler';
import { Overlay, type OverlayItem } from './overlay';
import { extractJob, matchJob } from './job';
import { BY_KEY } from '../shared/taxonomy';
import { hash } from '../shared/text';

interface Ctx { profile: Profile; settings: Settings; docs: { resume: boolean; coverLetter: boolean; additional: number }; session: boolean; stamp: string }
interface Analyzed { field: FieldInfo; mapping: Mapping; band: 'high' | 'review' | 'unknown'; resolved: Resolved | null; status: 'pending' | 'filled' | 'review' | 'failed' | 'ignored'; note?: string; aiTried?: boolean }

const PATH: Record<string, string> = { FIRST_NAME: 'personal.firstName', LAST_NAME: 'personal.lastName', MIDDLE_NAME: 'personal.middleName', FULL_NAME: 'personal.fullName', EMAIL: 'personal.email', PHONE: 'personal.phone',
  PHONE_COUNTRY_CODE: 'personal.phoneCountryCode', DOB: 'personal.dob', GENDER: 'personal.gender', ADDRESS: 'personal.address', CITY: 'personal.city', STATE: 'personal.state', COUNTRY: 'personal.country',
  POSTAL_CODE: 'personal.postalCode', CURRENT_LOCATION: 'personal.currentLocation', LINKEDIN: 'personal.linkedin', GITHUB: 'personal.github', WEBSITE: 'personal.website', PORTFOLIO: 'personal.portfolio',
  CURRENT_COMPANY: 'professional.currentCompany', CURRENT_TITLE: 'professional.currentTitle', TOTAL_EXPERIENCE: 'professional.yearsExperience', SKILLS: 'professional.skills',
  CURRENT_SALARY: 'preferences.currentSalary', EXPECTED_SALARY: 'preferences.expectedSalary', NOTICE_PERIOD: 'preferences.noticePeriodDays', JOINING_TIME: 'preferences.noticePeriodDays',
  SERVING_NOTICE: 'preferences.servingNotice', OFFER_IN_HAND: 'preferences.offerInHand', RELOCATION: 'preferences.relocate', SPONSORSHIP: 'preferences.needsSponsorship', WORK_AUTHORIZATION: 'preferences.workAuthorized',
  WHY_COMPANY: 'answers.whyCompany', WHY_ROLE: 'answers.whyRole', WHY_HIRE: 'answers.whyHire', ABOUT_YOU: 'answers.aboutYou', RESUME: 'resume', COVER_LETTER: 'coverLetter.text' };

const W = window as any;
if (!W.__jobfillAI) { W.__jobfillAI = true; main(); }

function main() {
  let ctx: Ctx | null = null; const map = new Map<HTMLElement, Analyzed>();
  const overlay = new Overlay(document); let observer: MutationObserver | null = null; let timer = 0; let url = location.href; let session = false;
  const send = <T,>(msg: unknown): Promise<T | null> => chrome.runtime.sendMessage(msg).catch(() => null);

  async function loadCtx() {
    const c = await send<Ctx>({ type: 'GET_CONTEXT' }); if (!c) throw new Error('no-context');
    if (!ctx || ctx.stamp !== c.stamp) map.clear(); ctx = c; session = session || c.session;
  }
  const consentApproved = (f: FieldInfo) => ctx!.profile.consentPhrases.some((p) => p.trim() && (f.signals.label + ' ' + f.signals.aria).includes(p.trim().toLowerCase()));

  function register(f: FieldInfo, m: Mapping) {
    let resolved = m.key === 'UNKNOWN' ? null : resolveValue(m, f, ctx!.profile);
    if (m.key === 'CONSENT' && consentApproved(f)) resolved = { text: 'Yes', kind: 'bool', bool: true }; // only phrases the user explicitly whitelisted
    map.set(f.el, { field: f, mapping: m, band: bandOf(m.confidence), resolved, status: 'pending' });
  }

  async function analyze(): Promise<number> {
    if (location.href !== url) { url = location.href; map.clear(); overlay.clear(); }
    let added = 0;
    for (const f of collectFields(document)) { if (map.has(f.el)) continue; register(f, mapField(f, { qa: ctx!.profile.qa })); added++; }
    map.forEach((a, el) => { if (!el.isConnected) map.delete(el); });
    await aiAssist(); return added;
  }

  /** Level 4 (optional): only label/placeholder/options leave the browser — never profile values. */
  async function aiAssist() {
    const s = ctx!.settings; if (s.aiProvider === 'none' || s.localOnly) return;
    let budget = 12;
    for (const a of map.values()) {
      if (budget <= 0) break; if (a.aiTried || a.mapping.confidence >= 70 || a.field.kind === 'file' || a.field.kind === 'checkbox') continue;
      a.aiTried = true; budget--;
      const r = await send<{ key: string; confidence: number }>({ type: 'AI_CLASSIFY', field: { label: a.field.signals.label, placeholder: a.field.signals.placeholder, aria: a.field.signals.aria, name: a.field.signals.name, options: a.field.options.slice(0, 30), kind: a.field.kind } });
      if (r && r.key !== 'UNKNOWN' && BY_KEY.has(r.key)) {
        const m: Mapping = { key: r.key, confidence: Math.min(79, Math.max(70, r.confidence)), reasons: ['AI suggestion'], source: 'ai' };
        a.mapping = m; a.band = bandOf(m.confidence); a.resolved = resolveValue(m, a.field, ctx!.profile);
      }
    }
  }

  const live = () => Array.from(map.values()).filter((a) => a.status !== 'ignored');
  const needsClick = (a: Analyzed) => a.field.kind === 'file';
  const fillable = (a: Analyzed) => a.band !== 'unknown' && !!a.resolved && !needsClick(a);

  async function fillAll() {
    for (const a of live()) {
      if (a.status !== 'pending' || !fillable(a)) continue;
      const r = await fillField(a.field, a.resolved!);
      a.status = r.ok ? (a.band === 'high' ? 'filled' : 'review') : 'failed'; a.note = r.reason;
    }
  }

  function note(a: Analyzed): string { return a.note || (a.mapping.key === 'UNKNOWN' ? 'No mapping found' : !a.resolved ? missingNote(a.mapping.key) : ''); }
  const lab = (a: Analyzed) => a.field.displayLabel.slice(0, 40);
  const manual = (a: Analyzed) => ({ label: 'Enter manually', run: () => { overlay.removeItem(a.field.el); (a.field.el as HTMLElement).focus?.(); a.status = 'ignored'; } });
  const ignore = (a: Analyzed) => ({ label: 'Ignore', run: () => { a.status = 'ignored'; overlay.removeItem(a.field.el); } });

  function showAnalysis() {
    overlay.show(live().map((a): OverlayItem => ({
      el: a.field.el, status: a.band, text: a.mapping.key === 'UNKNOWN' ? `${lab(a)} · no mapping` : `${lab(a)} → ${PATH[a.mapping.key] || a.mapping.key} · ${a.mapping.confidence}%`,
      detail: a.mapping.key === 'UNKNOWN' ? 'No mapping found. Signals: ' + [a.field.signals.label, a.field.signals.placeholder, a.field.signals.name].filter(Boolean).join(' / ')
        : `Mapped to: profile.${PATH[a.mapping.key] || a.mapping.key}  ·  Confidence ${a.mapping.confidence}%  ·  via ${a.mapping.source}. Evidence: ${a.mapping.reasons.slice(0, 4).join(', ')}`
    })), true);
  }

  /** After filling, nothing is highlighted except (a) fields that failed and (b) file inputs, which get an "Attach file" button. */
  const anchorOf = (el: HTMLElement): HTMLElement => { // hidden <input type=file> → use its visible wrapper
    for (let n: HTMLElement | null = el, i = 0; n && i < 4; n = n.parentElement, i++) { const r = n.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return n; }
    return el;
  };
  function fileActions(a: Analyzed) {
    const d = ctx!.docs; const el = a.field.el as HTMLInputElement; const acts: { label: string; run: () => void }[] = [];
    const add = (label: string, slot: string, index = 0) => acts.push({ label, run: async () => { const r = await send<{ name: string; mime: string; b64: string }>({ type: 'GET_DOC', slot, index }); if (r) attachFile(el, r.name, r.mime, r.b64); } });
    const order = a.mapping.key === 'COVER_LETTER' ? ['coverLetter', 'resume', 'additional'] : a.mapping.key === 'ADDITIONAL_DOCUMENT' ? ['additional', 'resume', 'coverLetter'] : ['resume', 'coverLetter', 'additional'];
    for (const slot of order) {
      if (slot === 'additional') for (let i = 0; i < Math.min(d.additional, 3); i++) add(`Use additional document ${i + 1}`, 'additional', i);
      else if (slot === 'resume' && d.resume) add('Use my resume', 'resume'); else if (slot === 'coverLetter' && d.coverLetter) add('Use my cover letter', 'coverLetter');
    }
    return acts;
  }
  function showResults() {
    const items: OverlayItem[] = [];
    for (const a of live()) {
      if (a.field.kind === 'file') {
        const acts = fileActions(a);
        items.push({ el: anchorOf(a.field.el), status: 'action', plain: true, text: '📎 Attach file', detail: acts.length ? 'Browsers require a click to attach files. Pick one of your saved documents:' : 'No saved documents yet. Add them in Job Auto Applier → Documents.', actions: [...acts, { label: 'Choose file myself', run: () => overlay.removeItem(anchorOf(a.field.el)) }] });
      } else if (a.status === 'failed') {
        items.push({ el: a.field.el, status: 'failed', text: `✕ ${lab(a)}`, detail: 'Could not fill this field automatically. ' + (a.note || ''), actions: [manual(a), ignore(a)] });
      }
    }
    overlay.show(items, false);
  }

  function buildReport(cmd: string): Report {
    const items: ReportItem[] = []; let high = 0, review = 0, unknown = 0, filled = 0, failed = 0;
    for (const a of live()) {
      const base = { label: a.field.displayLabel, key: a.mapping.key, conf: a.mapping.confidence };
      if (a.status === 'filled') { filled++; items.push({ ...base, status: 'filled' }); }
      else if (a.status === 'review') { filled++; review++; items.push({ ...base, status: 'review', note: 'Filled — please check' }); }
      else if (a.status === 'failed') { failed++; review++; items.push({ ...base, status: 'failed', note: 'Could not fill this field automatically.' }); }
      else if (a.band === 'unknown' || a.mapping.key === 'UNKNOWN') { unknown++; items.push({ ...base, status: 'unknown', note: 'Not recognized' }); }
      else if (a.band === 'high' && fillable(a)) { high++; items.push({ ...base, status: 'high' }); }
      else { review++; items.push({ ...base, status: 'review', note: needsClick(a) ? 'Needs your click' : note(a) }); }
    }
    const mapped = items.filter((i) => i.status !== 'unknown').length;
    const job = extractJob(document) || undefined;
    return { cmd, url: location.href, isTop: window === window.top, detected: items.length, high, review, unknown, filled, failed, items, job,
      formDetected: mapped >= 3 || (mapped >= 2 && live().some((a) => a.field.kind === 'file')), frames: describeFrames(document),
      match: job && ctx!.settings.showJobMatch ? matchJob(job, ctx!.profile) : undefined };
  }

  // MutationObserver: debounced, only reacts to *added form controls*, ignores our own overlay (it is outside <body>), and each field is processed once → no loops.
  const SEL = 'input,select,textarea,[role=combobox],[role=radio],button,[aria-haspopup=listbox]';
  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((muts) => {
      if (timer) return;
      const relevant = muts.some((m) => Array.from(m.addedNodes).some((n) => n.nodeType === 1 && ((n as Element).matches?.(SEL) || (n as Element).querySelector?.(SEL))));
      if (!relevant) return;
      timer = window.setTimeout(async () => {
        timer = 0; if (!ctx) return;
        const added = await analyze(); if (!added || !session) return;
        if (ctx.settings.autoFillHigh) { await fillAll(); showResults(); }
        else overlay.toast(`${added} new field${added > 1 ? 's' : ''} detected on this step.`, [{ label: 'Continue Autofill', run: () => void handle('FILL') }, { label: 'Dismiss', run: () => {} }]);
      }, 500);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  async function handle(cmd: string) {
    try {
      if (cmd === 'CLEAR') { overlay.clear(); return; }
      await loadCtx(); if (!ctx!.settings.enabled) return;
      await analyze(); startObserver();
      if (cmd === 'ANALYZE') { showAnalysis(); overlay.toast('Analysis overlay: each box shows what a field maps to.', [{ label: 'Clear', run: () => overlay.clear() }], 60000); }
      if (cmd === 'FILL') { await fillAll(); showResults(); session = true; void send({ type: 'SET_SESSION', active: true }); }
      const rep = buildReport(cmd);
      if (rep.detected > 0 || rep.isTop) void chrome.runtime.sendMessage({ type: 'REPORT', report: rep }).catch(() => {});
    } catch { /* never crash the host page; errors carry no personal data */ }
  }

  chrome.runtime.onMessage.addListener((msg) => { if (msg?.type === 'JF_CMD' && typeof msg.cmd === 'string') void handle(msg.cmd); return false; });

  // Always-on mode (opt-in): quietly detect an application form and offer help; never fills without a click.
  void (async () => {
    try {
      await loadCtx(); if (!ctx!.settings.alwaysOn || !ctx!.settings.enabled) return;
      await new Promise((r) => setTimeout(r, 1800)); await analyze();
      const rep = buildReport('SCAN'); if (!rep.formDetected) return; startObserver();
      overlay.toast(session ? 'Next step detected.' : 'Job Auto Applier found an application form.', [{ label: session ? 'Continue Autofill' : 'Autofill', run: () => void handle('FILL') }, { label: 'Analyze', run: () => void handle('ANALYZE') }, { label: 'Dismiss', run: () => {} }], 12000);
    } catch { /* ignore */ }
  })();
  void hash;
}
