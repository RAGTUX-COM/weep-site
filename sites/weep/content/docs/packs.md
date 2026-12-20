---
title: Writing a pack
description: A WEEP pack is a folder - pack.toml, languages.toml, tree-sitter grammars as Wasm, an optional sandboxed WebAssembly component - checked with weep --check-pack and installed from the Plugins tab or the pack index.
---

# Writing a pack

WEEP's plugins are **packs**. The languages WEEP knows (Rust, the web languages, C and
C++, TOML, Markdown, SQL, jig) are bundled packs, written in the same format a pack of your
own uses. A pack is data wherever it can be: rows for the language table, a grammar, and,
only where it needs code, a WebAssembly component that runs in a sandbox with the
capabilities it asks for and nothing else. A pack never paints: whatever it shows, WEEP
draws with its own pieces, in both skins.

> **Warning** The component interface, the WIT package `weep:pack@0.2.0`, is experimental
> until packs not written by WEEP's authors use it. The data format (`pack.toml`,
> `languages.toml`, grammars) is what the bundled packs are made of.

## The folder

A pack is a folder named for its id:

```
<id>/pack.toml           the manifest: id, name, version, world, capabilities, parts
<id>/languages.toml      the rows: languages, servers, formatters
<id>/grammars/<name>/    a tree-sitter grammar as <name>.wasm, highlights.scm, folds.scm
<id>/pack.wasm           the component, if the pack has code
<id>/data/               the pack's own data (the `data` capability)
```

Only `pack.toml` is required. A pack of rows alone (a language, its server) needs no code
at all. Snippets, themes and keymaps in a pack are not read yet; `--check-pack` notes them.

Your packs live in `packs/<id>/` in WEEP's config folder (`~/.config/weep/packs/`,
`%APPDATA%\weep\packs\` on Windows). Nothing is ever read from a workspace's `.weep/` or
`.fleet/` folder.

## pack.toml

```toml
id = "zig"
name = "Zig"
version = "0.1.0"
description = "Zig: the grammar, comments and zls"
```

- `id`: ASCII letters, digits and `-`, at most 64; the folder's name. It may not be `weep`,
  `fleet` or the first part of a key the bundled packs use.
- `name`: what the Plugins tab calls it.
- `version`: `major.minor.patch`.
- `description`: optional, one line.
- For a pack with code: `world` (`"weep:pack@0.2.0"`) and `parts`, the world's exports the
  component has: `actions`, `test-runner`, `build-tool`, `manifest-help`, and from 0.2.0 on
  `tool`, `status`, `settings`, `code-vision`, `goto`.
- `[capabilities]`, below.

A key the format does not know refuses the pack, at the top level as in `[capabilities]`.

## languages.toml

`[[language]]`, `[[server]]` and `[[formatter]]` tables, with the field names of WEEP's
language table. A row leaves out what it does not set.

```toml
[[language]]
id = "zig"
name = "Zig"
extensions = ["zig", "zon"]
grammar = "zig"
line_comment = "// "
servers = ["zls"]

