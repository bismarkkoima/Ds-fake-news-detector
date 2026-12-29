#!/usr/bin/env bash
# Compiles the class library (java/) to runtime.jar. Needs a JDK 8-21; the result is committed.
set -euo pipefail
cd "$(dirname "$0")"
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
find java -name '*.java' > "$out/list"; mkdir "$out/c"
javac -nowarn -Xlint:none -proc:none -source 8 -target 8 -XDstringConcat=inline -g:none -bootclasspath "$out/c" -d "$out/c" @"$out/list"
jar cfM runtime.jar -C "$out/c" .
ls -l runtime.jar
