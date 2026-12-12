#!/usr/bin/env bash
# Pulls KIKI Studio's core (the editor, renderer, document format and templates) from BSTUDIO into the web app.
# BSTUDIO is the master copy of the core; KIKI-only additions live outside apps/web/src/studio.
#
#   ./scripts/sync-studio.sh                 # from ~/Desktop/BSTUDIO
#   ./scripts/sync-studio.sh /path/to/BSTUDIO
set -euo pipefail
SRC="${1:-$HOME/Desktop/BSTUDIO}/packages"
DEST="$(cd "$(dirname "$0")/.." && pwd)/apps/web/src/studio"
[ -d "$SRC/schema/src" ] || { echo "Can't find BSTUDIO packages at $SRC" >&2; exit 1; }
for pkg in schema renderer editor templates exporter; do
  rm -rf "$DEST/$pkg"
  mkdir -p "$DEST/$pkg"
  cp -R "$SRC/$pkg/src/." "$DEST/$pkg/"
done
REV=$(git -C "$SRC/.." rev-parse --short HEAD 2>/dev/null || echo "unknown")
printf 'Copied from BSTUDIO %s on %s by scripts/sync-studio.sh. Do not edit here; change BSTUDIO and sync.\n' "$REV" "$(date +%Y-%m-%d)" > "$DEST/SOURCE.txt"
echo "Synced KIKI Studio core from BSTUDIO $REV into apps/web/src/studio"
