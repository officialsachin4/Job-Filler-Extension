// Popup: orchestrates injection → commands → aggregates per-frame reports → renders status. No personal values ever appear here.
import { getProfile, getSettings, saveProfile, addHistory, getDocMeta } from '../shared/storage';
import { completion } from '../shared/profile';
import type { Report, ReportItem } from '../shared/types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => $(id).classList.toggle('hidden', !on);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let tabId = 0; let tabUrl = ''; let last: Report | null = null; let busy = false;

async function injectAndRun(cmd: string, quietMs = 700, maxMs = 20000): Promise<Report[]> {
  const reports: Report[] = []; let lastAt = 0;
  const onMsg = (m: any) => { if (m?.type === 'REPORT' && m.report?.cmd === cmd) { reports.push(m.report); lastAt = Date.now(); } };
  chrome.runtime.onMessage.addListener(onMsg);
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] }); // frames we lack access to are skipped by Chrome
    await chrome.tabs.sendMessage(tabId, { type: 'JF_CMD', cmd });
    const start = Date.now();
    while (Date.now() - start < maxMs) { await sleep(150); if (reports.length && Date.now() - lastAt > quietMs) break; if (!reports.length && Date.now() - start > 2500) break; }
  } finally { chrome.runtime.onMessage.removeListener(onMsg); }
  return reports;
}
function merge(rs: Report[]): Report {
  const out: Report = { cmd: rs[0]?.cmd || '', url: tabUrl, isTop: true, detected: 0, high: 0, review: 0, unknown: 0, filled: 0, failed: 0, formDetected: false, items: [], frames: { same: 0, cross: 0 } };
  for (const r of rs) { out.detected += r.detected; out.high += r.high; out.review += r.review; out.unknown += r.unknown; out.filled += r.filled; out.failed += r.failed; out.formDetected ||= r.formDetected; out.items.push(...r.items); out.job ||= r.job; out.match ||= r.match; if (r.isTop) out.frames = r.frames; }
  return out;
}
function renderStatus(r: Report | null) {
  const d = $('detected'); d.className = 'pill ' + (r?.formDetected ? 'ok' : 'no'); d.textContent = r?.formDetected ? '✓ Form detected' : r ? 'No application form' : 'Unavailable';
  const f = r?.frames; show('frames', !!f && f.cross > 0);
  if (f && f.cross > 0) $('frames').textContent = `${f.cross} embedded frame${f.cross > 1 ? 's are' : ' is'} cross-origin and can't be read. Enable "Always-on" in Settings to include them (the browser will ask for permission).`;
  if (r?.job) {
    show('job'); $('jTitle').textContent = r.job.title; $('jCompany').textContent = [r.job.company, r.job.location].filter(Boolean).join(' · ');
    const sk = $('jSkills'); sk.replaceChildren(); const matched = new Set((r.match?.matched || []).map((x) => x.toLowerCase()));
    r.job.skills.slice(0, 14).forEach((s) => { const c = document.createElement('span'); c.className = 'chip' + (r.match ? (matched.has(s.toLowerCase()) ? ' ok' : ' miss') : ''); c.textContent = s; sk.append(c); });
    show('jMatch', !!r.match); if (r.match) { $('jScore').textContent = r.match.score + '%'; ($('jBar') as HTMLElement).style.width = r.match.score + '%'; $('jDetail').textContent = `Your experience: ${r.match.years || '—'} years${r.job.experience ? ' · required: ' + r.job.experience : ''}`; }
  }
}
function renderCounts(r: Report) { $('pDetected').textContent = String(r.detected); $('pHigh').textContent = String(r.high); $('pReview').textContent = String(r.review); $('pUnknown').textContent = String(r.unknown); ($('btnConfirm') as HTMLButtonElement).textContent = `Fill ${r.high + r.review} fields (${r.high} high-confidence)`; }
function renderResults(r: Report) {
  $('rFilled').textContent = String(r.filled); $('rReview').textContent = String(r.review); $('rUnknown').textContent = String(r.unknown);
  const ul = $('list'); ul.replaceChildren(); const order: Record<string, number> = { filled: 0, review: 1, failed: 2, high: 3, unknown: 4 };
  r.items.slice().sort((a: ReportItem, b: ReportItem) => order[a.status] - order[b.status]).forEach((i) => { const li = document.createElement('li'); li.className = 's-' + i.status; const a = document.createElement('span'); a.textContent = i.label; const n = document.createElement('small'); n.textContent = i.note || (i.conf ? i.conf + '%' : ''); li.append(a, n); ul.append(li); });
  show('results'); show('preview', false);
}
async function animate<T>(ids: string[], fn: () => Promise<T>): Promise<T> {
  show('progress'); const els = ids.map((i) => $(i)); els.forEach((e) => (e.className = '')); els[0].className = 'on';
  let i = 0; const t = setInterval(() => { if (i < els.length - 1) { els[i].className = 'done'; els[++i].className = 'on'; } }, 450);
  try { return await fn(); } finally { clearInterval(t); els.forEach((e) => (e.className = 'done')); await sleep(250); show('progress', false); }
}
const setBusy = (b: boolean) => { busy = b; ['btnFill', 'btnAnalyze', 'btnConfirm'].forEach((id) => (($(id) as HTMLButtonElement).disabled = b)); };
const fail = (m: string) => { const e = $('error'); e.textContent = m; show('error', !!m); };

