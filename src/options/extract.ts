// Text extraction for resume files. Runs only in the options page. DOCX via fflate (zip + XML), PDF via pdf.js (bundled, no remote code).
import { unzipSync, strFromU8 } from 'fflate';

export async function extractText(file: File): Promise<string> {
  const name = file.name.toLowerCase(); const buf = new Uint8Array(await file.arrayBuffer());
  if (name.endsWith('.txt') || name.endsWith('.md')) return new TextDecoder().decode(buf);
  if (name.endsWith('.docx')) {
    const zip = unzipSync(buf, { filter: (f) => f.name === 'word/document.xml' }); const xml = zip['word/document.xml']; if (!xml) throw new Error('Not a valid DOCX file');
    return strFromU8(xml).replace(/<w:tab\/>/g, ' ').replace(/<\/w:p>/g, '\n').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  }
  if (name.endsWith('.pdf')) {
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.js');
    pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.js');
    const doc = await pdfjs.getDocument({ data: buf, isEvalSupported: false, useSystemFonts: true }).promise; let out = '';
    for (let p = 1; p <= Math.min(doc.numPages, 8); p++) {
      const items = (await (await doc.getPage(p)).getTextContent()).items as { str: string; transform: number[]; hasEOL?: boolean }[]; let lastY: number | null = null;
      for (const it of items) { const y = Math.round(it.transform[5]); if (lastY !== null && Math.abs(y - lastY) > 2) out += '\n'; out += it.str + (it.hasEOL ? '\n' : ' '); lastY = y; }
      out += '\n';
    }
    return out;
  }
  throw new Error('Use a PDF, DOCX or TXT file');
}
export const toBase64 = (buf: ArrayBuffer): string => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
