#!/usr/bin/env bash
# Move an existing Headroom (database, master key, auth secret) into a deployment's volumes.
# Run on the host after the deployment has started once, so its container and volumes exist:
#   ./import-local.sh <folder with headroom.db, headroom.key, headroom.auth-secret> [project]
# The project is the Compose project name. It is needed only when the host runs several Headrooms;
# Dokploy uses its own name, not "headroom".
# Stop the old instance first and keep it stopped: two instances refreshing the same accounts
# rotate each other's sign-ins out.
set -euo pipefail

usage='usage: ./import-local.sh <folder with headroom.db, headroom.key, headroom.auth-secret> [project]'
source_dir=$(cd "${1:?$usage}" && pwd)
project=${2:-}
for file in headroom.db headroom.key headroom.auth-secret; do
  [[ -s "$source_dir/$file" ]] || { echo "missing $source_dir/$file" >&2; exit 1; }
done

# Start from the container, not from volume names: a wrong name makes Docker create an empty volume.
filters=(--filter label=com.docker.compose.service=headroom)
if [[ -n "$project" ]]; then filters+=(--filter "label=com.docker.compose.project=$project"); fi
found=$(docker ps --all "${filters[@]}" --format '{{.ID}} {{.Label "com.docker.compose.project"}}')
if [[ -z "$found" ]]; then
  echo "no Headroom container${project:+ in project $project}: start the deployment once, then import" >&2
  exit 1
fi
if [[ "$found" == *$'\n'* ]]; then
  echo 'several Headroom containers; add the project name from the second column:' >&2
  echo "$found" >&2
  exit 1
fi
container=${found%% *}
for path in /var/lib/headroom/data /etc/headroom; do
  docker inspect --format '{{range .Mounts}}{{.Destination}}{{"\n"}}{{end}}' "$container" |
    grep -xF "$path" >/dev/null || { echo "container $container has no volume at $path" >&2; exit 1; }
done
image=$(docker inspect --format '{{.Image}}' "$container")
echo "Importing into project ${found#* }, container $container"

docker stop "$container" >/dev/null
stamp=$(date -u +%Y%m%dT%H%M%SZ)
# A one-off root container on the same volumes, with only the capabilities needed to copy and hand
# the files to the app user. It keeps the replaced files in each volume first.
docker run --rm --network none --user root --cap-drop ALL \
  --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER \
  --volumes-from "$container" --volume "$source_dir:/import:ro" \
  --env "BACKUP=before-import-$stamp" --entrypoint sh "$image" -c '
    set -eu
    keep() {
      dir=$1
      shift
      mkdir -m 700 "$dir/$BACKUP"
      for file in "$@"; do
        if [ -e "$dir/$file" ]; then cp -p "$dir/$file" "$dir/$BACKUP/"; fi
      done
    }
    keep /var/lib/headroom/data headroom.db headroom.db-wal headroom.db-shm
    keep /etc/headroom master.key auth.secret
    rm -f /var/lib/headroom/data/headroom.db-wal /var/lib/headroom/data/headroom.db-shm
    cp /import/headroom.db /var/lib/headroom/data/headroom.db
    cp /import/headroom.key /etc/headroom/master.key
    cp /import/headroom.auth-secret /etc/headroom/auth.secret
    chown -R headroom:headroom /var/lib/headroom/data /etc/headroom
    chmod 600 /var/lib/headroom/data/headroom.db /etc/headroom/master.key /etc/headroom/auth.secret
  '
echo "Imported. The replaced files are in before-import-$stamp in each volume."
echo "Start it with: docker start $container"
