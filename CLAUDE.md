# luanti-demo

The playable demo of the Luanti Lab hub and dashboard, as static files. Readers are teachers
deciding whether to try it. Shared rules are in `~/.claude/CLAUDE.md`. See README.md for the file map.

- Everything in it is public once pushed. Never build the world from `~/luanti-hub`: that is the
  live class server, with students' names and work. `build-world.sh` starts from nothing.
- The students are invented. Never use a real name.
- The classroom mod and the dashboard pane belong to `../luanti-classroom`, the engine to
  `../luanti-wasm`. Change them there, not here.
- Ports: 4031 for the test page, 30077 for the world build.
- The students' names, places and moves come from `../luanti-classroom/tools/dashboard/demo-sim.js`.
- Not checked: Safari, Firefox, Chromebooks, a real GitHub Pages address. The ocean floor is very dark.
