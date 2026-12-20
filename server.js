'use strict';
/**
 * RetroStudio Pro Dev: one server, one page.
 * Keys are sent by the browser per request and are never stored or logged.
 */
const express = require('express');
const path = require('path');
const providers = require('./src/providers');
const agent = require('./src/agent');
const engine = require('./src/vsengine');
const vmc = require('./src/vmcontrol');
const search = require('./src/search');

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// crude per-IP limiter so a public URL cannot be used to hammer provider APIs
const hits = new Map();
app.use('/api', (req, res, next) => {
  const ip = req.ip;
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  if (arr.length > 60) return res.status(429).json({ error: 'Too many requests, wait a minute.' });
  return next();
});

const wrap = (fn) => async (req, res) => {
  try { res.json(await fn(req, res)); } catch (e) { res.status(400).json({ error: String(e.message || e).slice(0, 500) }); }
};

app.get('/api/health', (req, res) => res.json({ status: 'ok', engine: engine.version() || 'wasm', providers: Object.keys(providers.PROVIDERS) }));
app.get('/api/providers', (req, res) => res.json(Object.entries(providers.PROVIDERS).map(([id, p]) => ({ id, label: p.label }))));

app.post('/api/models', wrap(async (req) => {
  const { provider, apiKey, baseUrl } = req.body;
  return { models: await providers.listModels({ provider, apiKey, baseUrl }) };
}));

// Streams progress as Server-Sent Events, then the final result.
app.post('/api/build', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    const { provider, apiKey, baseUrl, model, prompt, history, existingPayload, research, vm, searchKeys, maxRounds } = req.body;
    if (!prompt || typeof prompt !== 'string') throw new Error('Write what you want to build');
    if (prompt.length > 8000) throw new Error('Request too long (max 8000 characters)');
    const result = await agent.run(
      { provider, apiKey, baseUrl, model },
      prompt,
      {
        history: Array.isArray(history) ? history.slice(-8) : [],
        existingPayload: existingPayload || undefined,
        useResearch: !!research,
        vm: vm && vm.url && vm.token ? vm : null,
        searchKeys: searchKeys || null,
        maxRounds: Math.min(Math.max(Number(maxRounds) || 4, 1), 6),
        onEvent: (e) => send('progress', e),
      },
    );
    send('result', result);
  } catch (e) {
    send('fail', { error: String(e.message || e).slice(0, 500) });
  }
  res.end();
});

// Direct engine tools (no AI): paste an import string to read it, or Luau to convert it.
app.post('/api/decode', wrap(async (req) => {
  const r = engine.toLuau(req.body.payload || '');
  if (r.error) throw new Error(r.error);
  return { luau: r.output };
}));
app.post('/api/encode', wrap(async (req) => {
  const c = agent.compile(String(req.body.luau || ''), 'script.luau');
  return { ok: c.ok, payload: c.payload, blocks: c.blocks, chars: c.chars, errors: c.errors, tooLong: c.tooLong };
}));

// VM control: the app creates / checks / deletes its own VM on the user's Render account.
app.post('/api/vm/create', wrap(async (req) => {
  const { renderKey, repo, name, plan, allowPaid, desktop } = req.body;
  if (!renderKey) throw new Error('Paste your Render API key');
  return vmc.createVm(renderKey, { repo, name, plan, allowPaid: !!allowPaid, desktop: !!desktop });
}));
app.post('/api/vm/status', wrap(async (req) => vmc.status(req.body.renderKey, req.body.name)));
app.post('/api/vm/delete', wrap(async (req) => vmc.removeVm(req.body.renderKey, req.body.name)));
app.post('/api/vm/tool', wrap(async (req) => vmc.vmTool(req.body.vm, req.body.tool, req.body.args || {})));

app.post('/api/search', wrap(async (req) => ({ results: await search.search(String(req.body.query || ''), { n: 8, ...(req.body.searchKeys || {}) }) })));

// Never leak stack traces or file paths: malformed JSON and unexpected errors return a plain JSON error.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON in request body' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
  console.error('server error:', err && err.message);
  return res.status(500).json({ error: 'Internal error' });
});

app.listen(PORT, () => console.log(`RetroStudio Pro Dev on :${PORT}`));
