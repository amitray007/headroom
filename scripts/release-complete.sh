#!/usr/bin/env bash
# Prints "true" when a server release already holds every binary and SHA256SUMS, else "false".
# Homebrew, npm and PyPI pin those checksums, so the publish job leaves a complete release alone.
# Usage: scripts/release-complete.sh <version>
set -euo pipefail

version=${1:?usage: release-complete.sh <version>}
names=$(gh release view "v$version" --json assets \
  --jq '.assets[] | select(.state == "uploaded") | .name')
for file in headroom-{darwin,linux}-{arm64,x64}.tar.gz SHA256SUMS; do
  grep -qxF "$file" <<<"$names" || { echo false; exit 0; }
done
echo true
