// Runs the demo in headless Chrome and reports whether it starts.
//   node test/check.mjs [url] [--no-worker] [--gates] [--again]
//     --no-worker blocks sw.js, as the control
//     --again     a second visit in the same browser: are the big files already there
//     --gates     sends a student through each gate, then the teacher, instead of trying the buttons
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const url = process.argv.slice(2).find((a) => a.startsWith('http')) || 'http://127.0.0.1:4031/luanti-demo/';
const control = process.argv.includes('--no-worker');
const gates = process.argv.includes('--gates');
const again = process.argv.includes('--again');
const shot = path.join(os.tmpdir(), 'luanti-demo' + (control ? '-control' : gates ? '-gates' : again ? '-again' : '') + '.png');
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'luanti-demo-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0',
  '--user-data-dir=' + prof, '--window-size=1280,800', '--no-first-run', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((done) => { let t = ''; chrome.stderr.on('data', (d) => { t += d; const m = /ws:\/\/\S+/.exec(t); if (m) done(m[0]); }); });
const port = new URL(wsUrl).port;
const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0; const wait = new Map(); const hosts = new Set(); const log = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { wait.get(d.id)?.(d.result ?? d.error); wait.delete(d.id); }
  if (d.method === 'Network.requestWillBeSent') { try { const u = new URL(d.params.request.url); if (u.host) hosts.add(u.host); } catch {} }
  if (d.method === 'Network.webSocketCreated') hosts.add('ws ' + d.params.url);
  if (d.method === 'Runtime.consoleAPICalled') log.push(d.params.args.map((a) => a.value ?? '').join(' '));
  if (d.method === 'Runtime.exceptionThrown') log.push('EXCEPTION ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
};
const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');
if (control) await send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => ({ register: () => Promise.reject(new Error('blocked')) }) })" });
const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
await send('Page.navigate', { url });
let ready = false;
for (let i = 0; i < 40 && !ready; i++) { await sleep(250); ready = await ev("!!document.getElementById('play') && !document.getElementById('play').disabled"); }
console.log(T(), 'isolated:', await ev('crossOriginIsolated'), '| play button on:', ready, '| note:', await ev("document.getElementById('note').textContent"));
let started = false;
if (ready) {
  await ev("document.getElementById('play').click()");
  // With the text pipe open, the engine's log goes to the launcher's hidden terminal. Copy it to the console.
  for (let i = 0; i < 40 && !(await ev("typeof emloop_terminal_output === 'function'")); i++) await sleep(50);
  await ev(`{ const was = emloop_terminal_output, dec = new TextDecoder(); let part = '';
    window.emloop_terminal_output = (ptr, len) => { part += dec.decode(HEAPU8.slice(ptr, ptr + len)); const lines = part.split('\\n'); part = lines.pop(); lines.forEach((l) => console.log(l)); was(ptr, len); }; }`);
  for (let i = 0; i < 240 && !started; i++) { await sleep(500); started = await ev("typeof startState !== 'undefined' && startState === 'done' && !document.getElementById('start')"); }
  console.log(T(), 'first frame drawn:', started, '| note:', await ev("document.getElementById('note')?.textContent"));
  if (started && !again) await sleep(14000); // the first frame is the loading screen; give the world time
  console.log(T(), 'still running:', await ev('!mtExited'), '| pane students:', await ev("document.querySelector('iframe').contentDocument.querySelectorAll('#list li').length"));
  console.log((await ev("typeof consoleText !== 'undefined' ? consoleText.slice(-14).join('\\n') : ''")) || log.slice(-14).join('\n'));
}
if (again && started) {
  const kept = await (async () => { await ev("(async () => { const out = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(new URL(r.url).pathname.split('/').slice(-2).join('/')); window.keptList = out.join(', '); })()"); await sleep(1000); return ev('window.keptList'); })();
  console.log('kept in the browser:', kept);
  console.log('SECOND VISIT'); const t1 = Date.now();
  await send('Page.navigate', { url });
  let up = false, on = false;
  for (let i = 0; i < 40 && !on; i++) { await sleep(250); on = await ev("!!document.getElementById('play') && !document.getElementById('play').disabled && typeof startState === 'undefined'"); }
  await ev("document.getElementById('play').click()");
  for (let i = 0; i < 60 && !up; i++) { await sleep(500); up = await ev("typeof startState !== 'undefined' && startState === 'done' && !document.getElementById('start')"); }
  console.log((up ? 'ok   ' : 'FAIL ') + 'second visit starts, in', ((Date.now() - t1) / 1000).toFixed(1) + 's'); if (!up) process.exitCode = 1;
} else if (started && !control && await ev('!mtExited')) {
  // The students: in the world, and doing what the pane's buttons say.
  const cmd = (b) => ev(`document.querySelector('iframe').contentWindow.LuantiDemo.sim.handle('/api/command', ${JSON.stringify(b)}).status`);
  const report = async () => {
    const from = log.length;
    await ev("sendTerminalInput('{\"cmd\":\"report\"}\\n')"); await sleep(1500);
    const out = {};
    for (const l of log.slice(from)) {
      let m = /report (\w+) area=(\w+) want=(\w+) on=(\w+) paused=(\w+) team=(\d) drawn=(\w+) pos=(\S+)/.exec(l);
      if (m) out[m[1]] = { area: m[2], on: m[4] === 'true', paused: m[5] === 'true', team: +m[6], drawn: m[7] === 'true', pos: m[8] };
      m = /report teacher pos=(\S+)/.exec(l); if (m) out.teacher = m[1];
      m = /nametag (\w+) (.+)$/.exec(l); if (m && out[m[1]]) out[m[1]].tag = m[2];
      m = /classroom closed=(\S*) team1=(.*?) question=(.*)$/.exec(l); if (m) out.classroom = { closed: m[1], team1: m[2], question: m[3] };
    }
    return out;
  };
  const picture = async (name) => { const p = await send('Page.captureScreenshot', { format: 'png' }); if (p?.data) fs.writeFileSync(shot.replace('.png', '-' + name + '.png'), Buffer.from(p.data, 'base64')); };
  const ok = (what, pass, extra = '') => { console.log((pass ? 'ok   ' : 'FAIL ') + what, extra); if (!pass) process.exitCode = 1; };
  for (const n of ['Sprocket', 'Gizmo', 'Widget', 'Servo', 'Bolt']) await cmd({ cmd: 'hub', name: n });
  await sleep(2500);
  if (gates) {
    const to = { Sprocket: 'survival', Widget: 'creative', Gizmo: 'ocean', Servo: 'pvp', Bolt: 'museum' };
    // Everyone on the hub first: one who is offline would appear at the far side without walking.
    await ev("document.querySelector('iframe').contentWindow.LuantiDemo.sim.students.forEach((s) => { s.online = true; s.area = 'hub'; s.afk = false; })");
    for (let i = 0; i < 10; i++) { const r = await report(); if (Object.values(r).filter((s) => s.drawn && s.area === 'hub').length === 5) break; }
    // Hold each one's place in the simulation, so chance does not move them during the test.
    await ev(`(() => { const to = ${JSON.stringify(to)}; const sim = document.querySelector('iframe').contentWindow.LuantiDemo.sim;
      setInterval(() => sim.students.forEach((s) => { s.area = to[s.name]; s.online = true; s.afk = false; s.idle = 0; }), 100); })()`);
    const from = log.length;
    const through = () => Object.entries(to).filter(([n, a]) => log.slice(from).some((l) => l.includes(`${n} went through the ${a} gate`)));
    for (let i = 0; i < 40 && through().length < 5; i++) await sleep(500);
    ok('a student walks through each gate', through().length === 5, through().map((x) => x.join(' > ')).join(', '));
    for (const [name, area] of Object.entries(to)) {
      await ev(`sendTerminalInput('{"cmd":"gate","area":"${area}"}\\n')`);
      await sleep(2200); // the mod ignores a second gate for two seconds
      if (area === 'ocean') await cmd({ cmd: 'visit', name, place: 'ocean' }); // the gate leads to the middle; this goes to the plot
      let r;
      for (let i = 0; i < 8; i++) { if (i) await sleep(700); r = await report(); if (r[name]?.drawn && Math.abs(parseFloat(r.teacher.slice(1)) - parseFloat(r[name].pos.slice(1))) < 400) break; }
      ok('teacher through the ' + area + ' gate, ' + name + ' is there', !!r[name]?.drawn, 'teacher ' + r.teacher + ', ' + name + ' ' + r[name]?.pos);
      await picture(area);
    }
  } else {
  const a = await report(); await sleep(3000); const b = await report();
  ok('five students known', Object.keys(b).filter((k) => k !== 'teacher' && k !== 'classroom').length === 5);
  ok('students drawn on the hub', Object.values(b).filter((s) => s.drawn && s.area === 'hub').length >= 3, JSON.stringify(b));
  ok('they walk', Object.keys(a).some((k) => a[k].drawn && b[k].drawn && a[k].pos !== b[k].pos));
  await picture('hub');
  await cmd({ cmd: 'pause_class', class: 'all' }); await cmd({ cmd: 'team_split', class: 'all', count: 2 }); await sleep(2000);
  const c = await report(); await sleep(2500); const d = await report();
  ok('paused ones stand still', Object.keys(d).filter((k) => d[k].paused && d[k].drawn).every((k) => c[k].pos === d[k].pos) && Object.values(d).some((s) => s.paused && s.drawn));
  ok('teams reach the game', Object.values(d).filter((s) => s.team > 0).length >= 4);
  await picture('teams'); console.log('     at', Object.entries(d).filter(([k]) => k !== 'classroom').map(([k, v]) => k + ' ' + (v.pos || v)).join('  '));
  await cmd({ cmd: 'block', name: 'Sprocket' }); await sleep(1800);
  ok('unticking removes a student', (await report()).Sprocket?.drawn === false);
  await cmd({ cmd: 'visit', name: 'Widget', place: 'plot' }); await sleep(1500);
  ok('plot button takes the teacher there', /^\(300\.0,25[01]\.\d,4/.test((await report()).teacher || ''), (await report()).teacher);
  await cmd({ cmd: 'resume_class', class: 'all' }); await sleep(2500);
  // The hints under the students name these keys. Press them for real.
  ok('hints are under the students', await ev("!!document.querySelector('iframe').contentDocument.querySelector('#list + #hints')"));
  const key = async (k, code, vk, text, hold = 60) => {
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, text });
    await sleep(hold);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
    await sleep(80);
  };
  const xz = async () => ((await report()).teacher || '(0,0,0)').slice(1, -1).split(',').map(Number);
  const w0 = await xz(); await key('w', 'KeyW', 87, 'w', 1200); const w1 = await xz();
  ok('W walks', Math.hypot(w1[0] - w0[0], w1[2] - w0[2]) > 1, w0 + ' -> ' + w1);
  await key('/', 'Slash', 191, '/'); await sleep(600);
  for (const c of 'hub') await key(c, 'Key' + c.toUpperCase(), c.toUpperCase().charCodeAt(0), c);
  await key('Enter', 'Enter', 13, '\r'); await sleep(1500);
  const h = await xz(); ok('/hub returns to the hub', Math.abs(h[0]) < 3 && Math.abs(h[2] + 2) < 3, String(h));
  await picture('plot');
  // The pane's newer controls, as the game sees them. The teacher goes to a creative plot first.
  const where = async () => (await xz())[0];
  await cmd({ cmd: 'hub', name: 'Widget' }); await cmd({ cmd: 'visit', name: 'Widget', place: 'plot' }); await sleep(1500);
  ok('teacher is at a creative plot', Math.abs(await where() - 300) < 5);
  await cmd({ cmd: 'area_open', place: 'creative', open: false }); await sleep(2500);
  ok('closing creative bounces the teacher to the hub', Math.abs(await where()) < 3 && (await report()).classroom?.closed === 'creative');
  await cmd({ cmd: 'visit', name: 'Widget', place: 'plot' }); await sleep(1500);
  ok('the plot button does not go into a closed world', Math.abs(await where()) < 3);
  await picture('closed');
  await cmd({ cmd: 'area_open', place: 'creative', open: true });
  await cmd({ cmd: 'team_name', team: 1, name: 'Reef Crew' });
  await cmd({ cmd: 'role_set', name: 'Gizmo', role: 1 });
  await cmd({ cmd: 'hub', name: 'Gizmo' }); await sleep(3000);
  const e = await report();
  ok('the world opens again', e.classroom?.closed === '');
  ok('the team name reaches the game', e.classroom?.team1 === 'Reef Crew', e.classroom?.team1);
  ok('the role is on the name tag', /Gizmo \(Architect\)/.test(e.Gizmo?.tag || ''), e.Gizmo?.tag);
  await cmd({ cmd: 'note_question', text: 'What do you see on the sea floor?' }); await cmd({ cmd: 'note_open', class: 'all' }); await sleep(2500);
  ok('the question reaches the game', (await report()).classroom?.question === 'What do you see on the sea floor?');
  await picture('notebook');
  await key('Escape', 'Escape', 27); await sleep(800);
  // Does the game still hear the pane while its menu is open?
  await key('Escape', 'Escape', 27); await sleep(1500);
  await picture('menu');
  await cmd({ cmd: 'team_name', team: 1, name: 'Heard' }); await sleep(2000);
  const f = await report();
  console.log('     with the game menu open, the pane is heard at once:', f.classroom?.team1 === 'Heard');
  }
}
console.log('contacted:', [...hosts].join(', '));
if (await ev("typeof mtExited !== 'undefined' && !!mtExited")) console.log('THE GAME QUIT:\n' + log.slice(-25).join('\n'));
console.log(log.filter((l) => /EXCEPTION|ERROR/.test(l)).slice(0, 8).join('\n'));
const png = await Promise.race([send('Page.captureScreenshot', { format: 'png' }), sleep(8000)]);
if (png?.data) { fs.writeFileSync(shot, Buffer.from(png.data, 'base64')); console.log('picture:', shot); }
ws.close(); chrome.kill();
await new Promise((r) => { chrome.on('exit', r); setTimeout(r, 3000); });
fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.exit(control ? (started ? 1 : 0) : (started ? process.exitCode || 0 : 1));
