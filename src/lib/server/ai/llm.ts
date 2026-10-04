// Free-first LLM layer. Tries providers in order and falls back automatically:
//   1. Gemini (free key, reads PDFs natively)   2. OpenRouter (free :free models)   3. Cloudflare Workers AI (no key)
export interface AiBinding {
  run(model: string, input: unknown): Promise<any>;
  toMarkdown?(files: { name: string; blob: Blob }[]): Promise<{ name: string; data?: string; error?: string }[]>;
}
export interface LlmEnv { AI?: AiBinding; GEMINI_API_KEY?: string; OPENROUTER_API_KEY?: string }
export interface LlmCfg {
  provider: 'auto' | 'gemini' | 'openrouter' | 'workers-ai';
  geminiModel: string;
  openrouterModel: string;
  workersModel: string;
}
export const DEFAULT_LLM: LlmCfg = {
  provider: 'auto',
  geminiModel: 'gemini-2.5-flash',
  openrouterModel: 'meta-llama/llama-3.3-70b-instruct:free',
  workersModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
};

export function availableProviders(env: LlmEnv) {
  return { gemini: !!env.GEMINI_API_KEY, openrouter: !!env.OPENROUTER_API_KEY, 'workers-ai': !!env.AI };
}

/** Pull the first JSON object out of a model reply (handles ```json fences and chatter). */
export function parseJson(text: unknown): any {
  if (text && typeof text === 'object') return text;
  const s = String(text ?? '').replace(/```(?:json)?/gi, '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Model did not return JSON');
  return JSON.parse(s.slice(a, b + 1));
}

function b64(buf: ArrayBuffer) {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

async function timed(url: string, init: RequestInit, ms = 45_000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal }); } finally { clearTimeout(t); }
}

async function gemini(env: LlmEnv, cfg: LlmCfg, system: string, user: string, pdf?: ArrayBuffer) {
  const parts: any[] = [{ text: user }];
  if (pdf) parts.push({ inlineData: { mimeType: 'application/pdf', data: b64(pdf) } });
  const r = await timed(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.geminiModel}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: 8192 },
    }),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const j: any = await r.json();
  return parseJson(j.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') ?? '');
}

async function openrouter(env: LlmEnv, cfg: LlmCfg, system: string, user: string) {
  const r = await timed('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.OPENROUTER_API_KEY}`, 'x-title': 'Rojgar Result Job' },
    body: JSON.stringify({ model: cfg.openrouterModel, temperature: 0.1, max_tokens: 4096, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  });
  if (!r.ok) throw new Error(`OpenRouter ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const j: any = await r.json();
  return parseJson(j.choices?.[0]?.message?.content ?? '');
}

async function workersAi(env: LlmEnv, cfg: LlmCfg, system: string, user: string) {
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  let out: any;
  try { out = await env.AI!.run(cfg.workersModel, { messages, max_tokens: 3500, temperature: 0.1, response_format: { type: 'json_object' } }); }
  catch { out = await env.AI!.run(cfg.workersModel, { messages, max_tokens: 3500, temperature: 0.1 }); }
  return parseJson(out?.response ?? out?.result?.response ?? out);
}

/**
 * Ask for a JSON answer. `pdf` is sent natively to Gemini; other providers get `fallbackText`
 * (PDF converted to text beforehand) so every provider can answer.
 */
export async function askJson(env: LlmEnv, cfg: LlmCfg, a: { system: string; user: string; pdf?: ArrayBuffer; pdfText?: () => Promise<string> }) {
  const has = availableProviders(env);
  const order = (cfg.provider === 'auto' ? ['gemini', 'openrouter', 'workers-ai'] : [cfg.provider, 'gemini', 'openrouter', 'workers-ai'])
    .filter((p, i, arr) => arr.indexOf(p) === i && has[p as keyof typeof has]) as ('gemini' | 'openrouter' | 'workers-ai')[];
  if (!order.length) throw new Error('No AI provider available. Add the Workers AI binding or a free Gemini key.');
  const errors: string[] = [];
  let text: string | undefined;
  for (const p of order) {
    try {
      if (p === 'gemini') return { json: await gemini(env, cfg, a.system, a.user, a.pdf), provider: p };
      if (a.pdf && text === undefined) text = await a.pdfText?.().catch(() => '');
      const user = a.pdf ? `${a.user}\n\n=== PDF TEXT ===\n${text || '(PDF text could not be read)'}` : a.user;
      if (p === 'openrouter') return { json: await openrouter(env, cfg, a.system, user), provider: p };
      return { json: await workersAi(env, cfg, a.system, user), provider: p };
    } catch (e) { errors.push(`${p}: ${(e as Error).message}`); }
  }
  throw new Error(errors.join(' | '));
}
