// node --test tools/   (npm test): the pack index's validator, its zip and its words.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, reproducibleZip, sha256, manifestKeys, grants, listingPage } from './packs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schema = JSON.parse(await readFile(path.join(ROOT, 'sites/weep/packs/index.schema.json'), 'utf8'));
const good = JSON.parse(await readFile(path.join(ROOT, 'sites/weep/packs/entries/sample.json'), 'utf8'));
const entry = (e) => validate(schema.$defs.entry, e, schema, '');

test('the sample entry and an index of it are valid', () => {
  assert.deepEqual(entry(good), []);
  assert.deepEqual(validate(schema, { format: 1, packs: [good] }), []);
  assert.deepEqual(validate(schema, { format: 1, packs: [] }), []);
});

test('a bad entry is refused, each fault named', () => {
  const bad = (change, words) => {
    const e = structuredClone(good);
    change(e);
    const errs = entry(e);
    assert.ok(errs.some((x) => x.includes(words)), `${words}: ${errs.join('; ')}`);
  };
  bad((e) => { e.id = 'no spaces'; }, '.id');
  bad((e) => { e.version = '1.0'; }, '.version');
  bad((e) => { delete e.license; }, 'has no license');
  bad((e) => { e.archive.sha256 = 'ABC'; }, '.archive.sha256');
  bad((e) => { e.archive.size = 0; }, 'less than 1');
  bad((e) => { e.archive.url = 'http://weep.cc/packs/x.zip'; }, '.archive.url');
  bad((e) => { e.capabilities.network = true; }, 'network');
  bad((e) => { e.capabilities.processes = 'sh'; }, 'must be a array');
  bad((e) => { e.rank = 1; }, 'rank');
  bad((e) => { e.world = 'other:pack@1.0.0'; }, '.world');
  assert.ok(validate(schema, { format: 2, packs: [] }).length);
});

test('a zip of a folder has the same bytes each time and no dates', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'packs-'));
  await mkdir(path.join(dir, 'grammars/x'), { recursive: true });
  await writeFile(path.join(dir, 'pack.toml'), 'id = "x"\n');
  await writeFile(path.join(dir, 'grammars/x/highlights.scm'), '(x) @y\n');
  const a = await reproducibleZip(dir);
  const b = await reproducibleZip(dir);
  assert.equal(sha256(a), sha256(b));
  assert.equal(a.readUInt32LE(0), 0x04034b50);
  // The first entry is grammars/x/highlights.scm: sorted, not in the order written.
  assert.equal(a.subarray(30, 30 + 'grammars/x/highlights.scm'.length).toString(), 'grammars/x/highlights.scm');
});

test("pack.toml's keys are read for the entry's comparison", () => {
  const m = manifestKeys('# c\nid = "sample"\nversion = "0.2.0" # v\nworld = "weep:pack@0.2.0"\n[capabilities]\nreadDocument = true\nprocesses = ["tap", "sh"]\n');
  assert.equal(m.id, 'sample');
  assert.equal(m.version, '0.2.0');
  assert.deepEqual(m.capabilities, { readDocument: true, processes: ['tap', 'sh'] });
});

test("the words are weep-pack's", () => {
  assert.deepEqual(grants({}), [['Nothing: it is data only', false]]);
  assert.deepEqual(grants({ processes: ['/usr/bin/python3'] }), [['Run programs: /usr/bin/python3; may run any program', true]]);
  assert.ok(listingPage({ format: 1, packs: [] }).includes('No packs are listed yet'));
  assert.ok(listingPage({ format: 1, packs: [good] }).includes('pack-sample'));
});
