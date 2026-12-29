#!/usr/bin/env bash
# Compiles the demo MIDlets against GlassME's own class library into ../demos. Needs a JDK 8-21 and python3.
set -euo pipefail
cd "$(dirname "$0")"
b=$(mktemp -d); trap 'rm -rf "$b"' EXIT
mkdir -p ../demos
python3 assets.py "$b/res"
pack() { # folder MainClass Title
  local c=$b/$1; mkdir -p "$c"
  javac -nowarn -Xlint:none -proc:none -source 8 -target 8 -XDstringConcat=inline -encoding UTF-8 -bootclasspath ../emulator-core/runtime.jar -d "$c" "$1"/*.java
  cp "$b/res/theme.mid" "$c/"; [ "$1" = keylab ] && cp "$b/res/blip.wav" "$c/"
  cp "$b/res/$1.png" "$c/icon.png"
  printf 'Manifest-Version: 1.0\nMIDlet-Name: %s\nMIDlet-Vendor: GlassME\nMIDlet-Version: 1.0.0\nMIDlet-Icon: /icon.png\nMIDlet-1: %s, /icon.png, %s\nMicroEdition-Configuration: CLDC-1.1\nMicroEdition-Profile: MIDP-2.0\nNokia-MIDlet-Original-Display-Size: 240,320\n' "$3" "$3" "$2" > "$b/mf"
  jar cfm "../demos/$1.jar" "$b/mf" -C "$c" .
}
pack starhopper StarHopper "Star Hopper"
pack keylab KeyLab "Key Lab"
ls -l ../demos
