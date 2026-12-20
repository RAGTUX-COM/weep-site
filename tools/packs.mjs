#!/usr/bin/env node
// The pack index (WEEP's docs/plugins.md, step 6): weep.cc/packs/index.json
// and its listing page, made from one entry file per pack.
//
//   node tools/packs.mjs           validate, then write the generated files
//   node tools/packs.mjs --check   validate only; write nothing
//
// Reads   sites/weep/packs/index.schema.json   the format (JSON Schema, a subset checked here)
//         sites/weep/packs/entries/<id>.json   one entry per pack, added by pull request
//         sites/weep/packs/hosted/<id>/        a pack weep.cc serves itself: its folder
// Writes  sites/weep/static/packs/             index.json, index.schema.json, <id>-<version>.zip
//         sites/weep/content/packs/index.html  the listing page
// Both outputs are gitignored and made again by every build (`npm run build` runs this
// first, then build.mjs, which copies static/ to the site's root and renders the page).
//
// A hosted pack's folder is zipped here reproducibly (entries sorted, stored without
// compression, one fixed date, no extra fields), so its bytes depend on its files alone, and
// the build fails unless the zip's size and SHA-256 are the entry's. An entry whose archive is
// elsewhere is checked for form only: its pin is checked by the reviewer (sites/weep/packs/
// README.md) and by WEEP, which refuses an archive that differs from it.
//
// No dependency: node's own zlib (crc32) and crypto.

import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKS = path.join(ROOT, 'sites/weep/packs');
const STATIC_OUT = path.join(ROOT, 'sites/weep/static/packs');
const PAGE_OUT = path.join(ROOT, 'sites/weep/content/packs');
/** Where weep.cc serves the packs it hosts; an entry with an address here must have hosted/<id>/. */
const HOSTED_BASE = 'https://weep.cc/packs/';
const FORMAT = 1;

// ---------------------------------------------------------------------------
// A JSON Schema subset: type, const, enum, required, properties,
// additionalProperties (false), items, pattern, minLength, maxLength,
// minimum, maximum, $ref to #/$defs/... Enough for index.schema.json; a
// keyword it does not know is an error, so the schema cannot say more than
// is checked.

const KNOWN = new Set(['$schema', '$id', '$defs', 'title', 'description', 'type', 'const', 'enum',
  'required', 'properties', 'additionalProperties', 'items', 'pattern', 'minLength', 'maxLength',
  'minimum', 'maximum', '$ref']);

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

