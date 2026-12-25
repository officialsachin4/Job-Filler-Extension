/** Normalises any label/name/id into lowercase space-separated words: "candidateEmail_ID" → "candidate email id". */
export const norm = (s: string): string =>
  (s || '').replace(/linkedin/gi, 'linkedin').replace(/github/gi, 'github').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\(optional\)|\(required\)/gi, ' ')
    .replace(/[_\-./\\:|()[\]{}*#?!,;"'`+&]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

export const hasPhrase = (text: string, phrase: string): boolean => (' ' + text + ' ').includes(' ' + phrase + ' ');
export const words = (s: string): string[] => (s ? s.split(' ') : []);
export const clip = (s: string, n: number): string => (s.length > n ? s.slice(0, n) : s);
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function hash(s: string): string {
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
/** Never log personal data: only these safe helpers write to the console, and only in debug builds. */
export const log = (...a: unknown[]) => { if ((globalThis as any).__JF_DEBUG__) console.debug('[JobFill]', ...a); };
