#!/bin/bash
# Build the demo world from nothing: the hub, the museum, creative and ocean floors, and the middle
# of survival and PvP. It runs the desktop game as a server on its own port for about a minute.
# Nothing comes from a real class's world. The result goes to world/saved/ (or the folder given).
#   ./build-world.sh [OUTDIR]
set -euo pipefail
cd "$(dirname "$0")"
OUT=${1:-world/saved}; CLASSROOM=${CLASSROOM:-../luanti-classroom}; PORT=${PORT:-30077}
VOXELIBRE=${VOXELIBRE:-$HOME/luanti-survival/games/mineclone2}
LUANTI=${LUANTI:-$HOME/Applications/luanti.app/Contents/MacOS/luanti}
SEED=3 # chosen because the middles of survival and PvP are both good land, not beach or sea
T=$(mktemp -d); W=$T/demo; G="$T/home/Library/Application Support/minetest/games"
mkdir -p "$W/worldmods" "$G"; ln -s "$VOXELIBRE" "$G/mineclone2"
cp -R world/aaa_democonf world/zz_build "$CLASSROOM/mod/classroom" "$W/worldmods/"
{ grep -v demo_students world/world.mt; echo "load_mod_zz_build = true"; } > "$W/world.mt"
printf 'name = nobody\nserver_announce = false\nfixed_map_seed = %s\n' "$SEED" > "$T/conf"
HOME=$T/home "$LUANTI" --server --gameid mineclone2 --world "$W" --config "$T/conf" --port "$PORT" --logfile "$T/log" > "$T/out" 2>&1 &
pid=$!
done_yet() { grep -q "all areas are built" "$T/log" && grep -q "ZZ survival" "$T/log" && grep -q "ZZ pvp" "$T/log"; }
for _ in $(seq 1 180); do kill -0 $pid 2>/dev/null || break; done_yet 2>/dev/null && break; sleep 1; done
kill -INT $pid 2>/dev/null || true; wait $pid || true
done_yet || { echo "the world was not finished. Log: $T/log"; exit 1; }
[ "$(grep -c 'ZZ gate .* = classroom:portal_' "$T/log")" = 5 ] || { echo "a gate is missing. Log: $T/log"; exit 1; }
mkdir -p "$OUT"; cp "$W"/{map.sqlite,mod_storage.sqlite,map_meta.txt,env_meta.txt} "$OUT/"
rm -rf "$T"; echo "world saved in $OUT"
