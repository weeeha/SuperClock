#!/usr/bin/env bash
set -euo pipefail
TARGET_PLIST="$HOME/Library/LaunchAgents/com.superclock.daily-face.plist"
launchctl unload "$TARGET_PLIST" 2>/dev/null || true
rm -f "$TARGET_PLIST"
echo "removed: $TARGET_PLIST (the archive is left alone)"
