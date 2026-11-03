#!/usr/bin/env bash
# Rebuilds apps/web/public/sounds from the Kenney ZIPs in sounds-incoming/ (needs ffmpeg + unzip + python3).
# Usage, from the repo root:  bash tools/sounds/convert.sh
set -euo pipefail
IN=sounds-incoming; RAW=$(mktemp -d); OUT=apps/web/public/sounds
mkdir -p "$OUT"
for z in casino-audio rpg-audio interface-sounds music-jingles; do unzip -q -o "$IN/kenney_$z.zip" -d "$RAW/$z"; done
C=$RAW/casino-audio/Audio; G=$RAW/rpg-audio/Audio; I=$RAW/interface-sounds/Audio
J="$RAW/music-jingles/Audio/8-Bit jingles"; P="$RAW/music-jingles/Audio/Pizzicato jingles"

# conv <source.ogg> <name> [extra filters]: mono, 44.1 kHz, peak at -1 dB, 96 kbps MP3
conv() {
  local peak gain
  peak=$(ffmpeg -hide_banner -i "$1" -af volumedetect -f null - 2>&1 | grep max_volume | awk '{print $5}')
  gain=$(python3 -c "print(-1.0-($peak))")
  ffmpeg -hide_banner -loglevel error -y -i "$1" -ac 1 -ar 44100 -af "volume=${gain}dB${3:-}" -c:a libmp3lame -b:a 96k "$OUT/$2.mp3"
}
for n in 1 2 3 4; do conv "$C/card-place-$n.ogg" "play-$n"; done
conv "$C/card-slide-1.ogg" deal-1; conv "$C/card-slide-3.ogg" deal-2; conv "$C/card-slide-5.ogg" deal-3
conv "$C/card-shuffle.ogg" shuffle ",atrim=0:1.6,afade=t=out:st=1.2:d=0.4"
conv "$C/card-fan-1.ogg" sweep
conv "$C/chips-stack-1.ogg" chip-1; conv "$C/chips-stack-3.ogg" chip-2
conv "$C/dice-shake-1.ogg" dice-shake; conv "$C/dice-throw-1.ogg" dice-1; conv "$C/dice-throw-3.ogg" dice-2
conv "$G/handleCoins.ogg" coins; conv "$G/bookFlip1.ogg" page
conv "$I/click_002.ogg" click; conv "$I/toggle_001.ogg" toggle; conv "$I/select_002.ogg" select
conv "$I/error_004.ogg" error; conv "$I/pluck_001.ogg" turn
conv "$J/jingles_NES12.ogg" round-good; conv "$J/jingles_NES11.ogg" round-bad
conv "$J/jingles_NES05.ogg" round-start; conv "$J/jingles_NES13.ogg" game-over
conv "$P/jingles_PIZZI02.ogg" trick-won
rm -rf "$RAW"
echo "Done: $(ls "$OUT"/*.mp3 | wc -l) files in $OUT"
