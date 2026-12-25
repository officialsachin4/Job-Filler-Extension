// Provider abstraction. Add a provider by implementing AIProvider and registering it in createProvider().
import type { Settings } from '../shared/types';
export interface AIProvider { id: string; complete(system: string, user: string): Promise<string> }
const post = async (url: string, headers: Record<string, string>, body: unknown): Promise<any> => {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal, credentials: 'omit' });
    if (!r.ok) throw new Error('AI request failed (' + r.status + ')'); return await r.json();
  } finally { clearTimeout(t); }
};
export class OpenAIProvider implements AIProvider {
  id = 'openai'; constructor(private key: string, private model: string) {}
  async complete(system: string, user: string) {
    const j = await post('https://api.openai.com/v1/chat/completions', { authorization: 'Bearer ' + this.key }, { model: this.model, temperature: 0, max_tokens: 700, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] });
    return String(j.choices?.[0]?.message?.content ?? '');
  }
}
export class AnthropicProvider implements AIProvider {
  id = 'anthropic'; constructor(private key: string, private model: string) {}
  async complete(system: string, user: string) {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': this.key, 'anthropic-version': '2023-06-01' }, { model: this.model, max_tokens: 700, system, messages: [{ role: 'user', content: user }] });
    return String((j.content || []).map((c: any) => c.text || '').join(''));
  }
}
export class GeminiProvider implements AIProvider {
  id = 'gemini'; constructor(private key: string, private model: string) {}
  async complete(system: string, user: string) {
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`, { 'x-goog-api-key': this.key },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0, maxOutputTokens: 700 } });
    return String(j.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') ?? '');
  }
}
export class OllamaProvider implements AIProvider {
  id = 'ollama'; constructor(private baseUrl: string, private model: string) {}
  async complete(system: string, user: string) {
    const j = await post(this.baseUrl.replace(/\/$/, '') + '/api/chat', {}, { model: this.model, stream: false, options: { temperature: 0 }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] });
    return String(j.message?.content ?? '');
  }
}
export const DEFAULT_MODELS: Record<string, string> = { openai: 'gpt-4o-mini', anthropic: 'claude-haiku-4-5', gemini: 'gemini-2.0-flash', ollama: 'llama3.1' };
export function createProvider(s: Settings, secrets: Record<string, string>): AIProvider | null {
  if (s.localOnly || s.aiProvider === 'none') return null;
  const model = s.aiModel || DEFAULT_MODELS[s.aiProvider];
  switch (s.aiProvider) {
    case 'openai': return secrets.openai ? new OpenAIProvider(secrets.openai, model) : null;
    case 'anthropic': return secrets.anthropic ? new AnthropicProvider(secrets.anthropic, model) : null;
    case 'gemini': return secrets.gemini ? new GeminiProvider(secrets.gemini, model) : null;
    case 'ollama': return new OllamaProvider(s.ollamaUrl, model);
    default: return null;
  }
}
export const providerOrigin = (s: Pick<Settings, 'aiProvider' | 'ollamaUrl'>): string | null =>
  ({ openai: 'https://api.openai.com/*', anthropic: 'https://api.anthropic.com/*', gemini: 'https://generativelanguage.googleapis.com/*', ollama: s.ollamaUrl.replace(/\/$/, '') + '/*', none: null } as Record<string, string | null>)[s.aiProvider] ?? null;
