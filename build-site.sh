#!/bin/bash
# Put the demo together in site/, from this repo and its two neighbours:
#   ../luanti-wasm/www        the browser engine (./build_www.sh there makes it)
#   ../luanti-classroom       the classroom mod and the dashboard demo pane
#   VOXELIBRE=DIR             the game (default ~/luanti-survival/games/mineclone2)
set -euo pipefail
cd "$(dirname "$0")"
WASM=${WASM:-../luanti-wasm/www}; CLASSROOM=${CLASSROOM:-../luanti-classroom}
VOXELIBRE=${VOXELIBRE:-$HOME/luanti-survival/games/mineclone2}
release=$(sed -n 's/.*src="\([0-9a-f]*\)\/launcher.js".*/\1/p' "$WASM/index.html" | head -1)
[ -n "$release" ] && [ -f "$WASM/$release/luanti.wasm" ] || { echo "no engine build in $WASM"; exit 1; }
rm -rf site .build; mkdir -p site .build/game/luanti/games .build/world/luanti/worlds/demo/worldmods
cp -R "$WASM/$release" "site/$release"; rm -f "site/$release/.htaccess"

# The game without its background music, which the demo has switched off (most of the download).
rsync -a --exclude .git --exclude /menu/theme.ogg --exclude /mods/PLAYER/mcl_music/sounds \
  --exclude /mods/ITEMS/mcl_jukebox/sounds "$VOXELIBRE/" .build/game/luanti/games/mineclone2/
W=.build/world/luanti/worlds/demo
cp world/world.mt world/saved/* "$W/"
cp -R world/aaa_democonf world/demo_students "$CLASSROOM/mod/classroom" "$W/worldmods/"
pack() { (cd ".build/$1" && COPYFILE_DISABLE=1 tar cf - luanti) | zstd -19 -T0 -q -f -o "site/$release/packs/$2.pack"; }
pack game mineclone2 & pack world demoworld & wait

version=$(cd "site/$release" && find . -type f | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256 | cut -c1-12)
sed -e "s/@VERSION@/$version/" -e "s/@RELEASE@/$release/" src/sw.js > site/sw.js
cp "$CLASSROOM/assets/demo/pane.html" "$CLASSROOM/assets/demo/sim.js" site/
cp "$CLASSROOM/assets/img/favicon.ico" "$CLASSROOM/assets/img/favicon.svg" "$CLASSROOM/assets/img/apple-touch-icon.png" site/
# In this demo there is a game behind them, so the pane's banner says so.
grep -q 'Five invented students, no game behind them.' site/pane.html || { echo "the pane's banner text changed"; exit 1; }
sed -i '' 's/Five invented students, no game behind them\./Five invented students, walking around in the game./' site/pane.html
# Below the students: how to get around in the game.
grep -q '<ul id="list"></ul>' site/pane.html || { echo "the pane's student list changed"; exit 1; }
sed -i '' '/<ul id="list"><\/ul>/r src/hints.html' site/pane.html
mb=$(( ($(cat "site/$release"/packs/*.pack "site/$release/luanti.wasm" | wc -c) + 500000) / 1000000 ))
game=$(sed -n "s/^version *= *//p" "$VOXELIBRE/game.conf")
sed -e "s/@GAME@/$game/" -e "s/@RELEASE@/$release/" -e "s/@SIZE@/$mb/" src/index.html > site/index.html
touch site/.nojekyll
rm -rf .build
ls -la "site/$release/packs"; du -sh site
