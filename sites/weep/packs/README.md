# The pack index

`https://weep.cc/packs/index.json`, made by `tools/packs.mjs` at every build from the files
here. WEEP reads it only when `weep.packs.index.enable` is true in the user's own settings
(WEEP's `docs/plugins.md`, step 6).

```
index.schema.json    the format (format 1), served beside the index
entries/<id>.json    one entry per pack, added and changed by pull request
hosted/<id>/         a pack weep.cc serves itself: its folder, zipped by the build
```

An entry names its archive by address, size and SHA-256. WEEP downloads it on the user's
click and refuses it unless both match, before unpacking anything.

## Reviewing an entry

1. `npm run packs` (or `just packs`): the entry against the schema, one entry per id, the
   file named for its id.
2. Download the archive and check its pin: `curl -LO <url> && sha256sum <file> && wc -c <file>`.
3. Unpack it and run `weep --check-pack <folder>`: it must load, and its `pack.toml`'s id,
   version, world and capabilities must be the entry's.
4. Read what it asks for. A pack listing a shell or an interpreter in `processes` "may run
   any program"; it is listed only with a reason in the pull request.

Nothing is ranked: the index is in the ids' order. A removal is a pull request deleting the
entry.

## A pack weep.cc hosts

An entry whose `archive.url` is `https://weep.cc/packs/<id>-<version>.zip` has its folder in
`hosted/<id>/`. The build zips it reproducibly (entries sorted, stored, one fixed date), so
the zip's bytes depend on the files alone, and fails unless its size and SHA-256 are the
entry's and its `pack.toml`'s id, version, world and capabilities are too. After changing
the folder, run `node tools/packs.mjs --check`: it prints the new size and hash to put in the
entry.

`hosted/sample/` is WEEP's `examples/pack` (`pack.toml` and the built `pack.wasm`, MIT),
copied from WEEP's repository at the commit that built it; copy both again when it changes.
