'use strict';
/**
 * Node wrapper for the visual-source-rs engine (MIT, playingNothin) compiled to WebAssembly.
 * Ground-truth VisualSource V4 engine: 425-block catalog, Luau <-> blocks, lossless decode/encode.
 * C ABI: write UTF-8 into wasm memory, call op(ptr,len), get u64 (ptr<<32|len) of a JSON result.
 */
const fs = require('fs');
const path = require('path');

let inst = null;
function load() {
  if (inst) return inst;
  const bytes = fs.readFileSync(path.join(__dirname, '..', 'vendor', 'vs-engine', 'engine.wasm'));
  const mod = new WebAssembly.Module(bytes);
  inst = new WebAssembly.Instance(mod, {}).exports;
  return inst;
}

function put(s) {
  const e = load();
  const buf = Buffer.from(String(s), 'utf8');
  const ptr = e.engine_malloc(buf.length || 1);
  new Uint8Array(e.memory.buffer, ptr, buf.length).set(buf);
  return { ptr, len: buf.length };
}

function call(op, ...strs) {
  const e = load();
  const args = strs.map(put);
  const flat = [];
  for (const a of args) flat.push(a.ptr, a.len);
  const packed = BigInt.asUintN(64, e[op](...flat));
  const ptr = Number(packed >> 32n);
  const len = Number(packed & 0xffffffffn);
  const out = Buffer.from(new Uint8Array(e.memory.buffer, ptr, len)).toString('utf8');
  e.engine_free(ptr, len);
  for (const a of args) e.engine_free(a.ptr, a.len);
  try { return JSON.parse(out); } catch { return { error: 'engine returned non-JSON: ' + out.slice(0, 200) }; }
}

const cleanPayload = (p) => String(p || '').replace(/[\r\n]+/g, '').trim();

module.exports = {
  version() {
    const e = load();
    const mem = new Uint8Array(e.memory.buffer);
    let p = e.engine_version(), s = '';
    while (mem[p]) s += String.fromCharCode(mem[p++]);
    return s;
  },
  /** Luau -> { output: payload, notes, stats:{blocks,gap,encoded_chars,...}, report } or { error } */
  transpile: (luau, label = 'script.luau') => call('transpile_luau', luau, label),
  /** payload -> { output: luau } or { error } */
  toLuau: (payload) => call('toluau_vs', cleanPayload(payload)),
  decode: (payload, label = 'payload') => call('decode_vs', cleanPayload(payload), label),
  roundtrip: (payload, label = 'payload') => call('roundtrip_vs', cleanPayload(payload), label),
  toJson: (payload) => call('vs_to_json', cleanPayload(payload)),
  encode: (payload) => call('encode_vs', cleanPayload(payload)),
  findBlock: (name) => call('find_block', name),
};
