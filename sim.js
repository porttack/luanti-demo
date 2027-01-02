// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Eric Brown
//
// A pretend server for the teacher dashboard page. It stands in for /api/*, so the real page
// (tools/dashboard/public/index.html) runs on a static site with no game behind it: five invented
// students wander between places, go idle, lag, and answer the dashboard's buttons.
// make-demo.mjs builds the demo page from the real page plus this file.
//
// The same file runs in a browser (it replaces window.fetch for /api/ paths) and in Node (the test).

(function (root) {
  'use strict';

  const AREAS = ['hub', 'creative', 'ocean', 'survival', 'pvp', 'museum'];
  const WEIGHT = [3, 4, 2, 2, 1, 1];
  const TEAMS = [
    { name: 'Red', color: '#e03c3c' }, { name: 'Blue', color: '#3c7be0' }, { name: 'Green', color: '#38b24a' },
    { name: 'Yellow', color: '#e6c229' }, { name: 'Purple', color: '#9b4de0' }, { name: 'Orange', color: '#f08a24' },
    { name: 'Cyan', color: '#2cc7d4' }, { name: 'Pink', color: '#f06fb2' }, { name: 'Brown', color: '#9a6a3c' }, { name: 'White', color: '#e8e8e8' },
  ];
  // Invented. Never use a real student's name here: this file is public.
  const ROSTER = [
    ['Sprocket', 1, 1], ['Gizmo', 1, 2], ['Widget', 1, 3], ['Servo', 2, 1], ['Bolt', 2, 2],
  ];

  function createSim(opts) {
    opts = opts || {};
    const rnd = opts.random || Math.random;
    let now = opts.t0 || Math.floor(Date.now() / 1000);
    const student = (name, cls, computer) => ({
      name, class: cls, computer,
      online: false, wait: 0,
      allowed: true, paused: false, team: 0, role: 0, note: '',
      area: 'hub', built: { creative: 0, ocean: 0 }, limits: {},
      ping: 35 + Math.floor(rnd() * 40), spike: 0, afk: false, idle: 0,
    });
    const students = ROSTER.map(([name, cls, computer], i) => ({
      ...student(name, cls, computer),
      online: i !== 4, wait: i === 4 ? 8 : 0, // Bolt arrives a little after the page opens
      area: i === 1 ? 'creative' : 'hub',
      built: { creative: [42, 118, 7, 63, 0][i], ocean: [0, 24, 0, 11, 0][i] },
    }));
    let games = []; // capture the flag, one per class
    let results = [];
    let nextId = 1;
    let mute = false;
    let share = false;
    let question = '';
    // Invented answers, for the demo.
    const ANSWERS = ['The kelp only grows where the floor is sand.', 'I counted three kinds of coral near my plot.',
      'My tower fell short. I needed more blocks on the bottom row.', 'The water makes it hard to see past a few blocks.'];
    const roles = ['Architect', 'Quartermaster', 'Timekeeper', 'Presenter'].map((name) => ({ name, place: true, dig: true, fly: true }));
    const teamNames = {};
    const teamName = (t) => teamNames[t] || TEAMS[t - 1].name;
    const closed = new Set();
    // May this student be in this place?
    const may = (s, area) => area === 'hub' || (!closed.has(area) && s.limits[area] !== 'ban');
    const sendHome = () => { for (const s of students) if (!may(s, s.area)) s.area = 'hub'; };
    let game = null; // set by connect(): a page with a real world beside the pane hears every command

    const find = (name) => students.find((s) => s.name === name);
    const inClass = (s, c) => c === 'all' || (Array.isArray(c) ? c.includes(s.class) : s.class === c);
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    const result = (ok, text) => { results.push({ id: nextId++, ok, text }); if (results.length > 20) results.shift(); };

    function weightedArea(s) {
      const list = AREAS.filter((a) => a !== s.area && may(s, a));
      if (!list.length) return s.area;
      const w = list.map((a) => WEIGHT[AREAS.indexOf(a)]);
      let r = rnd() * w.reduce((x, y) => x + y, 0);
      for (let i = 0; i < list.length; i++) { r -= w[i]; if (r < 0) return list[i]; }
      return list[0];
    }

    function tick(dt) {
      dt = dt || 2;
      now += dt;
      for (const s of students) {
        if (!s.online) {
          if (s.allowed && s.wait > 0 && --s.wait === 0) { s.online = true; s.area = 'hub'; s.idle = 0; s.afk = false; }
          continue;
        }
        s.ping = Math.max(25, Math.min(140, s.ping + (rnd() - 0.5) * 20));
        if (s.spike > 0) s.spike--; else if (rnd() < 0.01) s.spike = 5;
        if (s.afk) { s.idle += dt; if (rnd() < 0.02) { s.afk = false; s.idle = 0; } }
        else if (rnd() < 0.01) s.afk = true;
        // Now and then someone answers the question.
        if (question && !s.note && !s.paused && !s.afk && rnd() < 0.08) s.note = pick(ANSWERS);
        // Building, in the places where blocks are counted, unless the role can't place.
        if (!s.paused && !s.afk && s.built[s.area] !== undefined && (!s.role || roles[s.role - 1].place) && rnd() < 0.3) s.built[s.area] += 1 + Math.floor(rnd() * 3);
        const inGame = games.some((g) => g.class === s.class && g.teams.includes(s.team));
        if (!s.paused && !s.afk && !inGame && rnd() < 0.05) s.area = weightedArea(s);
        if (rnd() < 0.002) { s.online = false; s.wait = 10 + Math.floor(rnd() * 20); }
      }
      for (const g of games) tickGame(g);
      games = games.filter((g) => !g.done);
    }

    // A pretend flag game: someone takes a flag now and then and sometimes gets it home.
    function tickGame(g) {
      if (g.starting) { if (--g.starting <= 0) g.starting = 0; return; }
      for (const t of g.teams) {
        const holder = g.carriers[String(t)];
        const mine = students.filter((s) => s.online && s.class === g.class && s.team !== t && g.teams.includes(s.team) && !s.paused);
        if (!holder) {
          if (mine.length && rnd() < 0.12) g.carriers[String(t)] = pick(mine).name;
        } else {
          const c = find(holder);
          if (!c || !c.online || c.paused) g.carriers[String(t)] = false;
          else if (rnd() < 0.15) { g.score[String(c.team)]++; g.carriers[String(t)] = false; }
          else if (rnd() < 0.08) g.carriers[String(t)] = false; // tagged
        }
      }
      if (Object.values(g.score).some((n) => n >= g.goal)) {
        g.done = true;
        const best = g.teams.reduce((a, b) => (g.score[String(b)] > g.score[String(a)] ? b : a));
        result(true, 'Capture the flag, class ' + g.class + ': ' + teamName(best) + ' wins');
        for (const s of students) if (s.class === g.class && s.online && g.teams.includes(s.team)) s.area = 'hub';
      }
    }

    const details = (s) => ({ role: s.role, ...(s.note ? { note: s.note } : {}), built_creative: s.built.creative, built_ocean: s.built.ocean, limits: { ...s.limits } });

    function state() {
      const players = students.filter((s) => s.online).map((s) => ({
        name: s.name, staff: false, class: s.class, computer: s.computer, area: s.area,
        ping_ms: s.spike > 0 ? 450 + Math.floor((s.name.length * 37) % 250) : Math.round(s.ping),
        idle_s: s.idle, paused: s.paused, allowed: s.allowed, team: s.team, ...details(s),
      }));
      const not_online = students.filter((s) => !s.online).map((s) => ({
        name: s.name, class: s.class, computer: s.computer, allowed: s.allowed, team: s.team, ...details(s),
      }));
      const ctf = games.map((g) => ({
        class: g.class, goal: g.goal, teams: g.teams, score: g.score, carriers: g.carriers, starting: g.starting > 0,
      }));
      return {
        t: now, age_s: 0, stale: false, max_class: 2, roster_on: students.length > 0, team_share: share, note_question: question, role_defs: roles.map((r) => ({ ...r })),
        team_defs: TEAMS.map((d, i) => ({ name: teamName(i + 1), color: d.color, colour: d.name })), ctf, players, not_online, results, mute,
        server: { players: players.length, lag_max: 0.02, uptime: 3600, frozen: false, locked: false },
        places: AREAS.filter((a) => a !== 'hub').map((key) => ({ key, open: !closed.has(key) })),
      };
    }

    function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

    // The class list. A name as the real dashboard makes it: "Eric Brown" is EricB.
    function gameName(words) {
      const plain = words.map((w) => w.normalize('NFD').replace(/[^A-Za-z0-9_-]/g, ''));
      const first = plain[0] || '', last = plain[plain.length - 1] || '';
      const name = plain.length === 1 ? first : first && last ? first[0].toUpperCase() + first.slice(1).toLowerCase() + last[0].toUpperCase() : '';
      return name.length <= 20 ? name : '';
    }
    function addStudents(cls, list) {
      let added = 0;
      const skipped = [];
      for (const { name, computer } of list) {
        if (find(name)) { skipped.push(name + ' (already on the list)'); continue; }
        let n = computer;
        for (let i = 1; !n; i++) if (!students.some((s) => s.computer === i)) n = i;
        students.push(student(name, cls, n));
        added++;
      }
      result(added > 0, (added ? added + ' added. In the demo they never sign in.' : '') + (skipped.length ? ' Skipped: ' + skipped.join(', ') + '.' : ''));
    }
    function classList(b) {
      const done = () => ({ status: 200, data: { id: nextId - 1 } });
      const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
      const remove = (who) => { for (const s of who) students.splice(students.indexOf(s), 1); };
      if (b.cmd === 'roster_add') {
        const name = words(b.name).length ? gameName(words(b.name)) : '';
        if (!name) return { status: 400, data: { error: 'Type a first and last name' } };
        addStudents(b.class, [{ name, computer: Number(b.computer) || undefined }]);
      } else if (b.cmd === 'roster_import') {
        const list = String(b.text || '').split('\n').map((line) => {
          const w = words(line);
          const computer = /^\d+$/.test(w[w.length - 1]) ? Number(w.pop()) : undefined;
          return { name: w.length >= 2 || /^.+[A-Z]/.test(w[0] || '') ? gameName(w) : '', computer };
        }).filter((s) => s.name);
        if (!list.length) return { status: 400, data: { error: 'No names in that list' } };
        addStudents(b.class, list);
      } else if (b.cmd === 'roster_remove') {
        const s = find(b.name);
        if (!s) return { status: 400, data: { error: 'no such student' } };
        remove([s]);
        result(true, b.name + ' deleted from the list');
      } else {
        const who = students.filter((s) => s.class === b.class);
        remove(who);
        result(who.length > 0, who.length + ' deleted from the list');
      }
      return done();
    }

    function command(b) {
      if (game) game(b);
      const one = (fn) => { const s = find(b.name); if (!s) return { status: 400, data: { error: 'no such student' } }; fn(s); return { status: 200, data: { ok: true } }; };
      const many = (fn) => { for (const s of students) if (inClass(s, b.class)) fn(s); return { status: 200, data: { ok: true } }; };
      switch (b.cmd) {
        case 'roster_add':
        case 'roster_import':
        case 'roster_remove':
        case 'roster_remove_class': return classList(b);
        case 'pause': return one((s) => { s.paused = true; });
        case 'resume': return one((s) => { s.paused = false; });
        case 'allow': return one((s) => { s.allowed = true; if (!s.online) s.wait = 5; });
        case 'block': return one((s) => { s.allowed = false; s.online = false; s.paused = false; });
        case 'hub': return one((s) => { s.area = 'hub'; });
        case 'reset_password': return one(() => {});
        case 'set_password': return one(() => {});
        case 'pause_class': return many((s) => { if (s.online) s.paused = true; });
        case 'resume_class': return many((s) => { s.paused = false; });
        case 'allow_class': return many((s) => { s.allowed = true; if (!s.online && !s.wait) s.wait = 5; });
        case 'block_class': return many((s) => { s.allowed = false; s.online = false; s.paused = false; });
        case 'block_offline_class': return many((s) => { if (!s.online) s.allowed = false; });
        case 'say': return { status: 200, data: { ok: true } };
        case 'area_open':
          if (b.open) closed.delete(b.place); else closed.add(b.place);
          if (b.place === 'pvp' && !b.open) games = [];
          sendHome();
          return { status: 200, data: { ok: true } };
        case 'limit': return one((s) => { if (b.level === 'play') delete s.limits[b.place]; else s.limits[b.place] = b.level; sendHome(); });
        case 'visit': return game ? one(() => {}) : { status: 400, data: { error: 'The demo has no game to walk around in.' } };
        case 'team_set': return one((s) => { s.team = b.team; });
        case 'team_clear': return many((s) => { s.team = 0; });
        case 'note_question':
          if (b.text !== question) for (const s of students) s.note = '';
          question = b.text;
          return { status: 200, data: { ok: true } };
        case 'note_open': return { status: 200, data: { ok: true } };
        case 'role_set': return one((s) => { s.role = b.role; });
        case 'role_def':
          roles[b.role - 1] = { name: b.name || roles[b.role - 1].name, place: b.place, dig: b.dig, fly: b.fly };
          return { status: 200, data: { ok: true } };
        case 'role_all': {
          const who = students.filter((s) => inClass(s, b.class));
          if (b.how === 'clear') who.forEach((s) => { s.role = 0; });
          else if (b.how === 'rotate') who.forEach((s) => { if (s.role) s.role = (s.role % roles.length) + 1; });
          else {
            const next = {};
            let given = 0;
            for (const s of shuffle(who.slice())) {
              const key = s.class + ':' + s.team;
              s.role = s.team ? ((next[key] = (next[key] || 0) + 1) - 1) % roles.length + 1 : 0;
              if (s.role) given++;
            }
            if (!given) result(false, 'Put students on teams first');
          }
          return { status: 200, data: { ok: true } };
        }
        case 'team_name':
          if (b.name && b.name !== TEAMS[b.team - 1].name) teamNames[b.team] = b.name; else delete teamNames[b.team];
          return { status: 200, data: { ok: true } };
        case 'team_share': share = b.on; return { status: 200, data: { ok: true } };
        case 'team_split': {
          const who = shuffle(students.filter((s) => s.online && inClass(s, b.class)));
          who.forEach((s, i) => { s.team = (i % b.count) + 1; });
          return { status: 200, data: { ok: true } };
        }
        case 'ctf_start': {
          const mates = students.filter((s) => s.online && s.class === b.class && s.team > 0);
          const teams = [...new Set(mates.map((s) => s.team))].sort((x, y) => x - y);
          if (teams.length < 2) { result(false, 'Capture the flag needs students on two or more teams. Use Make teams first.'); return { status: 200, data: { ok: true } }; }
          games = games.filter((g) => g.class !== b.class);
          const score = {}, carriers = {};
          for (const t of teams) { score[String(t)] = 0; carriers[String(t)] = false; }
          games.push({ class: b.class, goal: b.goal, teams, score, carriers, starting: 3 });
          for (const s of mates) { s.area = 'pvp'; s.paused = false; }
          return { status: 200, data: { ok: true } };
        }
        case 'ctf_stop':
          games = games.filter((g) => g.class !== b.class);
          for (const s of students) if (s.class === b.class && s.online && s.area === 'pvp') s.area = 'hub';
          return { status: 200, data: { ok: true } };
        default: return { status: 400, data: { error: 'not a command' } };
      }
    }

    // What the page asks for. Same paths as server.mjs.
    function handle(path, body) {
      if (path === '/api/state') return { status: 200, data: state() };
      if (path === '/api/command') return command(body || {});
      if (path === '/api/settings') {
        if (typeof (body || {}).mute !== 'boolean') return { status: 400, data: { error: 'bad setting' } };
        mute = body.mute; return { status: 200, data: { mute } };
      }
      if (path === '/api/notes.csv') {
        const rows = students.filter((s) => s.note).map((s) => [s.name, question, s.note].map((v) => '"' + v.replace(/"/g, '""') + '"').join(','));
        return { status: 200, data: {}, text: ['"Name","Question","Answer"', ...rows].join('\r\n') + '\r\n' };
      }
      if (path === '/api/logout') return { status: 200, data: {} };
      if (path === '/api/login') return { status: 200, data: {} };
      return { status: 404, data: { error: 'not found' } };
    }

    return { tick, state, handle, students, connect(fn) { game = fn; } };
  }

  const api = { createSim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.LuantiDemo = api;
    // In the page: answer /api/ calls from the pretend server, and let it move every two seconds.
    const sim = api.sim = createSim();
    setInterval(() => sim.tick(2), 2000);
    const realFetch = root.fetch.bind(root);
    root.fetch = (url, opt) => {
      // the page asks for "api/...", beside itself
      const path = String(url).replace(/^(?=api\/)/, '/');
      if (!path.startsWith('/api/')) return realFetch(url, opt);
      let body;
      try { body = opt && opt.body ? JSON.parse(opt.body) : undefined; } catch { body = undefined; }
      const r = sim.handle(path, body);
      return Promise.resolve(new Response(r.text ?? JSON.stringify(r.data), { status: r.status, headers: { 'Content-Type': r.text ? 'text/csv' : 'application/json' } }));
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
