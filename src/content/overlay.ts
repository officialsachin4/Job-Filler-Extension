// In-page UI (closed Shadow DOM so site CSS can't break it and site JS can't read it). Built with createElement/textContent only.
import { OVERLAY_ID } from './detector';

export type OverlayStatus = 'high' | 'review' | 'unknown' | 'filled' | 'failed' | 'action';
export interface OverlayItem { el: HTMLElement; status: OverlayStatus; text: string; detail?: string; plain?: boolean; actions?: { label: string; run: () => void }[] }

const COLORS: Record<OverlayStatus, string> = { high: '#16a34a', filled: '#16a34a', review: '#d97706', unknown: '#64748b', failed: '#dc2626', action: '#4f46e5' };
const CSS = `
:host{all:initial} *{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.box{position:fixed;border:2px solid;border-radius:6px;pointer-events:none;opacity:.9}
.badge{position:fixed;font-size:11px;line-height:1;padding:4px 7px;border-radius:999px;color:#fff;pointer-events:auto;cursor:pointer;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.25);max-width:320px;overflow:hidden;text-overflow:ellipsis}
.pop{position:fixed;width:260px;background:#fff;color:#0f172a;border-radius:10px;padding:12px;box-shadow:0 10px 30px rgba(15,23,42,.3);pointer-events:auto;font-size:12.5px;line-height:1.4}
.pop b{display:block;margin-bottom:4px} .pop p{margin:0 0 8px;color:#475569}
.pop button,.toast button{font:inherit;font-size:12px;border:0;border-radius:7px;padding:6px 10px;margin:0 6px 4px 0;cursor:pointer;background:#4f46e5;color:#fff}
.pop button.alt,.toast button.alt{background:#e2e8f0;color:#0f172a}
.toast{position:fixed;right:18px;bottom:18px;max-width:340px;background:#0f172a;color:#fff;border-radius:12px;padding:12px 14px;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.35);pointer-events:auto}
.toast p{margin:0 0 8px}`;

export class Overlay {
  private host: HTMLElement; private root: ShadowRoot; private layer: HTMLElement;
  private rows: { item: OverlayItem; box: HTMLElement; badge: HTMLElement }[] = [];
  private pop: HTMLElement | null = null; private toastEl: HTMLElement | null = null; private raf = 0; private timer = 0;
  constructor(private doc: Document) {
    this.host = doc.createElement('div'); this.host.id = OVERLAY_ID;
    this.host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
    this.root = this.host.attachShadow({ mode: 'closed' });
    const st = doc.createElement('style'); st.textContent = CSS; this.layer = doc.createElement('div'); this.root.append(st, this.layer);
    const sched = () => { if (!this.raf && this.rows.length) this.raf = requestAnimationFrame(() => { this.raf = 0; this.position(); }); };
    doc.defaultView!.addEventListener('scroll', sched, true); doc.defaultView!.addEventListener('resize', sched);
  }
  private mount() { if (!this.host.isConnected) this.doc.documentElement.appendChild(this.host); }
  clear() { this.rows = []; this.closePop(); this.layer.querySelectorAll('.box,.badge').forEach((n) => n.remove()); }
  show(items: OverlayItem[], showConfidence = true) {
    this.mount(); this.clear();
    for (const item of items) {
      const color = COLORS[item.status]; const box = this.doc.createElement('div'); box.className = 'box'; box.style.borderColor = color; if (item.plain) box.style.display = 'none';
      const badge = this.doc.createElement('div'); badge.className = 'badge'; badge.style.background = color;
      badge.textContent = showConfidence ? item.text : item.text.replace(/\s*·\s*\d+%/, '');
      badge.addEventListener('click', (e) => { e.stopPropagation(); this.openPop(item, badge); });
      this.layer.append(box, badge); this.rows.push({ item, box, badge });
    }
    this.position();
  }
  private position() {
    for (const { item, box, badge } of this.rows) {
      const r = item.el.getBoundingClientRect(); const vh = this.doc.defaultView!.innerHeight;
      const vis = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh;
      box.style.display = item.plain ? 'none' : vis ? '' : 'none'; badge.style.display = vis ? '' : 'none'; if (!vis) continue;
      Object.assign(box.style, { left: r.left - 2 + 'px', top: r.top - 2 + 'px', width: r.width + 4 + 'px', height: r.height + 4 + 'px' });
      badge.style.left = Math.max(2, r.left) + 'px'; badge.style.top = Math.max(2, r.top - 20) + 'px';
    }
  }
  private closePop() { this.pop?.remove(); this.pop = null; }
  private openPop(item: OverlayItem, anchor: HTMLElement) {
    this.closePop(); const p = this.doc.createElement('div'); p.className = 'pop';
    const b = this.doc.createElement('b'); b.textContent = item.text; const d = this.doc.createElement('p'); d.textContent = item.detail || '';
    p.append(b, d);
    for (const a of item.actions || []) { const btn = this.doc.createElement('button'); btn.textContent = a.label; if (/manual|ignore/i.test(a.label)) btn.className = 'alt'; btn.addEventListener('click', () => { a.run(); this.closePop(); }); p.append(btn); }
    const ar = anchor.getBoundingClientRect(); p.style.left = Math.min(ar.left, this.doc.defaultView!.innerWidth - 280) + 'px'; p.style.top = ar.bottom + 6 + 'px';
    this.layer.append(p); this.pop = p;
  }
  removeItem(el: HTMLElement) { const i = this.rows.findIndex((r) => r.item.el === el); if (i >= 0) { this.rows[i].box.remove(); this.rows[i].badge.remove(); this.rows.splice(i, 1); } }
  toast(message: string, actions: { label: string; run: () => void }[] = [], ms = 9000) {
    this.mount(); this.toastEl?.remove(); clearTimeout(this.timer);
    const t = this.doc.createElement('div'); t.className = 'toast'; const p = this.doc.createElement('p'); p.textContent = message; t.append(p);
    actions.forEach((a, i) => { const b = this.doc.createElement('button'); b.textContent = a.label; if (i > 0) b.className = 'alt'; b.addEventListener('click', () => { a.run(); t.remove(); }); t.append(b); });
    this.layer.append(t); this.toastEl = t; this.timer = window.setTimeout(() => t.remove(), ms);
  }
}
