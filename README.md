# Luanti Lab demo

A demo of the Luanti Lab hub world and teacher dashboard that runs entirely in a browser tab. There is no server behind it: the page carries the game engine (WebAssembly), the VoxeLibre game, a small ready-built world and the dashboard with five invented students. It is made to be hosted as plain files, on GitHub Pages for example.

The classroom mod, the dashboard and the lessons this demonstrates are in [porttack/luanti-classroom](https://github.com/porttack/luanti-classroom) ([README](https://github.com/porttack/luanti-classroom/blob/main/README.md)), with the documentation at [luanti-classroom.porttack.com](https://luanti-classroom.porttack.com/).

Status (2026-12-26): published at https://porttack.github.io/luanti-demo/. The five students walk around in the world, and these dashboard controls reach the game: the checkboxes, Pause, Hub, teams and their names, the plot icons, messages, opening and closing worlds, team roles and "Look only" (both shown on name tags), the notes question and "Open on their screens" (which opens the notebook on your own screen). The capture the flag score is simulated: the students go to the PvP area but do not play it out. Block counts and passwords have nothing behind them in the demo.

## Build and try it

    ./build-site.sh                    # puts everything together in site/
    python3 test/pages-server.py       # http://127.0.0.1:4031/luanti-demo/
    node test/check.mjs                # does it start, in headless Chrome
    node test/check.mjs --gates        # every gate, for the students and the teacher
    node test/check.mjs --again        # a second visit starts from the files already in the browser
    node test/check.mjs --no-worker    # control: without sw.js it must refuse

`build-site.sh` needs `../luanti-wasm` (built), `../luanti-classroom` and a copy of VoxeLibre. `site/` is not kept in git.

| Path | What it is |
|---|---|
| `src/index.html` | The page: a Play button, then the game with the dashboard beside it |
| `src/sw.js` | Keeps the big files in the visitor's browser after the first visit. Adds the two cross-origin isolation headers the engine needs, which GitHub Pages cannot send. The first visit reloads itself once |
| `world/saved/` | The ready-built world. `./build-world.sh` makes it from nothing. No real class's world, names or builds are in it |
| `world/aaa_democonf/` | The demo's settings: midday, everyone starts on the hub facing the gates |
| `world/demo_students/` | The walking students. They act out what the dashboard's simulation says. The page sends it into the game through the engine's terminal pipe, and trusts this one mod to read it (`secure.trusted_mods`). Never do that on a real server |
| `world/zz_build/` | Used only while building the world. Not shipped |

VoxeLibre's music is left out of the download, because the demo has music switched off.

## Publish

    ./publish.sh    # builds site/ and replaces the gh-pages branch with it

The branch holds one commit, replaced each time, so old copies of the game do not pile up in the repo.

## Licences

No licence has been chosen yet for this repo's own files. The page ships other people's work, credited and linked on its first screen: Luanti (LGPL 2.1 or later) in paradust7's browser build with our patch (`classroom-engine.patch` in `porttack/luanti-wasm`), VoxeLibre (GPL 3 or later, media under its own licences, music left out) and the classroom mod (GPL 3 or later). VoxeLibre's licence and credit files are inside the pack.
