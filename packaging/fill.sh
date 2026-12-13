#!/usr/bin/env bash
# Usage: packaging/fill.sh VERSION SHA256SUMS OUT_DIR
# Copies packaging/ to OUT_DIR with @VERSION@ and @SHA_<PLATFORM>@ filled in from the release checksums.
set -euo pipefail
version=$1 sums=$2 out=$3
mkdir -p "$out" && cp -r "$(dirname "$0")"/. "$out"
args=(-e "s/@VERSION@/$version/g")
while read -r sha file; do
  key=$(sed -E "s/^fizzdoc-$version-(.*)\.(tar\.gz|zip)$/\1/" <<<"$file" | tr 'a-z-' 'A-Z_')
  [[ $key == "$file" ]] && continue
  args+=(-e "s/@SHA_${key}@/$sha/g")
done <"$sums"
find "$out" -type f ! -name fill.sh ! -name README.md -exec sed -i "${args[@]}" {} +
if grep -rq '@SHA_\|@VERSION@' "$out" --exclude=fill.sh --exclude=nfpm.yaml --exclude=README.md; then
  echo "Unfilled placeholders:" && grep -rn '@SHA_\|@VERSION@' "$out" --exclude=fill.sh --exclude=nfpm.yaml --exclude=README.md && exit 1
fi
