#!/bin/bash
# Minified copies of every script and stylesheet in web/ go to web/min/ (same paths). Caddy serves the copy
# when there is one (deploy/Caddyfile.fumbull, try_files), so the sources in web/ stay readable and are what
# you edit. The build-assets GitHub workflow runs this after each merge to main and commits web/min/.
# Run it yourself with: bash scripts/build_assets.sh   (needs Node; fetches esbuild with npx)
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf web/min
files=$(ls web/*.js web/*.css web/embed/*.js web/embed/*.css 2>/dev/null)
npx --yes esbuild@0.24.2 $files --minify --charset=utf8 --legal-comments=none --log-level=warning --outbase=web --outdir=web/min
echo "Minified $(echo "$files" | wc -w) files into web/min/"
