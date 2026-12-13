#!/usr/bin/env bash
# Hourly backup of the game's SQLite files (docs/betrieb.en.md, "Backups"): for each `volume=regex` of MMO_BACKUP_VOLUMES
# the matching files of that volume are copied online (the game keeps running; mmo-backup.mjs in the game image, SQLite's
# backup API) to MMO_BACKUP_DIR/<UTC time>/<volume>/<path>, packed, and the newest MMO_BACKUP_KEEP runs (default 72, three
# days of hours) kept. Each host says what it holds in ~/.config/mmo-backup.env (read by mmo-backup.service):
#   big:  MMO_BACKUP_VOLUMES="phi-spaces-mmo_mmo-space-data=^world-[a-z]+\.sqlite$ phi-spaces-mmo_mmo-agent-data=^npc-agents/[^/]+/[a-z]+\.sqlite$"
#   nano: MMO_BACKUP_VOLUMES="phi-spaces-mmo_mmo-space-data=^accounts\.sqlite$"
# Without it: the world Spaces of big. By hand: spaces-mmo/deploy/mmo-backup.sh
# Restore one file: stop the container that holds it, unpack the copy over the file in the volume (and delete its -wal
# and -shm), start it again. The copies are readable by the user running this only (mode 0600/0700); they are not
# encrypted and stay on this host.
set -euo pipefail
# the copies hold accounts and worlds: only the user running this may read them
umask 077
DIR="${MMO_BACKUP_DIR:-$HOME/phi-backup/mmo-hourly}"
KEEP="${MMO_BACKUP_KEEP:-72}"
VOLUMES="${MMO_BACKUP_VOLUMES:-phi-spaces-mmo_mmo-space-data=^world-[a-z]+\.sqlite\$}"
IMAGE="${MMO_BACKUP_IMAGE:-phi-spaces-mmo:prod}"
HERE="$(cd "$(dirname "$0")" && pwd)"
RUN="$DIR/$(date -u +%Y-%m-%dT%H%MZ)"
mkdir -p "$RUN"
t0=$(date +%s)
failed=0
# the copies must belong to the user running this. With rootless Docker (big and nano) the container's root already is
# that user, and a chown to its uid inside the container would give them to another, mapped uid
owner="$(id -u):$(id -g)"
if docker info -f '{{.SecurityOptions}}' 2>/dev/null | grep -q rootless; then owner=""; fi
for set in $VOLUMES; do
	volume="${set%%=*}" match="${set#*=}"
	out="$RUN/${volume#phi-spaces-mmo_}"
	mkdir -p "$out"
	# root in the container: the volume's files belong to the image's user, the output folder to the one running this
	if docker run --rm --user 0 -e MATCH="$match" -e OUT_OWNER="$owner" -v "$volume:/d" -v "$out:/out" -v "$HERE/mmo-backup.mjs:/backup.mjs:ro" \
		--entrypoint node "$IMAGE" --no-warnings /backup.mjs > "$out/backup.log" 2>&1 \
		&& find "$out" \( -name '*.sqlite-wal' -o -name '*.sqlite-shm' \) -delete \
		&& find "$out" -name '*.sqlite' -exec gzip -q {} +; then :
	else failed=1; fi
	sed "s|^|${volume#phi-spaces-mmo_}: |" "$out/backup.log"
done
chmod -R go-rwx "$RUN"
# the newest KEEP runs stay; failed runs count too, so a host that keeps failing does not fill its disk
rotate() { { ls -1d "$DIR"/20??-??-??T????Z "$DIR"/20??-??-??T????Z-failed 2>/dev/null || true; } | sort | head -n -"$KEEP" | xargs -r rm -rf; }
if [ "$failed" = 1 ]; then mv "$RUN" "$RUN-failed"; echo "[mmo-backup] failed: $RUN-failed" >&2; rotate; exit 1; fi
echo "[mmo-backup] $RUN $(du -sh "$RUN" | cut -f1) in $(( $(date +%s) - t0 )) s"
rotate