[[server]]
id = "zls"
name = "zls"
programs = [{ name = "zls" }]
root_markers = ["build.zig"]
roots = "marker"
section = "zig"
optional = true
```

The rows name the grammar `zig`, so the pack carries `grammars/zig/` (below); without it
`--check-pack` refuses the language. A pair is a two-item array (`block_comment = ["/*", "*/"]`); an enum is its variant's name
(`roots = "marker"`) or a one-key table (`marker = { files = ["*.x"] }`). A server's
`defaults` and `init_options` are JSON text in a string. The bundled packs in WEEP's
repository (`packs/c-cpp`, `packs/toml`, `packs/web`) are complete examples.

Some names are a pack's own: its settings keys are under `<id>.`, its actions are
`<id>:<action>`, and a test runner or build tool its component supplies is named
`<id>:<name>`. A pack that claims a language id, an extension, a server, a run.json type, a
test runner or a build tool another pack has is not loaded, and the Plugins tab says which
and why.

Nothing of a pack shows until a file of one of its languages is in the workspace.

## Grammars

A grammar is a folder `grammars/<name>/`, and the rows name it (`grammar = "<name>"`):

- `<name>.wasm`, built with the tree-sitter CLI 0.27.x: `tree-sitter build --wasm -o <name>.wasm .`
  in the grammar's repository. It exports one `tree_sitter_<x>` function.
- `highlights.scm`, with tree-sitter's usual capture names, mapped onto the theme's colours as
  the bundled grammars' are. A capture WEEP has no colour for paints nothing; `--check-pack`
  lists them.
- `folds.scm`, optional: each `@fold` capture over several rows folds.

Nothing else is read (`injections.scm`, `locals.scm`, `tags.scm`, `indents.scm` are noted).
Keep the grammar's `LICENSE` beside it. A grammar from a pack highlights, parses, folds and
reports syntax errors; symbols and the other per-grammar tools give nothing for it yet.

## The world: code in a component

A pack that needs code is a WebAssembly component, `pack.wasm`, written against the WIT
world in WEEP's repository (`crates/weep-plugin/wit/pack.wit`, package `weep:pack@0.2.0`; a
0.1.0 component still loads). It imports what it uses (`document`, `notify`, `settings`,
`shown`, ...) and exports the parts it has:

| Part | What it gives |
|---|---|
| `actions` | Commands `<id>:<action>`, each a check and a run: in Goto's actions, bindable in `keymap.json` |
| `test-runner` | A test runner's output read into the Tests tool's events |
| `build-tool` | A build tool's project tree |
| `manifest-help` | Completion and versions in a manifest file |
| `tool` | A tool in a panel: a tree or a list as data, with an empty state |
| `status` | Status bar items: text, a tooltip, an action on a click |
| `settings` | A settings page from a JSON schema's subset, keys under `<id>.` |
| `code-vision` | Entries over a document's lines |
| `goto` | A group of items in Goto |

The sample pack, `examples/pack` in WEEP's repository, has one of most of them, in Rust, and
its `README.md` says how to build it: the `wasm32-unknown-unknown` target, then
`wasm-tools component new` (no WASI). A call has a budget of about 100 ms (a check about
10 ms); one that runs over or traps is reported and the pack is started again.

## Capabilities

Each is off unless `[capabilities]` says `true`. The Plugins tab shows them in these words
before you turn a pack on, and a pack is never on until you turn it on.

| Key | What it allows |
|---|---|
| `readDocument` | Read the document a call is about |
| `editDocument` | Edit it, through the editor, as one undo step |
| `readWorkspace` | Read the files under the workspace's roots |
| `writeWorkspace` | Change files under the roots |
| `data` | Its own `data/` folder |
| `processes` | Start the programs listed (`processes = ["zig"]`), by name or path, never a shell line |

`network` is never granted: `network = true` refuses the pack. A server in the rows reaches
the network as WEEP's own servers do. Listing a shell or an interpreter (`sh`, `node`,
`python`, ...) in `processes` is allowed, and shown as "may run any program".

## Checking it

```sh
weep --check-pack path/to/zig
```

checks the folder as WEEP would load it: the manifest, the rows against the table, the
grammars and their queries, and the component against the worlds this WEEP speaks and the
manifest's `parts`. It prints notes and errors and exits 1 when the pack would not load.

To try it, the Plugins tab's gear has **Install from Disk...**, which takes the folder or a
`.zip` of it. The pack is installed off; turn it on and start WEEP again.

## Getting listed

WEEP can read an index of packs from weep.cc, [`/packs/index.json`](/packs/), when
`weep.packs.index.enable` is `true` in your own settings (never a workspace's). Its Plugins
tab then lists them under **Available**, and Install downloads the archive and checks its
size and SHA-256 against the index before unpacking it. Nothing is fetched while the key is
off, nothing is updated unasked, and there are no accounts, no ranking and no payments.

To list a pack, open a pull request on [weep.cc's repository](https://github.com/RAGTUX-COM/weep-site)
adding one file, `sites/weep/packs/entries/<id>.json`:

```json
{
  "id": "zig",
  "name": "Zig",
  "version": "0.1.0",
  "description": "Zig: the grammar, comments and zls",
  "capabilities": {},
  "archive": {
    "url": "https://example.org/releases/zig-pack-0.1.0.zip",
    "size": 48213,
    "sha256": "<the archive's SHA-256, lowercase hex>"
  },
  "license": "MIT",
  "source": "https://example.org/zig-pack"
}
```

- `id`, `name`, `version` and `capabilities` are your `pack.toml`'s; `world` too, for a pack
  with code (leave it out for one that is data only).
- The archive is a `.zip` of the pack's folder (the folder itself, or its files at the top),
  at an HTTPS address that will not change, at most 64 MB. `sha256sum` gives its hash.
- `license` is an SPDX expression; `source` is the pack's repository, over HTTPS.

The build checks every entry against the index's schema
([`index.schema.json`](/packs/index.schema.json)). A reviewer downloads the archive, checks
its pin and runs `weep --check-pack` on it before merging. A new version is a pull request
changing the entry. WEEP never updates a pack unasked.
