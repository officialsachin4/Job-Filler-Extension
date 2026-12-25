// Bundles every entry point with esbuild into dist/, copies static files, generates icons.
import { build, context } from 'esbuild';
import { cpSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const watch = process.argv.includes('--watch');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/icons', { recursive: true });
cpSync('public', 'dist', { recursive: true });
if (existsSync('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.js'))
  cpSync('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.js', 'dist/pdf.worker.js');

// --- tiny PNG generator (no image deps): indigo rounded square with a white check mark
function png(size) {
  const px = Buffer.alloc(size * size * 4);
  const r = size * 0.22;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const cx = Math.min(x, size - 1 - x), cy = Math.min(y, size - 1 - y);
    const inCorner = cx < r && cy < r && Math.hypot(r - cx, r - cy) > r;
    if (inCorner) continue;
    const t = (x + y) / (2 * size);
    px[i] = 79 + 60 * t; px[i + 1] = 70 + 30 * t; px[i + 2] = 229; px[i + 3] = 255;
    const u = x / size, v = y / size;
    const onCheck = (Math.abs(v - (0.55 + (u - 0.3) * 1.0)) < 0.07 && u > 0.28 && u < 0.45) ||
                    (Math.abs(v - (0.7 - (u - 0.45) * 1.1)) < 0.07 && u >= 0.45 && u < 0.78);
    if (onCheck) { px[i] = px[i + 1] = px[i + 2] = 255; }
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
for (const s of [16, 48, 128]) writeFileSync(`dist/icons/${s}.png`, png(s));

const common = { bundle: true, format: 'iife', target: 'chrome116', outdir: 'dist', logLevel: 'info', legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' } };
const entries = {
  'service-worker': 'src/background/service-worker.ts',
  content: 'src/content/content.ts',
  popup: 'src/popup/popup.ts',
  options: 'src/options/options.ts'
};
const opts = { ...common, entryPoints: entries, minify: !watch, sourcemap: false };
if (watch) { const ctx = await context(opts); await ctx.watch(); console.log('watching…'); } else { await build(opts); console.log('Build complete → dist/'); }
