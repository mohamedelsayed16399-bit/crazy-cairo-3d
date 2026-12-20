/* مسبار الفريم — كروم هيدلس + عدّادات المحرك (مش fps).
   بيلف CE.Renderer.prototype.draw / drawInstanced ويسجّل لكل نداء:
   مكان النداء في الكود (ملف:سطر) + عدد المثلثات، وبيرجّع وسيط آخر ٣٠ فريم.
   التشغيل: node qa/frame-probe.mjs <url> [ms-انتظار] */
import { spawn } from 'child_process';

const URL_ = process.argv[2] || 'http://localhost:8123/index.html?seed=20261219';
const WAIT = +(process.argv[3] || 6000);
const PRE = +(process.argv[4] || 1500);
const PORT = 9333;
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/cdp-profile-' + process.pid,
  '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
  '--window-size=390,800', '--hide-scrollbars', '--mute-audio', 'about:blank'
], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', d => { chromeErr += d.toString(); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJson(path) {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch('http://127.0.0.1:' + PORT + path); if (r.ok) return await r.json(); } catch (e) { }
    await sleep(100);
  }
  throw new Error('chrome not up\n' + chromeErr.slice(-800));
}

const HOOK = [
  '(function(){',
  '  var P = window.__probe = { frames: [], cur: null };',
  '  window.__errs = [];',
  '  P.reset = function(){ P.cur = { d: 0, t: 0, g: {} }; };',
  '  P.reset();',
  '  function srcOf(mesh) {',
  '    if (mesh.__src) return mesh.__src;',
  '    var st = (new Error().stack || "").split(String.fromCharCode(10));',
  '    var line = (st[3] || "").trim().split("/").pop().replace(")", "");',
  '    mesh.__src = line.slice(0, 48);',
  '    return mesh.__src;',
  '  }',
  '  function wrap(CE) {',
  '    if (!CE || !CE.Renderer || CE.Renderer.prototype.__wrapped) return;',
  '    var proto = CE.Renderer.prototype;',
  '    var d0 = proto.draw, d1 = proto.drawInstanced;',
  '    proto.draw = function (mesh, model, o) {',
  '      var c = P.cur, k = srcOf(mesh), n = (mesh && mesh.count ? mesh.count : 0) / 3;',
  '      c.d++; c.t += n;',
  '      var g = c.g[k] || (c.g[k] = { d: 0, t: 0 });',
  '      g.d++; g.t += n;',
  '      return d0.apply(this, arguments);',
  '    };',
  '    proto.drawInstanced = function (mesh, mats, n, o) {',
  '      var c = P.cur, k = srcOf(mesh), tri = (mesh && mesh.count ? mesh.count : 0) / 3 * (n || 0);',
  '      c.d++; c.t += tri;',
  '      var g = c.g[k] || (c.g[k] = { d: 0, t: 0 });',
  '      g.d++; g.t += tri;',
  '      return d1.apply(this, arguments);',
  '    };',
  '    proto.__wrapped = 1;',
  '  }',
  '  var raf = window.requestAnimationFrame.bind(window);',
  '  window.requestAnimationFrame = function (cb) {',
  '    return raf(function (t) {',
  '      try { wrap(window.CE); } catch (e) {}',
  '      if (P.cur && P.cur.d) { P.frames.push(P.cur); P.reset(); }',
  '      var t0 = performance.now();',
  '      cb(t);',
  '      P.lastMs = performance.now() - t0;',
  '    });',
  '  };',
  '})();'
].join('\n');

const EVAL = [
  '(function(){',
  '  var P = window.__probe, fr = P.frames.slice(-30);',
  '  var med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : 0; };',
  '  var draws = fr.map(function (f) { return f.d; }), tris = fr.map(function (f) { return f.t; });',
  '  var agg = {};',
  '  fr.forEach(function (f) { for (var k in f.g) { var a = agg[k] || (agg[k] = { d: [], t: [] }); a.d.push(f.g[k].d); a.t.push(f.g[k].t); } });',
  '  var by = {};',
  '  for (var k in agg) by[k] = { draws: med(agg[k].d), tris: med(agg[k].t) };',
  '  return JSON.stringify({ build: window.BUILD, frames: P.frames.length, framesUsed: fr.length,',
  '    draws: med(draws), drawsMax: Math.max.apply(null, draws.concat([0])),',
  '    tris: med(tris), trisMax: Math.max.apply(null, tris.concat([0])),',
  '    lastMs: +(P.lastMs || 0).toFixed(2), by: by,',
  '    worldAt: window.__worldAt, kitErr: window.__kitErr || null, errs: (window.__errs || []).slice(0, 5),',
  '    mode: window.__CC && window.__CC.S ? window.__CC.S.mode : null,',
  '    kit: (function(){ try { var k = window.__CC.kit(); return k ? { cells: k.cells.length, withMesh2: k.cells.filter(function(c){return !!c.mesh2;}).length, withMeshS: k.cells.filter(function(c){return !!c.meshS;}).length } : null; } catch(e){ return "ERR " + e.message; } })(),',
  '    kitReady: !!window.__CC && !!window.__CC.kit && !!window.__CC.kit(),',
  '    flags: { KIT: window.__KIT, CEKitCity: !!window.CEKitCity, CEKITS: !!(window.CE && window.CE.KITS), kitPending: window.__kitPending, scripts: [].map.call(document.querySelectorAll("script"), function(s){ return s.src.split("/").pop(); }) },',
  '    series: fr.map(function (f) { return [f.d, f.t]; }),',
  '    counts: Object.keys(agg).length,',
  '    prof: window.__prof ? { draws: window.__prof.draws, tris: window.__prof.tris, frames: window.__prof.frames } : null });',
  '})()'
].join('\n');

(async () => {
  const v = await getJson('/json/version');
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const m = ++id; pending.set(m, { res, rej });
    ws.send(JSON.stringify({ id: m, method, params, sessionId }));
  });
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.rej(new Error(msg.error.message)); else p.res(msg.result);
    }
  });
  const targets = await send('Target.getTargets');
  const page = targets.targetInfos.find(t => t.type === 'page');
  const att = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  const sid = att.sessionId;
  await send('Page.enable', {}, sid);
  await send('Runtime.enable', {}, sid);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK }, sid);
  await send('Page.navigate', { url: URL_ }, sid);
  await sleep(PRE);
  await send('Runtime.evaluate', { expression: '(function(){var b=document.getElementById("btn-start"); if(b) b.click(); return !!b;})()' }, sid);
  await sleep(WAIT);
  const r = await send('Runtime.evaluate', { expression: EVAL }, sid);
  if (!r.result || r.result.value === undefined) {
    console.error('EVAL_FAIL', JSON.stringify(r.exceptionDetails || r).slice(0, 900));
    chrome.kill('SIGKILL'); process.exit(1);
  }
  const out = JSON.parse(r.result.value);
  out.url = URL_;
  console.log(JSON.stringify(out, null, 1));
  ws.close(); chrome.kill('SIGKILL'); process.exit(0);
})().catch(e => { console.error('PROBE_FAIL', e.message); chrome.kill('SIGKILL'); process.exit(1); });
