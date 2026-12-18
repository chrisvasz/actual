#!/bin/sh
# Usage: ./tlc.sh MCMaster.cfg [extra TLC args]
# Expects tools/tla2tools.jar (gitignored; see README).
cd "$(dirname "$0")"
JAVA=${JAVA:-$(command -v /opt/homebrew/opt/openjdk/bin/java || command -v java)}
cfg=$1; shift
exec "$JAVA" -Djava.io.tmpdir="${TMPDIR:-/tmp}" -XX:+UseParallelGC -cp tools/tla2tools.jar tlc2.TLC \
  -config "$cfg" -workers auto -metadir "states/${cfg%.cfg}-$$" -deadlock -noGenerateSpecTE "$@" Sync.tla
