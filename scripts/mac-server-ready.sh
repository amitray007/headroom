#!/usr/bin/env bash
# The Mac app bundles the server and restarts it only when its version number changes. Refuse a Mac
# release whose server code has fixes or features that no server release carries yet: they would run
# under the old number, and an installed app would keep its old server.
# Usage: scripts/mac-server-ready.sh [commit]. Needs full history and the v* tags.
set -euo pipefail

commit=${1:-HEAD}
version=$(git show "$commit:package.json" | sed -n 's/^  "version": "\([^"]*\)".*/\1/p')
tag="v$version"
git rev-parse --verify --quiet "refs/tags/$tag" >/dev/null || {
  echo "no tag $tag: publish server $version first" >&2
  exit 1
}

# Only the types that make release-please cut a server release. A chore or refactor alone never
# gets one, so it must not block the Mac app.
releasable='^(feat|fix|perf|revert)(\([^)]*\))?!?:|^[a-z]+(\([^)]*\))?!:'
commits=$(git log --no-merges --format='%h %s' "$tag..$commit" -- apps/server apps/web packages)
waiting=$(while IFS= read -r line; do
  if [[ "${line#* }" =~ $releasable ]]; then echo "  $line"; fi
done <<<"$commits"
  git log --no-merges --format='  %h %s' --extended-regexp --grep='^BREAKING[ -]CHANGE:' \
    "$tag..$commit" -- apps/server apps/web packages)
waiting=$(sort -u <<<"$waiting")

if [[ -n "$waiting" ]]; then
  echo "server changes since $tag are not released yet:" >&2
  echo "$waiting" >&2
  echo 'Merge the server release pull request first. See docs/operations/releases.md.' >&2
  exit 1
fi
echo "The bundled server matches $tag."
