'use strict';
const $ = (id) => document.getElementById(id);
const LS = 'retropro.v1';
const state = { models: [], history: [], ws: null, vm: null };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- persistence (browser only) ----------
const SAVE = ['provider', 'baseUrl', 'apiKey', 'model', 'tavilyKey', 'braveKey', 'serperKey', 'renderKey', 'vmRepo', 'vmUrl', 'vmToken'];
function load() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; } }
function save() {
  const o = {};
  SAVE.forEach((k) => { o[k] = $(k).value; });
  o.research = $('research').checked;
  localStorage.setItem(LS, JSON.stringify(o));
}
async function api(path, body) {
  const r = await fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

// ---------- providers & models ----------
async function init() {
  const provs = await (await fetch('/api/providers')).json();
  $('provider').innerHTML = provs.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('');
  const s = load();
  SAVE.forEach((k) => { if (s[k] != null && $(k)) $(k).value = s[k]; });
  $('research').checked = !!s.research;
  $('baseWrap').style.display = $('provider').value === 'custom' ? '' : 'none';
  if (s.model) { $('model').innerHTML = `<option>${esc(s.model)}</option>`; $('model').value = s.model; }
  if ($('vmUrl').value && $('vmToken').value) connectVm($('vmUrl').value, $('vmToken').value);
  tool('dec');
}
$('provider').onchange = () => { $('baseWrap').style.display = $('provider').value === 'custom' ? '' : 'none'; state.models = []; $('model').innerHTML = ''; save(); };
document.querySelectorAll('aside input,aside select').forEach((e) => e.addEventListener('change', save));

function renderModels() {
  const f = $('modelFilter').value.toLowerCase();
  const cur = $('model').value;
  const list = state.models.filter((m) => !f || m.id.toLowerCase().includes(f));
  $('model').innerHTML = list.map((m) => `<option value="${esc(m.id)}">${esc(m.id)}</option>`).join('');
  if (list.some((m) => m.id === cur)) $('model').value = cur;
  $('modelCount').textContent = `(${list.length}/${state.models.length})`;
}
$('modelFilter').oninput = renderModels;
$('model').onchange = save;
$('loadModels').onclick = async () => {
  $('loadModels').disabled = true; $('loadModels').textContent = 'Loading…';
  try {
    const r = await api('/models', { provider: $('provider').value, apiKey: $('apiKey').value.trim(), baseUrl: $('baseUrl').value.trim() });
    state.models = r.models; renderModels(); save();
    if (!r.models.length) alert('No chat models returned for this key.');
  } catch (e) { alert('Could not load models: ' + e.message); }
  $('loadModels').disabled = false; $('loadModels').textContent = 'Load models';
};

// ---------- build ----------
function log(msg, cls) { $('logCard').style.display = ''; const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = msg; $('log').appendChild(d); }
function searchKeys() {
  const k = {};
  if ($('tavilyKey').value.trim()) k.tavilyKey = $('tavilyKey').value.trim();
  if ($('braveKey').value.trim()) k.braveKey = $('braveKey').value.trim();
  if ($('serperKey').value.trim()) k.serperKey = $('serperKey').value.trim();
  return k;
}

$('go').onclick = async () => {
  const prompt = $('prompt').value.trim();
  if (!prompt) return alert('Write what you want to build.');
  if (!$('apiKey').value.trim()) return alert('Paste an API key first.');
  if (!$('model').value) return alert('Click "Load models" and pick a model.');
  save();
  $('go').disabled = true; $('log').innerHTML = ''; $('out').innerHTML = ''; $('status').textContent = 'Working…';
  const body = {
    provider: $('provider').value, apiKey: $('apiKey').value.trim(), baseUrl: $('baseUrl').value.trim(), model: $('model').value,
    prompt, history: state.history, existingPayload: $('existing').value.trim() || undefined,
    research: $('research').checked, searchKeys: searchKeys(), vm: state.vm,
  };
  try {
    const resp = await fetch('/api/build', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const reader = resp.body.getReader(); const dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = (chunk.match(/^event: (.*)$/m) || [])[1]; const data = JSON.parse((chunk.match(/^data: (.*)$/m) || [])[1] || '{}');
        handle(ev, data);
      }
    }
  } catch (e) { log('Error: ' + e.message, 's'); }
  $('go').disabled = false; $('status').textContent = '';
};

function handle(ev, d) {
  if (ev === 'progress') {
    if (d.type === 'research-start') log('Researching…');
    else if (d.type === 'search') log('🔎 Searching: ' + d.query, 's');
    else if (d.type === 'read') log('📄 Reading: ' + d.url, 's');
    else if (d.type === 'thinking') log(`Round ${d.round}: writing script…`);
    else if (d.type === 'compiled') {
      d.results.forEach((r, i) => log(`Round ${d.round}, script ${i + 1}: ${r.ok ? 'compiled clean' : 'problems'} (${r.blocks ?? 0} blocks, ${r.chars ?? 0} chars)` + (r.errors.length ? ' → ' + r.errors.join(' | ') : ''), r.ok ? 's' : ''));
    }
  } else if (ev === 'fail') { log('Failed: ' + d.error, 's'); alert(d.error); }
  else if (ev === 'result') showResult(d);
}

