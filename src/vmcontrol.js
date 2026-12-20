'use strict';
/**
 * Lets the AI app create / inspect / use / delete its own browser VM on Render.
 * The VM is a Docker web service built from a GitHub repo (see /vm in the project).
 *
 * SAFETY
 *  - plan defaults to "free" and is ALWAYS sent explicitly (Render's own default is a paid plan).
 *  - A paid plan is only used when the caller passes allowPaid:true, and only from this allow-list.
 *  - Keys are passed per call and never stored.
 */
const crypto = require('crypto');

const API = 'https://api.render.com/v1';
const FREE = 'free';
const PAID_OK = ['starter', 'standard', '0.5c-512mb', '1c-2g', '2c-4g'];

async function render(key, method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not json */ }
  if (!r.ok) throw new Error(`Render ${r.status}: ${(json && (json.message || json.error)) || text.slice(0, 200)}`);
  return json;
}

async function ownerId(key) {
  const o = await render(key, 'GET', '/owners?limit=20');
  if (!o.length) throw new Error('No Render workspace found for this key');
  return o[0].owner.id;
}

async function findByName(key, name) {
  const list = await render(key, 'GET', `/services?name=${encodeURIComponent(name)}&limit=20`);
  const hit = list.map((x) => x.service).find((s) => s.name === name);
  return hit || null;
}

function publicInfo(s, token) {
  const url = s.serviceDetails && s.serviceDetails.url;
  return {
    id: s.id,
    name: s.name,
    url,
    plan: s.serviceDetails && s.serviceDetails.plan,
    suspended: s.suspended,
    dashboard: s.dashboardUrl,
    token: token || undefined,
  };
}

/**
 * Create the VM service (idempotent: if the name exists it is returned, not duplicated).
 * opts: { name, repo, branch, plan, allowPaid, desktop }
 */
async function createVm(key, opts = {}) {
  const name = opts.name || 'retro-ai-vm';
  const repo = opts.repo;
  if (!repo || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('repo must be a https://github.com/owner/name URL');
  const plan = opts.plan || FREE;
  if (plan !== FREE && !(opts.allowPaid && PAID_OK.includes(plan))) {
    throw new Error(`Plan "${plan}" costs money. Pass allowPaid:true to confirm, or use the free plan.`);
  }
  if (opts.desktop && plan === FREE) {
    throw new Error('Desktop mode needs about 2 GB RAM (plan 1c-2g, paid). Free plan only supports lite mode.');
  }
  const existing = await findByName(key, name);
  if (existing) return { created: false, ...publicInfo(existing) };

  const token = crypto.randomBytes(24).toString('hex');
  const body = {
    type: 'web_service',
    name,
    ownerId: await ownerId(key),
    repo,
    branch: opts.branch || 'main',
    autoDeploy: 'yes',
    envVars: [
      { key: 'VM_TOKEN', value: token },
      { key: 'DESKTOP', value: opts.desktop ? '1' : '0' },
    ],
    serviceDetails: {
      runtime: 'docker',
      plan,
      region: opts.region || 'frankfurt',
      numInstances: 1,
      healthCheckPath: '/health',
      envSpecificDetails: { dockerfilePath: './Dockerfile', dockerContext: '.' },
    },
  };
  const res = await render(key, 'POST', '/services', body);
  const s = res.service || res;
  return { created: true, ...publicInfo(s, token), note: 'First build takes 5-10 minutes. Save the token: it is shown only now.' };
}

async function status(key, name = 'retro-ai-vm') {
  const s = await findByName(key, name);
  if (!s) return { exists: false };
  const deploys = await render(key, 'GET', `/services/${s.id}/deploys?limit=1`);
  const d = deploys[0] && deploys[0].deploy;
  return { exists: true, ...publicInfo(s), deploy: d ? { status: d.status, commit: d.commit && d.commit.message && d.commit.message.slice(0, 60) } : null };
}

async function removeVm(key, name = 'retro-ai-vm') {
  const s = await findByName(key, name);
  if (!s) return { deleted: false, reason: 'not found' };
  await render(key, 'DELETE', `/services/${s.id}`);
  return { deleted: true, name };
}

/** Call a tool on a running VM. */
async function vmTool(vm, tool, args = {}) {
  if (!vm || !vm.url || !vm.token) throw new Error('VM url and token are required');
  if (!/^https:\/\/[\w.-]+\.onrender\.com\/?$/.test(vm.url)) throw new Error('VM url must be an https://*.onrender.com address');
  const r = await fetch(`${vm.url.replace(/\/$/, '')}/tool/${encodeURIComponent(tool)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${vm.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(90000), // free services cold-start slowly
  });
  if (r.status === 401) throw new Error('VM rejected the token');
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'VM tool failed');
  return j.result;
}

module.exports = { createVm, status, removeVm, vmTool, FREE };
