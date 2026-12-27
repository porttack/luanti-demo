# Luanti Lab demo

A demo of the Luanti Lab hub world and teacher dashboard that runs entirely in a browser tab. There is no server behind it: the page carries the game engine (WebAssembly), the VoxeLibre game, a small ready-built world and the dashboard with five invented students. It is made to be hosted as plain files, on GitHub Pages for example.

Status (2026-12-26): works on this Mac, served the way GitHub Pages would serve it. Not published. The students exist only in the dashboard. They do not walk around in the world yet, and the dashboard's buttons do not affect the game.

## Build and try it

    ./build-site.sh                    # puts everything together in site/
    python3 test/pages-server.py       # http://127.0.0.1:4031/luanti-demo/
    node test/check.mjs                # does it start, in headless Chrome
    node test/check.mjs --no-worker    # control: without sw.js it must refuse

`build-site.sh` needs `../luanti-wasm` (built), `../luanti-classroom` and a copy of VoxeLibre. `site/` is not kept in git.

| Path | What it is |
|---|---|
| `src/index.html` | The page: a Play button, then the game with the dashboard beside it |
| `src/sw.js` | Adds the two cross-origin isolation headers the engine needs, which GitHub Pages cannot send. The first visit reloads itself once |
| `world/saved/` | The ready-built world. `./build-world.sh` makes it from nothing. No real class's world, names or builds are in it |
| `world/aaa_democonf/` | The demo's settings: midday, everyone starts on the hub facing the gates |
| `world/zz_build/` | Used only while building the world. Not shipped |

VoxeLibre's music is left out of the download, because the demo has music switched off.

## Licences

Not settled. Before publishing: choose a licence for this repo, and link the source of what the page ships: Luanti (LGPL 2.1 or later) with our engine patch, VoxeLibre (GPL 3 or later, media under its own licences, with a note that the music was removed) and the classroom mod (GPL 3 or later).
