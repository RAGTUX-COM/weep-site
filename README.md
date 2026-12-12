# weep.cc

The informational site and the manual for WEEP, built to static files.

```
npm install     # one dependency: marked
npm run build   # -> dist/weep
npm run serve   # build, then serve it on http://localhost:4321/
npm run watch   # the same, rebuilding on every change
```

`just build` and `just serve` do the same. On a Mac without node,
`nix-shell -p nodejs --run 'just build'`.

This repository was the `site/` folder of [WEEP](https://github.com/RAGTUX-COM/WEEP)'s
until 2026-12-12, and its history up to then is that folder's. Paths below such as
`crates/weep/...` and `docs/...` are WEEP's repository; `just mock` and `just media` read a
checkout of it, `../weep` unless `WEEP_REPO` names another.

The build exits 1 if any internal link or in-page anchor does not resolve, so a
cross-reference into the manual cannot rot unnoticed.

## Why the builder is vendored

`build.mjs`, `lib/` and `shared/` are a copy of the builder in the `ragtux.com`
repository, by way of Scoria's `site/`, which also builds `ragtux.com`,
`lapstack.ragtux.com` and `scoria.cc`. They are kept **byte-identical on
purpose**, so a fix made on any side can be copied across whole rather than
merged, with two deliberate exceptions:

- `package.json` names this copy and defaults its scripts to the one site.
- `lib/highlight.mjs` highlights `weep` as a shell command, where Scoria's copy
  knows `scoria`.

Hence the slightly redundant `sites/weep/`.

## Layout

```
build.mjs              routes, assets, search index, sitemap, link check
lib/markdown.mjs       front matter, marked renderer (anchors, callouts, TOC)
lib/highlight.mjs      dependency-free highlighter (shell, rust, json, lua, toml)
lib/template.mjs       the page shell: top bar, sidebar, on-this-page, pager, footer
shared/                copied into /assets — site.css, site.js, Fira fonts
sites/weep/site.json   host, nav, sidebar order, footer, the CTA button
sites/weep/content/    the pages; .md is rendered, .html is passed through
sites/weep/assets/     logo.svg, favicon.svg, weep.css, weep.js, platform.js and JetBrains Mono, over shared/
sites/weep/assets/img/app/  WEEP's README screenshots, re-cut by `just media`
sites/weep/assets/mock.*    the landing page's window mockup: mock.css and mock.js by hand,
                       mock-icons.svg and mock-data.js made by `just mock`
dist/weep/             the output to deploy (gitignored)
```

A page at `content/docs/tools.md` is served at `/docs/tools/`. Front matter
takes `title`, `description`, `layout` (`doc` or `page`) and `noindex`; pages
under `/docs` default to the `doc` layout. The sidebar order lives in
`site.json`, and the prev/next pager follows it, so a new page has to be added
there to be reachable.

## The look

`shared/site.css` is the vendored stylesheet and is not edited here. Everything
that makes weep.cc look like itself is in `sites/weep/assets/weep.css`: the page
is drawn as the editor's own window in its Dark Purple theme, and kept plain.

- Islands. The page is the window's background and every block of content a
  rounded panel on it, 8 px apart with 8 px corners (the app's `ISLAND_RADIUS`),
  with no frames and no shadows. The manual is three of them: the sidebar, the
  page and its outline. The top bar and the footer sit on the window itself.
- The colours are the theme file's
  (`crates/weep/assets/themes/dark_purple.json`), each token commented with the
  key it is read from. The light theme is Fleet Light's greys with the same
  purples.
- The resize highlight. In a gap between two islands a 2 px line follows the
  pointer, brightest beside it and fading out along the gap, in the theme's
  `highlight.resize` colour. `assets/weep.js` (named in `site.json`'s
  `scripts`) only writes the pointer's place into `--px` and `--py`; the line
  is a gradient fixed to the viewport, painted by pseudo-elements of the
  islands. Without the script or a hovering pointer there is no line.
- One face, JetBrains Mono, for everything. Ligatures are off, so a file name
  keeps the characters typed.

The landing page's own blocks (`.hero-cols`, `.hero-words`, `.win` with its
`.tab`, `.pair`) are in the same file. The window mockup has its own, `mock.css`.

## The window mockup

The landing page's first figure is WEEP's window drawn in HTML with the macOS
toolbar, in place of a screenshot (which a reader without scripts still gets,
and which the manual's tools page keeps). It is a drawing, not the program:
`assets/mock.js` builds it into `#mock` and `assets/mock.css` paints it in Fleet
Dark, with the colours named by their theme keys and the sizes by the app's
constants (`crates/weep/src/theme.rs`), so a constant corrected there is
corrected here by hand. The toolbar's panel buttons, the gaps between islands
(with the resize highlight), the Files tree, tabs, the caret, Symbols, the Git
tool's check boxes and commit, and Search over the files shown all answer;
nothing is edited or saved.

`just mock` (`tools/make_mock.py`) cuts its two generated files out of
WEEP's repository: `mock-icons.svg`, a sprite of the app's own icons (WEEP's
drawings and the Apache-licensed expui ones, credited in the file), and
`mock-data.js`, the first lines of a few real source files. Run it again when
those files or icons change. The window is the one place the site sets text in
Inter, the app's interface face: `fonts/inter-*.woff2` are Latin subsets of the
TTFs the app bundles, with `LICENSE-Inter.txt` beside them.

The JetBrains Mono faces in `assets/fonts/` are subsets of the TTFs the app
bundles (`crates/weep/assets/fonts`), cut with `pyftsubset` to Latin, arrows,
box drawing and block elements; `LICENSE-JetBrainsMono.txt` ships beside them.

## The marks

`assets/logo.svg` is the logo, the 🥲 (U+1F972) from Google's Noto Emoji as
published, and `assets/favicon.svg` is its simplified form for small sizes. They
are copies of `emoji_u1f972.svg` and `logo-small.svg` in
`crates/weep/assets/icons/noto`, and `docs/img/marks/weep.svg`, the README's
mark, is a copy of the first. Both are Apache 2.0;
`assets/LICENSE-Noto-Emoji.txt` ships beside them and the legal page links to it.

## The downloads

Every download link is GitHub's address for a file of the newest release,
`https://github.com/RAGTUX-COM/WEEP/releases/latest/download/<file>`, so the site needs no
rebuild when a release is made. That address needs a file name without a version in it:
WEEP's release workflow attaches each archive as `weep-linux-x64.tar.gz`,
`weep-macos-universal.zip` and `weep-windows-x64.zip` (each with a `.sha256`) beside the
versioned ones. A release without those names breaks the links.

The landing page offers them twice: in the hero as a button of two lines with the
platform's mark, wearing the selected tab's ring, and at the page's end as the Get WEEP band
(`#download`, where the top bar's Download leads), a card per platform. The marks are WEEP's
own drawings (a prompt, a command key, a window of four panes), no platform's logo. The
styles are under "downloads" in `weep.css`.

All three links are in the markup. `assets/platform.js` (named in `site.json`'s `scripts`)
reads the visitor's platform from the browser and, in a row marked `data-dl-row`, keeps the
matching `data-dl` button and hides the other two; in the band it marks the visitor's card
(`data-you`: the selected tab's fill, a "Yours" chip) and lets the other two cards' buttons
step back; on the Download and run page it marks the visitor's row of the table. Without
the script, or on a phone, all three stand alike. Nothing is asked of any server for this.

The version shown in the hero's badge and in the two notices (`content/index.html`,
`content/docs/index.md`) is still text, changed by hand at a release.

## Deploying

`dist/weep` is plain static files. `404.html`, `robots.txt`, `sitemap.xml` and
`search-index.json` are generated; search is client-side against that index,
and there is no server. Serve it from the web root of weep.cc with the host
answering unknown paths with `404.html`.