export function validate(schema, value, root = schema, at = '') {
  const errors = [];
  const where = at || '(the document)';
  for (const k of Object.keys(schema)) {
    if (!KNOWN.has(k)) throw new Error(`the schema uses ${k} at ${where}, which tools/packs.mjs does not check`);
  }
  if (schema.$ref) {
    const name = schema.$ref.replace(/^#\/\$defs\//, '');
    const def = root.$defs?.[name];
    if (!def) throw new Error(`the schema's ${schema.$ref} is not defined`);
    return validate(def, value, root, at);
  }
  if ('const' in schema && value !== schema.const) {
    errors.push(`${where} must be ${JSON.stringify(schema.const)}`);
    return errors;
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${where} must be one of ${schema.enum.join(', ')}`);
  const t = typeOf(value);
  if (schema.type) {
    const ok = schema.type === t || (schema.type === 'number' && t === 'integer');
    if (!ok) { errors.push(`${where} must be ${schema.type === 'integer' ? 'an integer' : `a ${schema.type}`}`); return errors; }
  }
  if (t === 'string') {
    if (schema.minLength !== undefined && [...value].length < schema.minLength) errors.push(`${where} is shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) errors.push(`${where} is longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${where} (${JSON.stringify(value)}) does not match ${schema.pattern}`);
  }
  if (t === 'integer' || t === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${where} is less than ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${where} is more than ${schema.maximum}`);
  }
  if (t === 'object') {
    for (const k of schema.required || []) {
      if (!(k in value)) errors.push(`${where} has no ${k}`);
    }
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) errors.push(...validate(props[k], v, root, `${at}.${k}`));
      else if (schema.additionalProperties === false) errors.push(`${where} has ${k}, which the format does not know`);
    }
  }
  if (t === 'array' && schema.items) {
    value.forEach((v, i) => errors.push(...validate(schema.items, v, root, `${at}[${i}]`)));
  }
  return errors;
}

// ---------------------------------------------------------------------------
// A reproducible .zip: stored entries in path order, the DOS date 1980-01-01
// 00:00, no extra fields, made by Unix with mode 0644.

function u16(n) { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; }

async function filesOf(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink()) throw new Error(`${path.relative(ROOT, full)} is a link; a pack's folder is plain files`);
    if (e.isDirectory()) out.push(...await filesOf(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

export async function reproducibleZip(dir) {
  const names = (await filesOf(dir)).sort();
  const local = [];
  const central = [];
  let offset = 0;
  const DOS_TIME = 0;
  const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
  for (const name of names) {
    const data = await readFile(path.join(dir, name));
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const header = Buffer.concat([
      u32(0x04034b50), u16(10), u16(0x0800), u16(0), u16(DOS_TIME), u16(DOS_DATE),
      u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0), nameBytes,
    ]);
    local.push(header, data);
    central.push(Buffer.concat([
      u32(0x02014b50), u16((3 << 8) | 20), u16(10), u16(0x0800), u16(0), u16(DOS_TIME), u16(DOS_DATE),
      u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0), u16(0),
      u16(0), u16(0), u32((0o100644 << 16) >>> 0), u32(offset), nameBytes,
    ]));
    offset += header.length + data.length;
  }
  const dirBytes = Buffer.concat(central);
  const end = Buffer.concat([
    u32(0x06054b50), u16(0), u16(0), u16(names.length), u16(names.length),
    u32(dirBytes.length), u32(offset), u16(0),
  ]);
  return Buffer.concat([...local, dirBytes, end]);
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// ---------------------------------------------------------------------------
// pack.toml's few keys the entry repeats, read without a TOML parser: the
// top level's `id`, `version` and `world` as basic strings, and
// `[capabilities]`' booleans and its `processes` list of strings.

export function manifestKeys(text) {
  const out = { capabilities: {} };
  let table = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s+|\s+$/g, '');
    if (!line || line.startsWith('#')) continue;
    const head = /^\[([^\]]+)\]$/.exec(line);
    if (head) { table = head[1].trim(); continue; }
    const kv = /^([A-Za-z0-9_-]+)\s*=\s*(.+?)\s*(#.*)?$/.exec(line);
    if (!kv) continue;
    const [, key, v] = kv;
    let value;
    if (/^"[^"\\]*"$/.test(v)) value = v.slice(1, -1);
    else if (v === 'true' || v === 'false') value = v === 'true';
    else if (/^\[.*\]$/.test(v)) value = [...v.matchAll(/"([^"\\]*)"/g)].map((m) => m[1]);
    else continue;
    if (table === '') out[key] = value;
    else if (table === 'capabilities') out.capabilities[key] = value;
  }
  return out;
}

/** Two capabilities tables equal, an absent key as false or []. */
function sameCaps(a, b) {
  const keys = ['readDocument', 'editDocument', 'readWorkspace', 'writeWorkspace', 'data'];
  if (keys.some((k) => Boolean(a[k]) !== Boolean(b[k]))) return false;
  return JSON.stringify(a.processes || []) === JSON.stringify(b.processes || []);
}

// ---------------------------------------------------------------------------
// The words of what a pack asks for: weep-pack's `Capabilities::grants`,
// the Plugins tab's, kept alike by hand.

const RUN_ANYTHING = new Set(['sh', 'bash', 'zsh', 'fish', 'dash', 'ksh', 'csh', 'tcsh', 'nu', 'cmd',
  'powershell', 'pwsh', 'env', 'xargs', 'nohup', 'sudo', 'doas', 'node', 'deno', 'bun', 'python',
  'python3', 'perl', 'ruby', 'php', 'lua', 'npx', 'nix-shell']);

export function grants(caps) {
  const out = [];
  if (caps.readDocument) out.push(['Read the document it is asked about', false]);
  if (caps.editDocument) out.push(['Edit that document, as one undo step', false]);
  if (caps.readWorkspace) out.push(['Read the files of the workspace', false]);
  if (caps.writeWorkspace) out.push(['Change the files of the workspace', false]);
  if (caps.data) out.push(['Keep data in its own folder', false]);
  const programs = caps.processes || [];
  if (programs.length) {
    const any = programs.some((p) => {
      const file = p.split(/[/\\]/).pop();
      return RUN_ANYTHING.has(file.split('.')[0].toLowerCase());
    });
    out.push([`Run programs: ${programs.join(', ')}${any ? '; may run any program' : ''}`, any]);
  }
  if (!out.length) out.push(['Nothing: it is data only', false]);
  return out;
}

// ---------------------------------------------------------------------------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function size(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function listingPage(index) {
  const head = `---
title: Packs
description: The packs listed in WEEP's pack index, each with its version, what it asks for, its archive's size and SHA-256, its licence and its source.
---
<h1 id="packs">Packs</h1>
<p>The packs listed in WEEP's pack index, <a href="/packs/index.json"><code>/packs/index.json</code></a>
(format ${FORMAT}, its schema <a href="/packs/index.schema.json"><code>index.schema.json</code></a>).
WEEP reads the index only when <code>weep.packs.index.enable</code> is <code>true</code> in your own
settings; its Plugins tab then shows these under <b>Available</b>, and Install downloads the
archive, checks its size and SHA-256 against the ones below and only then unpacks it. A pack
installed is left off until you turn it on. Nothing is updated unasked; there are no accounts,
no ranking and no payments, and the order is the ids'.</p>
<p>A listing says what a pack asks for and where its source is. It is not a review of its code:
read what a pack asks for before you turn it on. <a href="/docs/packs/">Writing a pack</a> says how
to make one and <a href="/docs/packs/#getting-listed">how to get it listed</a>.</p>
`;
  if (!index.packs.length) {
    return `${head}<p><em>No packs are listed yet.</em></p>\n`;
  }
  const cards = index.packs.map((p) => {
    const asks = grants(p.capabilities)
      .map(([w, warn]) => `<li${warn ? ' class="warn"' : ''}>${esc(w)}</li>`).join('');
    return `<section class="pack-entry">
<h2 id="pack-${esc(p.id)}">${esc(p.name)} <small>${esc(p.version)} · <code>${esc(p.id)}</code></small></h2>
<p>${esc(p.description)}</p>
<table>
<tr><th>Needs</th><td>${p.world ? `<code>${esc(p.world)}</code> (it has code, run in WEEP's sandbox)` : 'Nothing: it is data only'}</td></tr>
<tr><th>Asks for</th><td><ul>${asks}</ul></td></tr>
<tr><th>Archive</th><td><a href="${esc(p.archive.url)}">${esc(p.archive.url.split('/').pop())}</a>, ${size(p.archive.size)} (${p.archive.size} bytes)</td></tr>
<tr><th>SHA-256</th><td><code>${esc(p.archive.sha256)}</code></td></tr>
<tr><th>Licence</th><td>${esc(p.license)}</td></tr>
<tr><th>Source</th><td><a href="${esc(p.source)}">${esc(p.source)}</a></td></tr>
</table>
</section>`;
  }).join('\n');
  return `${head}\n${cards}\n`;
}

async function main() {
  const check = process.argv.includes('--check');
  const schema = JSON.parse(await readFile(path.join(PACKS, 'index.schema.json'), 'utf8'));
  const problems = [];
  const entriesDir = path.join(PACKS, 'entries');
  const files = existsSync(entriesDir)
    ? (await readdir(entriesDir)).filter((f) => f.endsWith('.json')).sort()
    : [];
  const packs = [];
  const archives = new Map(); // file name -> bytes
  for (const f of files) {
    const rel = `sites/weep/packs/entries/${f}`;
    let entry;
    try { entry = JSON.parse(await readFile(path.join(entriesDir, f), 'utf8')); }
    catch (e) { problems.push(`${rel}: not JSON (${e.message})`); continue; }
    const errs = validate(schema.$defs.entry, entry, schema, '');
    if (errs.length) { problems.push(...errs.map((e) => `${rel}: ${e.replace('(the document)', 'the entry')}`)); continue; }
    if (f !== `${entry.id}.json`) problems.push(`${rel}: is named for ${entry.id}, so ${entry.id}.json`);
    if (packs.some((p) => p.id.toLowerCase() === entry.id.toLowerCase())) problems.push(`${rel}: the id ${entry.id} is listed twice`);
    const hosted = path.join(PACKS, 'hosted', entry.id);
    if (entry.archive.url.startsWith(HOSTED_BASE)) {
      const name = `${entry.id}-${entry.version}.zip`;
      if (entry.archive.url !== `${HOSTED_BASE}${name}`) {
        problems.push(`${rel}: a pack weep.cc hosts is at ${HOSTED_BASE}${name}`);
      } else if (!existsSync(path.join(hosted, 'pack.toml'))) {
        problems.push(`${rel}: weep.cc hosts it, but sites/weep/packs/hosted/${entry.id}/pack.toml is not there`);
      } else {
        const m = manifestKeys(await readFile(path.join(hosted, 'pack.toml'), 'utf8'));
        for (const k of ['id', 'version', 'world']) {
          if ((m[k] ?? null) !== (entry[k] ?? null)) problems.push(`${rel}: its ${k} is ${JSON.stringify(entry[k] ?? null)} where pack.toml has ${JSON.stringify(m[k] ?? null)}`);
        }
        if (!sameCaps(m.capabilities, entry.capabilities)) problems.push(`${rel}: its capabilities are not pack.toml's`);
        const zip = await reproducibleZip(hosted);
        const hash = sha256(zip);
        if (zip.length !== entry.archive.size || hash !== entry.archive.sha256) {
          problems.push(`${rel}: the zip of hosted/${entry.id} is ${zip.length} bytes, SHA-256 ${hash}; the entry pins ${entry.archive.size} bytes, ${entry.archive.sha256}`);
        }
        archives.set(name, zip);
      }
    } else if (existsSync(hosted)) {
      problems.push(`${rel}: hosted/${entry.id}/ is there but the archive's address is not under ${HOSTED_BASE}`);
    }
    packs.push(entry);
  }
  if (existsSync(path.join(PACKS, 'hosted'))) {
    for (const d of await readdir(path.join(PACKS, 'hosted'))) {
      if (!files.includes(`${d}.json`)) problems.push(`sites/weep/packs/hosted/${d}/ has no entry`);
    }
  }
  packs.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const index = { format: FORMAT, packs };
  const whole = validate(schema, index);
  problems.push(...whole.map((e) => `the index: ${e}`));
  if (problems.length) {
    console.error(`packs: ${problems.length} problem(s)`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`packs: ${packs.length} listed${archives.size ? `, ${archives.size} hosted and their pins checked` : ''}`);
  if (check) return;
  await rm(STATIC_OUT, { recursive: true, force: true });
  await mkdir(STATIC_OUT, { recursive: true });
  await writeFile(path.join(STATIC_OUT, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  await writeFile(path.join(STATIC_OUT, 'index.schema.json'), await readFile(path.join(PACKS, 'index.schema.json')));
  for (const [name, bytes] of archives) await writeFile(path.join(STATIC_OUT, name), bytes);
  await mkdir(PAGE_OUT, { recursive: true });
  await writeFile(path.join(PAGE_OUT, 'index.html'), listingPage(index));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
