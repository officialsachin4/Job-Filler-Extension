import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectFields } from '../src/content/detector';
import { mapField } from '../src/content/mapper';
import { norm } from '../src/shared/text';
import type { FieldInfo, FieldKind, Signals } from '../src/shared/types';

export const sig = (p: Partial<Signals> = {}): Signals => ({ name: '', id: '', label: '', placeholder: '', aria: '', autocomplete: '', type: '', attrs: '', nearby: '', section: '', options: [], ...p });
/** Build a FieldInfo from raw (un-normalised) clues, like the detector would. */
export const field = (raw: Partial<Record<keyof Signals, string | string[]>>, kind: FieldKind = 'text'): FieldInfo => {
  const s = sig({ ...(raw as any) });
  for (const k of ['name', 'id', 'label', 'placeholder', 'aria', 'attrs', 'nearby', 'section'] as const) s[k] = norm(String(raw[k] ?? ''));
  s.options = (raw.options as string[]) || [];
  return { uid: 'x', kind, el: document.body, members: [], signals: s, options: s.options, displayLabel: String(raw.label ?? '') };
};
export const mapRaw = (raw: Parameters<typeof field>[0], kind: FieldKind = 'text') => mapField(field(raw, kind));
export const load = (file: string) => { document.body.innerHTML = readFileSync(join(process.cwd(), 'tests/mocks', file), 'utf8').replace(/^[\s\S]*?<body[^>]*>|<\/body>[\s\S]*$/gi, ''); return collectFields(document); };
export const keysByLabel = (fields: FieldInfo[]) => Object.fromEntries(fields.map((f) => [f.signals.label || f.signals.placeholder || f.signals.name, mapField(f).key]));
