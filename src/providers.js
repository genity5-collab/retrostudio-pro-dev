'use strict';
/** One interface over Gemini, OpenAI/ChatGPT, Groq, OpenRouter and any OpenAI-compatible URL. Keys are passed per request, never stored. */

const PROVIDERS = {
  openai:     { label: 'ChatGPT / OpenAI', base: 'https://api.openai.com/v1', kind: 'openai' },
  groq:       { label: 'Groq',             base: 'https://api.groq.com/openai/v1', kind: 'openai' },
  openrouter: { label: 'OpenRouter',       base: 'https://openrouter.ai/api/v1', kind: 'openai' },
  gemini:     { label: 'Google Gemini',    base: 'https://generativelanguage.googleapis.com/v1beta', kind: 'gemini' },
  custom:     { label: 'Custom (OpenAI-compatible URL)', base: '', kind: 'openai' },
};

const NON_CHAT = /(whisper|tts|orpheus|embed|moderation|guard|safeguard|dall-e|image|imagen|veo|audio|realtime|transcribe|rerank|aqa)/i;

function baseFor(provider, baseUrl) {
  const p = PROVIDERS[provider];
  if (!p) throw new Error(`Unknown provider "${provider}"`);
  const b = (provider === 'custom' ? baseUrl : p.base) || '';
  if (!/^https:\/\//i.test(b)) throw new Error('Base URL must start with https://');
  return b.replace(/\/+$/, '');
}

async function http(url, opts, timeoutMs = 180000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    let r;
    for (let attempt = 0; ; attempt++) {
      r = await fetch(url, { ...opts, signal: ctl.signal });
      if (r.status !== 429 || attempt >= 3) break;
      // honour the provider's own wait hint ("try again in 4.2s" / Retry-After), capped
      const txt = await r.clone().text();
      const m = txt.match(/try again in ([\d.]+)\s*(ms|s)/i);
      let wait = m ? parseFloat(m[1]) * (m[2].toLowerCase() === 'ms' ? 1 : 1000) : (parseFloat(r.headers.get('retry-after')) || 5) * 1000;
      wait = Math.min(Math.max(wait + 500, 1000), 20000);
      await new Promise((res) => setTimeout(res, wait));
    }
    const body = await r.text();
    let json; try { json = JSON.parse(body); } catch { json = null; }
    if (!r.ok) {
      const msg = (json && (json.error?.message || json.error || json.message)) || body.slice(0, 300);
      throw new Error(`${r.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
    }
    return json;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Request timed out');
    throw e;
  } finally { clearTimeout(t); }
}

/** Live model list for a provider. Returns [{id, name}] sorted, chat-capable only. */
async function listModels({ provider, apiKey, baseUrl }) {
  if (!apiKey) throw new Error('Paste an API key first');
  const base = baseFor(provider, baseUrl);
  if (PROVIDERS[provider].kind === 'gemini') {
    const out = [];
    let pageToken = '';
    for (let i = 0; i < 5; i++) {
      const j = await http(`${base}/models?pageSize=200&key=${encodeURIComponent(apiKey)}${pageToken ? '&pageToken=' + pageToken : ''}`, {});
      for (const m of j.models || []) {
        if ((m.supportedGenerationMethods || []).includes('generateContent') && !NON_CHAT.test(m.name))
          out.push({ id: m.name.replace(/^models\//, ''), name: m.displayName || m.name });
      }
      if (!j.nextPageToken) break;
      pageToken = j.nextPageToken;
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  }
  const j = await http(`${base}/models`, { headers: { Authorization: `Bearer ${apiKey}` } });
  return (j.data || j.models || [])
    .map((m) => ({ id: m.id || m.name, name: m.name || m.id }))
    .filter((m) => m.id && !NON_CHAT.test(m.id))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** messages: [{role:'system'|'user'|'assistant', content}] -> string */
async function chat({ provider, apiKey, baseUrl, model, messages, temperature = 0.2 }) {
  if (!apiKey) throw new Error('Missing API key');
  if (!model) throw new Error('Pick a model');
  const base = baseFor(provider, baseUrl);
  if (PROVIDERS[provider].kind === 'gemini') {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }],
    }));
    const body = { contents, generationConfig: { temperature } };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const j = await http(`${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    if (!text) throw new Error('Gemini returned no text' + (j.promptFeedback ? ': ' + JSON.stringify(j.promptFeedback) : ''));
    return text;
  }
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  if (provider === 'openrouter') { headers['X-Title'] = 'RetroStudio Pro Dev'; }
  let body = { model, messages, temperature };
  let j;
  try {
    j = await http(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (e) {
    // some reasoning models reject temperature; retry once without it
    if (/temperature/i.test(e.message)) {
      delete body.temperature;
      j = await http(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body) });
    } else throw e;
  }
  const text = j.choices?.[0]?.message?.content;
  if (!text) throw new Error('Model returned no text (reasoning models may need a larger token budget; try another model)');
  return text;
}

module.exports = { PROVIDERS, listModels, chat };
