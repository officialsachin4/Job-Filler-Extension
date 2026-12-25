import { describe, it, expect, beforeEach } from 'vitest';

// Minimal in-memory chrome.storage.local so the real storage module is exercised.
const mem: Record<string, any> = {};
(globalThis as any).chrome = { storage: { session: { clear: async () => {} }, local: {
  get: async (k?: any) => { if (k == null) return { ...mem }; const ks = typeof k === 'string' ? [k] : k; return Object.fromEntries(ks.filter((x: string) => x in mem).map((x: string) => [x, structuredClone(mem[x])])); },
  set: async (o: any) => { Object.assign(mem, structuredClone(o)); }, remove: async (k: any) => { [].concat(k).forEach((x: string) => delete mem[x]); }, clear: async () => { Object.keys(mem).forEach((k) => delete mem[k]); } } } };
const S = await import('../src/shared/storage');
const doc = (name: string, n = 100) => ({ name, mime: 'application/pdf', b64: btoa('x'.repeat(n)), size: n });
beforeEach(async () => { await chrome.storage.local.clear(); });

describe('documents persist until explicitly removed', () => {
  it('saves resume, cover letter and additional documents independently', async () => {
    await S.saveDoc('resume', doc('cv.pdf')); await S.saveDoc('coverLetter', doc('cover.pdf')); await S.saveDoc('additional', doc('cert1.pdf')); await S.saveDoc('additional', doc('cert2.pdf'));
    const m = await S.getDocMeta(); expect(m.resume!.name).toBe('cv.pdf'); expect(m.coverLetter!.name).toBe('cover.pdf'); expect(m.additional.map((d) => d.name)).toEqual(['cert1.pdf', 'cert2.pdf']);
    expect((await S.getDoc('additional', 1))!.name).toBe('cert2.pdf'); expect((await S.getDoc('coverLetter'))!.b64.length).toBeGreaterThan(0);
  });
  it('replacing one slot keeps the others; removing only removes what was asked', async () => {
    await S.saveDoc('resume', doc('a.pdf')); await S.saveDoc('coverLetter', doc('c.pdf')); await S.saveDoc('resume', doc('b.pdf'));
    expect((await S.getDocMeta()).resume!.name).toBe('b.pdf'); await S.removeDoc('coverLetter');
    const m = await S.getDocMeta(); expect(m.coverLetter).toBeNull(); expect(m.resume!.name).toBe('b.pdf');
  });
  it('enforces size and count limits', async () => {
    await expect(S.saveDoc('resume', { ...doc('big.pdf'), size: S.MAX_DOC_BYTES + 1 })).rejects.toThrow(/8 MB/);
    for (let i = 0; i < S.MAX_ADDITIONAL; i++) await S.saveDoc('additional', doc('d' + i)); await expect(S.saveDoc('additional', doc('x'))).rejects.toThrow(/up to/);
  });
  it('migrates the v1 "resumeFile" key without data loss', async () => {
    await chrome.storage.local.set({ resumeFile: { name: 'old.pdf', mime: 'application/pdf', b64: btoa('y'.repeat(40)) } });
    expect((await S.getDocMeta()).resume!.name).toBe('old.pdf'); expect((await S.getDoc('resume'))!.name).toBe('old.pdf'); expect((await chrome.storage.local.get('resumeFile')).resumeFile).toBeUndefined();
  });
});

describe('profile + backup', () => {
  it('profile round-trips and merges new defaults', async () => {
    const p = await S.getProfile(); p.personal.firstName = 'Sachin'; p.coverLetter.text = 'Hello'; await S.saveProfile(p);
    const q = await S.getProfile(); expect(q.personal.firstName).toBe('Sachin'); expect(q.coverLetter.active).toBe(-1);
  });
  it('export → wipe → import restores profile and documents but never API keys', async () => {
    const p = await S.getProfile(); p.personal.email = 'a@b.co'; await S.saveProfile(p); await S.saveDoc('resume', doc('cv.pdf')); await S.saveDoc('coverLetter', doc('cl.pdf')); await S.saveSecrets({ openai: 'sk-secret' });
    const backup = await S.exportBackup(); expect(JSON.stringify(backup)).not.toContain('sk-secret');
    await chrome.storage.local.clear(); expect((await S.getDocMeta()).resume).toBeNull();
    await S.importBackup(JSON.parse(JSON.stringify(backup)));
    expect((await S.getProfile()).personal.email).toBe('a@b.co'); const m = await S.getDocMeta(); expect(m.resume!.name).toBe('cv.pdf'); expect(m.coverLetter!.name).toBe('cl.pdf');
  });
  it('rejects files that are not backups', async () => { await expect(S.importBackup({ hello: 1 })).rejects.toThrow(/not a Job Auto Applier backup/); });
  it('delete all removes documents too', async () => { await S.saveDoc('resume', doc('cv.pdf')); await S.deleteAll(); expect((await S.getDocMeta()).resume).toBeNull(); });
});
