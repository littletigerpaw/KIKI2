#!/usr/bin/env bash
# Pulls KIKI Studio's core (the editor, renderer, document format and templates) from the KIKI Studio project
# into the web app. That project is the master copy of the core; KIKI-only additions live outside apps/web/src/studio.
#
#   ./scripts/sync-studio.sh                       # from ~/Desktop/KIKI-STUDIO (or ~/Desktop/BSTUDIO, its old name)
#   ./scripts/sync-studio.sh /path/to/kiki-studio
set -euo pipefail
if [ $# -ge 1 ]; then ROOT="$1"
elif [ -d "$HOME/Desktop/KIKI-STUDIO" ]; then ROOT="$HOME/Desktop/KIKI-STUDIO"
else ROOT="$HOME/Desktop/BSTUDIO"; fi
SRC="$ROOT/packages"
DEST="$(cd "$(dirname "$0")/.." && pwd)/apps/web/src/studio"
[ -d "$SRC/schema/src" ] || { echo "Can't find the KIKI Studio project's packages at $SRC" >&2; exit 1; }
for pkg in schema renderer editor templates exporter; do
  rm -rf "$DEST/$pkg"
  mkdir -p "$DEST/$pkg"
  cp -R "$SRC/$pkg/src/." "$DEST/$pkg/"
done
REV=$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo "unknown")
printf 'Copied from the KIKI Studio project (%s) at %s on %s by scripts/sync-studio.sh.\nDo not edit here; change the KIKI Studio project and sync.\n' "$ROOT" "$REV" "$(date +%Y-%m-%d)" > "$DEST/SOURCE.txt"
echo "Synced KIKI Studio core ($REV) from $ROOT into apps/web/src/studio"
