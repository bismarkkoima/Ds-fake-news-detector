#!/usr/bin/env bash
# Compiles tests/java into tests/fixtures/coretest.jar (committed). Needs a JDK 8-21.
set -euo pipefail
cd "$(dirname "$0")"
b=$(mktemp -d); trap 'rm -rf "$b"' EXIT
mkdir -p fixtures "$b/c"
javac -nowarn -Xlint:none -proc:none -source 8 -target 8 -XDstringConcat=inline -encoding UTF-8 -bootclasspath ../emulator-core/runtime.jar -d "$b/c" java/*.java
printf 'MIDlet-Name: Core Test\nMIDlet-1: Core Test,, CoreTest\nMIDlet-2: Screens,, ScreenTest\nMIDlet-3: Bench,, Bench\n' > "$b/mf"
jar cfm fixtures/coretest.jar "$b/mf" -C "$b/c" .
