#!/usr/bin/env bash
set -euo pipefail

# Helper to rename/copy a downloaded EAS Android APK (e.g. ~/Downloads/application-*.apk)
# to voice-flow-<version>.apk using the version from mobile/package.json.

if [ "${1:-}" = "" ]; then
  echo "Usage: $0 <path-to-downloaded.apk> [output-dir]" >&2
  exit 1
fi

SRC_APK="$1"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MOBILE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PKG_JSON="$MOBILE_DIR/package.json"

if [ ! -f "$SRC_APK" ]; then
  echo "Error: file not found: $SRC_APK" >&2
  exit 1
fi

case "$SRC_APK" in
  *.apk) ;;
  *)
    echo "Error: input file must have a .apk extension: $SRC_APK" >&2
    exit 1
    ;;
esac

if [ ! -s "$SRC_APK" ]; then
  echo "Error: APK file is empty: $SRC_APK" >&2
  exit 1
fi

if [ ! -f "$PKG_JSON" ]; then
  echo "Error: mobile/package.json not found at $PKG_JSON" >&2
  exit 1
fi

VERSION="$(node -p "require('$PKG_JSON').version")"
if [ -z "$VERSION" ]; then
  echo "Error: could not read version from $PKG_JSON" >&2
  exit 1
fi

OUT_DIR="${2:-$(dirname "$SRC_APK")}"
DEST_APK="$OUT_DIR/voice-flow-$VERSION.apk"

mkdir -p "$OUT_DIR"
cp "$SRC_APK" "$DEST_APK"
echo "Renamed APK copied to: $DEST_APK"