function showResult(r) {
  state.history = (r.history || []).slice(-8);
  const parts = [`<div class="card"><span class="badge ${r.ok ? 'b-ok' : 'b-bad'}">${r.ok ? 'VERIFIED' : 'NEEDS ATTENTION'}</span> <span class="small">${r.rounds} round(s)</span><div class="msg" style="margin-top:8px">${esc(r.explanation || '')}</div></div>`];
  r.scripts.forEach((s, i) => {
    const flags = [s.ok ? '<span class="badge b-ok">compiled clean</span>' : '<span class="badge b-bad">has problems</span>'];
    if (s.roundtripOk) flags.push('<span class="badge b-ok">lossless round-trip</span>');
    if (s.tooLong) flags.push('<span class="badge b-warn">over 16,384 chars</span>');
    parts.push(`<div class="card"><b>Script ${i + 1}</b> ${flags.join(' ')} <span class="small">${s.blocks ?? 0} blocks · ${s.chars ?? 0} chars</span>
      ${s.errors.length ? `<div class="note">${s.errors.map(esc).join('<br>')}</div>` : ''}
      <details open><summary>Luau</summary><pre class="lua">${esc(s.luau)}</pre></details>
      ${s.payload ? `<div style="margin-top:8px"><b>Import string</b> <button class="copy ghost" data-i="${i}">Copy</button></div><pre id="pl${i}">${esc(s.payload)}</pre>` : ''}</div>`);
  });
  $('out').innerHTML = parts.join('');
  document.querySelectorAll('.copy').forEach((b) => { b.onclick = () => { navigator.clipboard.writeText(r.scripts[b.dataset.i].payload); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1500); }; });
}

// ---------- VM ----------
function setVmState(t) { $('vmState').textContent = t; }
function connectVm(url, token) {
  url = url.trim().replace(/\/$/, '');
  state.vm = { url, token: token.trim() };
  setVmState('VM connected: ' + url);
  $('vmUrl').value = url; $('vmToken').value = token.trim(); save();
  startLive();
}
$('vmSave').onclick = () => { if (!$('vmUrl').value || !$('vmToken').value) return alert('Paste the VM URL and token.'); connectVm($('vmUrl').value, $('vmToken').value); };
$('vmCreate').onclick = async () => {
  if (!$('renderKey').value.trim()) return alert('Paste your Render API key.');
  $('vmCreate').disabled = true; setVmState('Creating VM on Render…');
  try {
    const r = await api('/vm/create', { renderKey: $('renderKey').value.trim(), repo: $('vmRepo').value.trim() });
    if (r.token) { connectVm(r.url, r.token); setVmState(`VM created: ${r.url}. First build takes 5-10 min; the live view starts when it is up. Token saved in this browser.`); }
    else setVmState(`VM already exists: ${r.url}. Paste its token below to connect.`);
  } catch (e) { setVmState('Could not create VM: ' + e.message); }
  $('vmCreate').disabled = false;
};
$('vmCheck').onclick = async () => {
  try { const r = await api('/vm/status', { renderKey: $('renderKey').value.trim() }); setVmState(r.exists ? `VM ${r.plan} plan, deploy: ${r.deploy ? r.deploy.status : 'none'}, ${r.url}` : 'No VM exists yet.'); }
  catch (e) { setVmState('Status failed: ' + e.message); }
};
$('vmDel').onclick = async () => {
  if (!confirm('Delete the VM service from Render?')) return;
  try { await api('/vm/delete', { renderKey: $('renderKey').value.trim() }); state.vm = null; stopLive(); setVmState('VM deleted.'); } catch (e) { setVmState('Delete failed: ' + e.message); }
};

// Live view: the browser connects straight to the VM (token in the URL, wss).
function stopLive() { if (state.ws) { state.ws.close(); state.ws = null; } $('liveCard').style.display = 'none'; }
function startLive() {
  stopLive(); if (!state.vm) return;
  $('liveCard').style.display = ''; $('liveMsg').textContent = 'Connecting… (a sleeping free VM takes up to a minute to wake)';
  const ws = new WebSocket(state.vm.url.replace(/^http/, 'ws') + '/live?token=' + encodeURIComponent(state.vm.token));
  ws.binaryType = 'blob'; state.ws = ws;
  ws.onmessage = (m) => { const old = $('live').src; $('live').src = URL.createObjectURL(m.data); if (old.startsWith('blob:')) URL.revokeObjectURL(old); $('liveMsg').textContent = 'Live'; };
  ws.onclose = () => { if (state.ws === ws) $('liveMsg').textContent = 'Disconnected (the VM may be asleep or still building).'; };
  ws.onerror = () => { $('liveMsg').textContent = 'Cannot reach the VM yet.'; };
}
$('liveToggle').onclick = () => { if (state.ws) { stopLive(); $('liveCard').style.display = ''; $('liveToggle').textContent = 'Resume'; $('liveMsg').textContent = 'Paused'; } else { $('liveToggle').textContent = 'Pause'; startLive(); } };

// ---------- engine tools ----------
function tool(which) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === which));
  const dec = which === 'dec';
  $('tool').innerHTML = `<textarea id="tin" placeholder="${dec ? 'Paste a RetroStudio import string' : 'Paste Luau'}"></textarea><div class="row" style="margin-top:8px"><button id="tgo">${dec ? 'Decode to Luau' : 'Convert to import string'}</button></div><div id="tout" style="margin-top:8px"></div>`;
  $('tgo').onclick = async () => {
    try {
      const r = dec ? await api('/decode', { payload: $('tin').value }) : await api('/encode', { luau: $('tin').value });
      $('tout').innerHTML = dec ? `<pre class="lua">${esc(r.luau)}</pre>` : `${r.errors.length ? `<div class="note">${r.errors.map(esc).join('<br>')}</div>` : ''}<div class="small">${r.blocks} blocks · ${r.chars} chars ${r.tooLong ? '· over the 16,384 limit' : ''}</div><pre>${esc(r.payload || '')}</pre>`;
    } catch (e) { $('tout').innerHTML = `<div class="note">${esc(e.message)}</div>`; }
  };
}
document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => tool(b.dataset.t); });
init();
