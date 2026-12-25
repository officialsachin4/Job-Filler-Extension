// Only trusted extension contexts (service worker, popup, options) import this file.
import { mergeProfile, defaultSettings, emptyProfile } from './profile';
import type { Profile, Settings } from './types';

export const getProfile = async (): Promise<Profile> => mergeProfile((await chrome.storage.local.get('profile')).profile);
export const saveProfile = (p: Profile) => chrome.storage.local.set({ profile: p });
export const getSettings = async (): Promise<Settings> => ({ ...defaultSettings(), ...((await chrome.storage.local.get('settings')).settings || {}) });
export const saveSettings = (s: Settings) => chrome.storage.local.set({ settings: s });
export const getSecrets = async (): Promise<Record<string, string>> => (await chrome.storage.local.get('secrets')).secrets || {};
export const saveSecrets = (s: Record<string, string>) => chrome.storage.local.set({ secrets: s });

// ---- Documents (resume, cover letter, additional). Stored as base64 in chrome.storage.local (unlimitedStorage) so they survive restarts.
export interface StoredDoc { name: string; mime: string; b64: string; size: number }
export interface DocInfo { name: string; size: number }
export interface DocMeta { resume: DocInfo | null; coverLetter: DocInfo | null; additional: DocInfo[] }
export type DocSlot = 'resume' | 'coverLetter' | 'additional';
export const MAX_DOC_BYTES = 8 * 1024 * 1024;
export const MAX_ADDITIONAL = 5;
const DKEY: Record<DocSlot, string> = { resume: 'doc:resume', coverLetter: 'doc:coverLetter', additional: 'doc:additional' };
const emptyMeta = (): DocMeta => ({ resume: null, coverLetter: null, additional: [] });
const info = (d: StoredDoc): DocInfo => ({ name: d.name, size: d.size });

async function migrateLegacy() { // v1 stored the resume under "resumeFile"
  const s = await chrome.storage.local.get(['resumeFile', 'docMeta']);
  if (s.resumeFile && !s.docMeta) {
    const r = s.resumeFile; const size = Math.round((r.b64?.length || 0) * 0.75);
    await chrome.storage.local.set({ 'doc:resume': { ...r, size }, docMeta: { ...emptyMeta(), resume: { name: r.name, size } } });
    await chrome.storage.local.remove('resumeFile');
  }
}
async function rebuildMeta() {
  const s = await chrome.storage.local.get(Object.values(DKEY));
  const meta: DocMeta = { resume: s[DKEY.resume] ? info(s[DKEY.resume]) : null, coverLetter: s[DKEY.coverLetter] ? info(s[DKEY.coverLetter]) : null, additional: ((s[DKEY.additional] || []) as StoredDoc[]).map(info) };
  await chrome.storage.local.set({ docMeta: meta }); return meta;
}
export async function getDocMeta(): Promise<DocMeta> { await migrateLegacy(); return { ...emptyMeta(), ...((await chrome.storage.local.get('docMeta')).docMeta || {}) }; }
export async function getDoc(slot: DocSlot, index = 0): Promise<StoredDoc | null> {
  await migrateLegacy(); const v = (await chrome.storage.local.get(DKEY[slot]))[DKEY[slot]];
  return slot === 'additional' ? ((v || [])[index] ?? null) : v ?? null;
}
export async function saveDoc(slot: DocSlot, doc: StoredDoc): Promise<DocMeta> {
  if (doc.size > MAX_DOC_BYTES) throw new Error('File is larger than 8 MB');
  if (slot === 'additional') {
    const list: StoredDoc[] = (await chrome.storage.local.get(DKEY.additional))[DKEY.additional] || [];
    if (list.length >= MAX_ADDITIONAL) throw new Error(`You can keep up to ${MAX_ADDITIONAL} additional documents`);
    await chrome.storage.local.set({ [DKEY.additional]: [...list, doc] });
  } else await chrome.storage.local.set({ [DKEY[slot]]: doc });
  return rebuildMeta();
}
export async function removeDoc(slot: DocSlot, index = 0): Promise<DocMeta> {
  if (slot === 'additional') { const list: StoredDoc[] = (await chrome.storage.local.get(DKEY.additional))[DKEY.additional] || []; list.splice(index, 1); await chrome.storage.local.set({ [DKEY.additional]: list }); }
  else await chrome.storage.local.remove(DKEY[slot]);
  return rebuildMeta();
}

// ---- Backup (API keys are never exported)
export async function exportBackup() {
  const [profile, settings] = await Promise.all([getProfile(), getSettings()]);
  const g = async (s: DocSlot) => (await getDoc(s));
  const additional: StoredDoc[] = (await chrome.storage.local.get(DKEY.additional))[DKEY.additional] || [];
  return { app: 'job-auto-applier', version: 1, exportedAt: new Date().toISOString(), profile, settings, docs: { resume: await g('resume'), coverLetter: await g('coverLetter'), additional } };
}
const validDoc = (d: any): d is StoredDoc => d && typeof d.name === 'string' && typeof d.b64 === 'string' && typeof d.mime === 'string';
export async function importBackup(raw: any): Promise<void> {
  if (!raw || raw.app !== 'job-auto-applier' || raw.version !== 1 || typeof raw.profile !== 'object') throw new Error('This is not a Job Auto Applier backup file');
  await saveProfile(mergeProfile(raw.profile));
  if (raw.settings && typeof raw.settings === 'object') await saveSettings({ ...defaultSettings(), ...raw.settings, alwaysOn: false, aiProvider: 'none', localOnly: true });
  const d = raw.docs || {};
  const set: Record<string, unknown> = {};
  if (validDoc(d.resume)) set[DKEY.resume] = { ...d.resume, size: d.resume.size || Math.round(d.resume.b64.length * 0.75) };
  if (validDoc(d.coverLetter)) set[DKEY.coverLetter] = { ...d.coverLetter, size: d.coverLetter.size || Math.round(d.coverLetter.b64.length * 0.75) };
  if (Array.isArray(d.additional)) set[DKEY.additional] = d.additional.filter(validDoc).slice(0, MAX_ADDITIONAL);
  await chrome.storage.local.set(set); await rebuildMeta();
}

export interface HistoryEntry { ts: number; host: string; filled: number; review: number; manual: number }
export const getHistory = async (): Promise<HistoryEntry[]> => (await chrome.storage.local.get('history')).history || [];
export async function addHistory(e: HistoryEntry) {
  const h = await getHistory(); h.push(e); await chrome.storage.local.set({ history: h.slice(-500) });
}
/** "Delete all data": wipes profile, resume, settings, keys and history. */
export async function deleteAll() { await chrome.storage.local.clear(); await chrome.storage.session.clear(); await saveProfile(emptyProfile()); }
