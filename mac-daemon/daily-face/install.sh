#!/usr/bin/env bash
# Install the daily-face LaunchAgent on the Mac. Run from the MAIN checkout:
# a LaunchAgent installed from .claude/worktrees/ dangles once the worktree is
# cleaned up (the claude-usage daemon lost its path that way on 2026-05-21).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$SCRIPT_DIR/../.." && pwd)"
case "$REPO" in
  */.claude/worktrees/*)
    echo "error: run this from the main checkout, not a worktree ($REPO)" >&2
    exit 1 ;;
esac

LABEL="com.superclock.daily-face"
TARGET_PLIST="$HOME/Library/LaunchAgents/${LABEL}.plist"
LOG_DIR="$HOME/Library/Logs/superclock"
TSX="$REPO/node_modules/.bin/tsx"
[ -x "$TSX" ] || { echo "error: $TSX missing; run npm ci in $REPO" >&2; exit 1; }
[ -f "$HOME/.claude/skills/codex-image/scripts/codex-image.sh" ] || { echo "error: codex-image skill missing" >&2; exit 1; }

NODE_DIR="$(dirname "$(command -v node)")"
mkdir -p "$LOG_DIR" "$(dirname "$TARGET_PLIST")"
sed \
  -e "s|__TSX__|$TSX|g" \
  -e "s|__SCRIPT__|$SCRIPT_DIR/daily-face.ts|g" \
  -e "s|__REPO__|$REPO|g" \
  -e "s|__PATH__|$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin|g" \
  -e "s|__LOG_DIR__|$LOG_DIR|g" \
  "$SCRIPT_DIR/${LABEL}.plist" > "$TARGET_PLIST"

launchctl unload "$TARGET_PLIST" 2>/dev/null || true
launchctl load "$TARGET_PLIST"
echo "installed: $TARGET_PLIST (04:30 daily, retries to 07:30 and at 12:30)"
echo "logs:      $LOG_DIR/daily-face.*.log"
echo "run now:   launchctl start $LABEL"
