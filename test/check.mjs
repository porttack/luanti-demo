// Runs the demo in headless Chrome and reports whether it starts.
//   node test/check.mjs [url] [--no-worker]   --no-worker blocks sw.js, as the control
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const url = process.argv.slice(2).find((a) => a.startsWith('http')) || 'http://127.0.0.1:4031/luanti-demo/';
const control = process.argv.includes('--no-worker');
const shot = path.join(os.tmpdir(), 'luanti-demo' + (control ? '-control' : '') + '.png');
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
  for (let i = 0; i < 90 && !started; i++) { await sleep(500); started = await ev("typeof startState !== 'undefined' && startState === 'done' && !document.getElementById('start')"); }
  console.log(T(), 'first frame drawn:', started, '| note:', await ev("document.getElementById('note')?.textContent"));
  if (started) await sleep(25000); // the first frame is the loading screen; give the world time
  console.log(T(), 'still running:', await ev('!mtExited'), '| pane students:', await ev("document.querySelector('iframe').contentDocument.querySelectorAll('#list li').length"));
  console.log((await ev("typeof consoleText !== 'undefined' ? consoleText.slice(-14).join('\\n') : ''")) || log.slice(-14).join('\n'));
}
console.log('contacted:', [...hosts].join(', '));
console.log(log.filter((l) => /EXCEPTION|ERROR/.test(l)).slice(0, 8).join('\n'));
const png = await Promise.race([send('Page.captureScreenshot', { format: 'png' }), sleep(8000)]);
if (png?.data) { fs.writeFileSync(shot, Buffer.from(png.data, 'base64')); console.log('picture:', shot); }
ws.close(); chrome.kill();
await new Promise((r) => { chrome.on('exit', r); setTimeout(r, 3000); });
fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.exit(control ? (started ? 1 : 0) : (started ? 0 : 1));
