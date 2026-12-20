# weep.cc: the site and the manual for WEEP (https://github.com/RAGTUX-COM/WEEP).

# The WEEP checkout `mock` and `media` cut from: beside this repository unless WEEP_REPO says otherwise
weep := env_var_or_default("WEEP_REPO", "../weep")

default:
    @just --list

# Build weep.cc into dist/weep (needs node; on macOS without it: nix-shell -p nodejs --run 'just build')
build:
    npm install --silent && node tools/packs.mjs && node build.mjs weep

# Build weep.cc and serve it on http://localhost:4321/
serve:
    npm install --silent && node tools/packs.mjs && node build.mjs weep --serve

# Re-cut the site's copy of WEEP's README screenshots from its docs/img/app (1600 px wide)
media:
    for f in {{weep}}/docs/img/app/*.png; do \
        if command -v sips >/dev/null; then sips -Z 1600 "$f" --out sites/weep/assets/img/app/ >/dev/null; \
        else cp -f "$f" sites/weep/assets/img/app/; fi; \
    done
    @echo "sites/weep/assets/img/app refreshed from {{weep}}/docs/img/app"

# Cut the landing page's window mockup's icons and file excerpts out of the WEEP checkout
mock:
    python3 tools/make_mock.py {{weep}}

# Check the pack index's entries and the hosted packs' pins, writing nothing
packs:
    node tools/packs.mjs --check
