#!/usr/bin/env bash
# One-time live-voice setup on a voice-capable clock (fastclock: the Fusion HAT
# has the speaker and the mic). Run on the Pi as root, from the deployed copy:
#
#   sudo bash ~/SuperClock/scripts/setup-voice-pi.sh
#
# It changes ONE thing, the Chromium managed policy that lets the kiosk page
# use the microphone without a prompt (nobody can click a prompt on a clock),
# and only for http://localhost:3000. Everything else it only checks and
# prints: the HAT card, ALSA's default device, the speaker amp. Idempotent.
#
# The LiveKit values are not set here. They go in the server's environment
# file: ~/SuperClock/.env on fastclock (the live unit reads it through
# EnvironmentFile=), /etc/default/superclock on a freshly provisioned Pi.
# See .claude/rules/pi-deployment.md, "Voice".

set -u

if [ "$(id -u)" -ne 0 ]; then
  echo "setup-voice-pi: run as root (sudo bash $0)." >&2
  exit 1
fi

CARD="sndrpigooglevoi"
POLICY_DIR="/etc/chromium/policies/managed"
POLICY="$POLICY_DIR/superclock-voice.json"

echo "== Fusion HAT card"
if ! aplay -l 2>/dev/null | grep -q "$CARD"; then
  echo "setup-voice-pi: no '$CARD' playback card. Is the Fusion HAT seated and the googlevoicehat overlay on? Nothing changed." >&2
  exit 2
fi
if ! arecord -l 2>/dev/null | grep -q "$CARD"; then
  echo "setup-voice-pi: no '$CARD' capture card, so no microphone. Nothing changed." >&2
  exit 2
fi
echo "playback and capture: $CARD present"

echo "== ALSA default device (Chromium uses it; there is no PipeWire or PulseAudio on the kiosk)"
if [ -f /etc/asound.conf ] && grep -qE '^pcm\.!default[[:space:]]+hat' /etc/asound.conf && grep -q "card $CARD" /etc/asound.conf; then
  echo "default pcm is 'hat', which uses $CARD"
else
  echo "WARNING: /etc/asound.conf does not make the HAT the default; Chromium may play to HDMI and hear nothing."
fi
aplay -L 2>/dev/null | head -8

echo "== Speaker amp"
AMP="/sys/class/fusion_hat/fusion_hat/speaker"
if [ -r "$AMP" ]; then
  echo "amp: $(cat "$AMP") (1 is on)"
else
  echo "WARNING: $AMP not readable; the SunFounder driver may not be loaded."
fi

echo "== Chromium microphone policy"
mkdir -p "$POLICY_DIR"
WANT='{"AudioCaptureAllowedUrls":["http://localhost:3000"]}'
if [ -f "$POLICY" ] && [ "$(cat "$POLICY")" = "$WANT" ]; then
  echo "unchanged: $POLICY"
else
  printf '%s\n' "$WANT" > "$POLICY"
  chmod 644 "$POLICY"
  echo "wrote $POLICY"
fi
echo "Chromium reads it at start: restart the kiosk (pkill -TERM chromium) or let the next deploy do it."
