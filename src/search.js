'use strict';
/** Web search + page reading for the agent. Keyless by default (DuckDuckGo HTML), optional Tavily/Brave/Serper keys. */
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
const strip = (h) => decode(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

async function ddg(query, n) {
  const r = await fetch('https://html.duckduckgo.com/html/', {
    method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'q=' + encodeURIComponent(query), signal: AbortSignal.timeout(20000),
  });
  const html = await r.text();
  const out = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  let m;
  while ((m = re.exec(html)) && out.length < n) {
    let url = decode(m[1]);
    const u = url.match(/uddg=([^&]+)/); if (u) url = decodeURIComponent(u[1]);
    if (url.startsWith('//')) url = 'https:' + url;
    out.push({ title: strip(m[2]), url, snippet: strip(m[3] || '') });
  }
  if (!out.length && /anomaly|captcha|unusual traffic/i.test(html)) throw new Error('DuckDuckGo asked for a captcha (too many searches). Add a Tavily or Brave key.');
  return out;
}

async function tavily(query, n, key) {
  const r = await fetch('https://api.tavily.com/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, max_results: n }), signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`Tavily ${r.status}`);
  const j = await r.json();
  return (j.results || []).map((x) => ({ title: x.title, url: x.url, snippet: x.content }));
}
async function brave(query, n, key) {
  const r = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${n}`, { headers: { 'X-Subscription-Token': key, Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`Brave ${r.status}`);
  const j = await r.json();
  return (j.web?.results || []).map((x) => ({ title: x.title, url: x.url, snippet: strip(x.description || '') }));
}
async function serper(query, n, key) {
  const r = await fetch('https://google.serper.dev/search', { method: 'POST', headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ q: query, num: n }), signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`Serper ${r.status}`);
  const j = await r.json();
  return (j.organic || []).map((x) => ({ title: x.title, url: x.link, snippet: x.snippet }));
}


async function jget(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} ${r.status}`);
  return r.json();
}
async function devforum(q, n) {
  const j = await jget(`https://devforum.roblox.com/search.json?q=${encodeURIComponent(q)}`);
  const topics = new Map((j.topics || []).map((t) => [t.id, t]));
  return (j.posts || []).slice(0, n).map((p) => ({
    title: (topics.get(p.topic_id)?.title) || p.name, url: `https://devforum.roblox.com/t/${p.topic_id}/${p.post_number || 1}`,
    snippet: strip(p.blurb || ''), source: 'Roblox DevForum',
  }));
}
async function stackoverflow(q, n) {
  const j = await jget(`https://api.stackexchange.com/2.3/search/advanced?q=${encodeURIComponent(q)}&site=stackoverflow&pagesize=${n}&order=desc&sort=relevance&filter=withbody`);
  return (j.items || []).map((x) => ({ title: decode(x.title), url: x.link, snippet: strip(x.body || '').slice(0, 300), source: 'StackOverflow' }));
}
async function wikipedia(q, n) {
  const j = await jget(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=${n}`);
  return (j.query?.search || []).map((x) => ({ title: x.title, url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(x.title.replace(/ /g, '_')), snippet: strip(x.snippet), source: 'Wikipedia' }));
}
async function githubCode(q, n, token) {
  if (!token) return [];
  const j = await jget(`https://api.github.com/search/code?q=${encodeURIComponent(q)}&per_page=${n}`, { Authorization: `Bearer ${token}` });
  return (j.items || []).map((x) => ({ title: `${x.repository.full_name}/${x.path}`, url: x.html_url, snippet: '', source: 'GitHub' }));
}

/** Free layered search: scripting-focused sources in parallel, then DuckDuckGo if all came back empty. */
async function freeSearch(query, n, githubToken) {
  const jobs = [devforum(query, n), stackoverflow(query, n), githubCode(query, n, githubToken)];
  if (!/\b(roblox|lua|luau|script|retro)/i.test(query)) jobs.push(wikipedia(query, 3));
  const settled = await Promise.allSettled(jobs);
  let out = settled.filter((s) => s.status === 'fulfilled').flatMap((s) => s.value);
  // interleave sources so one site doesn't dominate
  const by = {}; out.forEach((r) => (by[r.source] = by[r.source] || []).push(r));
  const mixed = []; for (let i = 0; i < n; i++) for (const k of Object.keys(by)) if (by[k][i]) mixed.push(by[k][i]);
  if (mixed.length) return mixed.slice(0, n);
  try { return await ddg(query, n); } catch (e) { return []; }
}

async function search(query, { n = 6, tavilyKey, braveKey, serperKey, githubToken } = {}) {
  if (tavilyKey) return tavily(query, n, tavilyKey);
  if (braveKey) return brave(query, n, braveKey);
  if (serperKey) return serper(query, n, serperKey);
  return freeSearch(query, n, githubToken);
}

/** Fetch a page and return readable text. Blocks private/internal addresses. */
async function readPage(url, maxChars = 6000) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http(s) URLs');
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i.test(u.hostname) || u.hostname.endsWith('.internal')) throw new Error('Private addresses are blocked');
  const r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  const ct = r.headers.get('content-type') || '';
  if (!/text|json|xml/.test(ct)) throw new Error(`Not a text page (${ct})`);
  const body = await r.text();
  const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const text = /html/.test(ct) ? strip(body) : body;
  return { url, title: title ? strip(title) : '', text: text.slice(0, maxChars), truncated: text.length > maxChars };
}

module.exports = { search, readPage };