async function scan() {
  try { const rs = await injectAndRun('SCAN', 500, 6000); last = rs.length ? merge(rs) : null; renderStatus(last); if (!last) fail('Could not read this page. Open a job application page (not a browser settings page) and try again.'); }
  catch { renderStatus(null); fail('This page can’t be accessed by extensions.'); }
}
async function record(r: Report) {
  const s = await getSettings(); if (!s.history) return;
  await addHistory({ ts: Date.now(), host: new URL(tabUrl).hostname, filled: r.filled, review: r.review, manual: r.unknown + r.failed });
}
async function doFill() {
  setBusy(true); fail('');
  try {
    const rs = await animate(['s1', 's2', 's3', 's4'], () => injectAndRun('FILL', 1200, 25000)); const r = merge(rs); last = r; renderResults(r); renderStatus(r); await record(r);
  } catch { fail('Could not fill this page automatically.'); } finally { setBusy(false); }
}
async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); tabId = tab?.id || 0; tabUrl = tab?.url || '';
  const [p, s, dm] = await Promise.all([getProfile(), getSettings(), getDocMeta()]); const pct = completion(p);
  $('docs').textContent = `Resume ${dm.resume ? '✓' : '—'} · Cover letter ${dm.coverLetter ? '✓' : '—'}${dm.additional.length ? ' · +' + dm.additional.length : ''}`;
  $('pct').textContent = pct + '%'; ($('bar') as HTMLElement).style.width = pct + '%';
  show('setup', pct < 15);
  try { $('host').textContent = new URL(tabUrl).hostname || 'This page'; } catch { $('host').textContent = '—'; }
  if (!/^https?:/.test(tabUrl)) { renderStatus(null); fail('Open a job application page to use Job Auto Applier.'); setBusy(true); return; }
  if (!s.enabled) { fail('Autofill is turned off in Settings.'); setBusy(true); return; }
  await scan();

  $('btnFill').onclick = async () => {
    if (busy) return;
    if (!s.confirmBeforeFill) return doFill();
    setBusy(true); try { const rs = await animate(['s1', 's2'], () => injectAndRun('SCAN', 500, 6000)); const r = merge(rs); last = r; renderCounts(r); show('preview'); show('results', false); renderStatus(r); } finally { setBusy(false); }
  };
  $('btnConfirm').onclick = doFill;
  $('btnAnalyze').onclick = async () => { if (busy) return; setBusy(true); try { const r = merge(await injectAndRun('ANALYZE', 600, 8000)); last = r; renderCounts(r); show('preview'); renderStatus(r); } finally { setBusy(false); } };
  $('btnClear').onclick = async (e) => { e.preventDefault(); try { await chrome.tabs.sendMessage(tabId, { type: 'JF_CMD', cmd: 'CLEAR' }); } catch { /* nothing injected */ } };
  $('btnCover').onclick = async () => {
    if (!last?.job) return; ($('btnCover') as HTMLButtonElement).disabled = true; show('coverBox');
    const r = await chrome.runtime.sendMessage({ type: 'AI_COVER', job: { title: last.job.title, company: last.job.company, skills: last.job.skills, experience: last.job.experience } });
    ($('coverText') as HTMLTextAreaElement).value = r?.text || r?.error || 'Could not generate a draft.'; ($('btnCover') as HTMLButtonElement).disabled = false;
  };
  $('btnCopy').onclick = () => navigator.clipboard.writeText(($('coverText') as HTMLTextAreaElement).value);
  $('btnSaveCover').onclick = async () => { const pr = await getProfile(); pr.coverLetter.templates.push({ q: last?.job?.title || 'Cover letter', a: ($('coverText') as HTMLTextAreaElement).value }); await saveProfile(pr); $('btnSaveCover').textContent = 'Saved ✓'; };
}
const openOpts = (hash: string) => (e?: Event) => { e?.preventDefault(); void chrome.tabs.create({ url: chrome.runtime.getURL('options.html') + '#' + hash }); };
$('btnProfile').onclick = openOpts('profile'); $('btnSetup').onclick = openOpts('profile'); $('btnSettings').onclick = openOpts('settings');
void init();
