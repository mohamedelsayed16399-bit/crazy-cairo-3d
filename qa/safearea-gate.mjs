#!/usr/bin/env node
/* بوابة المسافة الآمنة — كريزي كايرو.
   أندرويد بيحجز شريط تحت الشاشة وعلى الجناب لإيماءات النظام، وأي زرار جوّه الشريط
   بيتبلع قبل ما اللمسة توصل للعبة. النص التاني من نفس العيب: هدف أصغر من ٤٤×٤٤
   — موجود ومش بيتلمس.

   القياس من الريجستري نفسه: window.CC.buttons() بيرجّع كل زرار كـ{id,x,y,w,h}
   بإحداثيات CSS. مش حساب على ورق ومش سكرين شوت.

     node qa/safearea-gate.mjs            exit 0 = كل زرار بره الشريط وكبير كفاية
     node qa/safearea-gate.mjs --control  الصف القديم (١٢ تحت، ٨ يمين) بيرجع، ولازم يفشل
*/
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(HERE, '..');
const SIDE = 32, BOTTOM = 48, TOUCH = 44;
const control = process.argv.includes('--control');

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (control) {
  /* نفس اللي كان مشحون قبل r95: الصف على ١٢ من تحت و٨ من اليمين */
  const before = html;
  html = html.replace('.pad{position:absolute;bottom:calc(56px + env(safe-area-inset-bottom))',
                      '.pad{position:absolute;bottom:calc(12px + env(safe-area-inset-bottom))')
             .replace('.pad.right{right:calc(48px + env(safe-area-inset-right))}',
                      '.pad.right{right:8px}')
             .replace('#topbtns{position:absolute;top:calc(64px + env(safe-area-inset-top));left:calc(48px + env(safe-area-inset-left))',
                      '#topbtns{position:absolute;top:calc(64px + env(safe-area-inset-top));left:8px');
  if (html === before) { console.log('CONTROL BROKEN: the old positions were not found'); process.exit(1); }
}

/* الصفحة بتتقاس جوّه إطار ٣٦٠×٨٠٠ بالظبط: فيوبورت المتصفح في الهيدلس مش
   بيحترم --window-size، والقص على ٣٦٠ كان بيخلي الحساب على عرض تاني. */
const HOST = `<!doctype html><html><body style="margin:0">
<iframe id="f" src="page.html" style="width:360px;height:800px;border:0;display:block"></iframe>
<div id="bout"></div>
<script>
function put(s){document.getElementById('bout').textContent=s;}
setTimeout(function(){
  try{
    var w=document.getElementById('f').contentWindow;
    if(!w.CC||!w.CC.buttons) return put('ERR no CC.buttons');
    put(JSON.stringify(w.CC.buttons()));
  }catch(e){ put('ERR '+e.message); }
},1500);
</script></body></html>`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsa-'));
fs.writeFileSync(path.join(tmp, 'page.html'), html);
fs.writeFileSync(path.join(tmp, 'host.html'), HOST);

let dom = '';
try {
  dom = execFileSync('google-chrome', ['--headless=new', '--disable-gpu', '--no-sandbox',
    '--allow-file-access-from-files', '--window-size=500,900',
    '--user-data-dir=' + tmp, '--virtual-time-budget=12000',
    '--dump-dom', 'file://' + path.join(tmp, 'host.html')],
    { encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'ignore'] });
} catch (e) { dom = String(e.stdout || ''); }

const m = /<div id="bout">([\s\S]*?)<\/div>/.exec(dom);
if (!m) { console.log('NO OUTPUT — the page never answered (CC.buttons missing or the boot failed)'); process.exit(2); }
let d;
try { d = JSON.parse(m[1]); } catch (e) { console.log('BAD OUTPUT: ' + m[1].slice(0, 160)); process.exit(2); }
if (d && d.err) { console.log('REGISTRY ERROR: ' + d.err); process.exit(2); }

const vw = d.vw, vh = d.vh;
let n = 0, fails = [];
for (const screen of Object.keys(d.all)) {
  for (const b of d.all[screen]) {
    n++;
    const left = b.x, right = vw - (b.x + b.w), bottom = vh - (b.y + b.h);
    if (left < SIDE || right < SIDE) fails.push(`${screen}/${b.id}: ${Math.min(left, right)} px from the side (floor ${SIDE})`);
    if (bottom < BOTTOM) fails.push(`${screen}/${b.id}: ${bottom} px from the bottom (floor ${BOTTOM})`);
    if (b.w < TOUCH || b.h < TOUCH) fails.push(`${screen}/${b.id}: ${b.w}x${b.h} touch target (floor ${TOUCH})`);
  }
}
console.log(`${n} buttons at ${vw}x${vh}`);
if (control) {
  if (!fails.length) { console.log('CONTROL DID NOT FAIL — the gate cannot see the old layout'); process.exit(1); }
  console.log('CONTROL OK (' + fails[0] + ')');
  process.exit(0);
}
if (fails.length) { console.log('BUTTONS FAIL'); fails.forEach(f => console.log('  - ' + f)); process.exit(1); }
console.log(`BUTTONS OK (every button clears ${SIDE} px sides, ${BOTTOM} px bottom, ${TOUCH} px target)`);
process.exit(0);
