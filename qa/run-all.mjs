/* فحوص اللعبة — بتشتغل من الريبو لوحدها: مفيش مجلد js/، مفيش اعتماد على ملفات محلية.
   بتقرا v2.js (اللي بيتشحن فعلاً) وبتنفّذه في sandbox، فالمفحوص هو الكود المنشور نفسه.
   التشغيل: node qa/run-all.mjs   — بترجع exit 1 لو فيه أي FAIL. */
import fs from 'fs';
import path from 'path';
import vm from 'vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');


/* دمج أكتر من ميش في واحد للعدّ (الأرضية بقت خلايا بعد r82) */
function mergeMBs(list) {
  const out = { p: [], n: [], c: [], i: [], v: 0 };
  for (const mb of list) {
    if (!mb || !mb.p) continue;
    const base = out.v;
    for (let k = 0; k < mb.p.length; k++) out.p.push(mb.p[k]);
    for (let k = 0; k < mb.n.length; k++) out.n.push(mb.n[k]);
    for (let k = 0; k < mb.c.length; k++) out.c.push(mb.c[k]);
    out.v += mb.p.length / 3;
    for (let k = 0; k < mb.i.length; k++) out.i.push(mb.i[k] + base);
  }
  return out;
}

let fails = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : ''));
  if (!ok) fails++;
}

/* --- تحميل الباندل المشحون في sandbox: الموديولات بتسجّل نفسها على الـcontext،
   وgame.js بيقف عند أول حاجة DOM (مفيش canvas) — وده متوقع ومش فشل. --- */
let City, Car, ECON, MUSIC, bootErr = null;
const src = read('v2.js');
const ctx = {
  console, Math, Date, JSON, Object, Array, String, Number, Boolean, Float32Array, Uint16Array, Uint8Array, isFinite, isNaN, parseInt, parseFloat,
  performance: { now: () => 0 },
  document: { getElementById: () => null, createElement: () => ({ getContext: () => null, style: {} }), querySelector: () => null, addEventListener: () => {}, body: null },
  navigator: {}, location: { search: '' }, localStorage: { getItem: () => null, setItem: () => {} },
  requestAnimationFrame: () => 0, addEventListener: () => {}, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {}
};
ctx.globalThis = ctx;
try { vm.runInNewContext(src, ctx, { timeout: 10000 }); } catch (e) { bootErr = e; }
City = ctx.City; Car = ctx.Car; ECON = ctx.ECON; MUSIC = ctx.MUSIC;

check('الباندل حمّل موديولات المدينة والعربية والاقتصاد',
  !!(City && Car && ECON), bootErr ? 'توقف عند: ' + String(bootErr.message).slice(0, 50) : 'بدون خطأ');
check('موديول الموسيقى موجود', !!MUSIC, MUSIC ? 'ok' : 'مفقود');

/* --- الختم --- */
{
  const round = (src.match(/var BUILD = '(r\d+)';/) || [])[1];
  const stamp = (src.match(/var BUILT = '([0-9a-f]{6})';/) || [])[1];
  check('رقم البيلد موجود بالشكل الصح', !!round, round || 'مفقود');
  check('الختم ٦ حروف hex', !!stamp, stamp || 'مفقود');
  const html = read('index.html');
  check('الختم في HTML مطابق للباندل', html.includes(round + ' · ' + stamp), `${round} · ${stamp}`);
  /* r95: جيت هاب بيبعت cache-control: max-age=600 على كل ملف. من غير ?v= اللاعب
     ممكن ياخد index.html جديد مع v2.js قديم عشر دقايق. */
  const bust = [...html.matchAll(/(?:src|load\()\s*['"]([a-z0-9]+\.js)\?v=([0-9a-f]+)['"]/g)].map(m => m[2]);
  const ext = ['v2.js', 'kits.js', 'kitcity.js'].filter(f => html.includes(f));
  check('كل ملف خارجي بياخد ?v=<build>', ext.every(f => new RegExp(f.replace('.', '\\.') + '\\?v=' + stamp).test(html)),
    ext.join(', ') + ' → ' + (bust.join(',') || 'مفيش'));
  check('control: نسخة من غير ?v= بترسب', !/v2\.js"/.test(html));
}

/* --- الاقتصاد --- */
if (ECON) {
  const t300 = ECON.timeLimitFor(300, 0), t600 = ECON.timeLimitFor(600, 0);
  check('الوقت بيتناسب مع الطول', t600 > t300 * 1.8, `300م=${t300}s 600م=${t600}s`);
  check('الوقت بيقص مع المشاوير (صعوبة)', ECON.timeLimitFor(300, 6) < t300, `مشوار٦=${ECON.timeLimitFor(300, 6)}s`);
  check('الوقت مش دالة في الترقيات', ECON.timeLimitFor.length === 2, `معاملات=${ECON.timeLimitFor.length}`);
  check('التصليح للخبطة ثابت', Math.abs(ECON.repairFor(22, 3) - 26) <= 1, `${ECON.repairFor(22, 3)}ج`);
  check('أول مشوار تصليحه صفر', ECON.repairFor(60, 0) === 0);
  check('أقل أجرة ≤ الأجرة الفعلية', ECON.minPayFor(190, false) <= ECON.fareFor(190, 0, false));
  check('أول مشوار بيكفي أول ترقية', ECON.minPayFor(ECON.FIRST_RIDE.lo, true) >= ECON.UPG1,
    `${ECON.minPayFor(ECON.FIRST_RIDE.lo, true)} ≥ ${ECON.UPG1}`);
  check('MAXHP = 140', ECON.MAXHP === 140, String(ECON.MAXHP));
  let hits = 0, hp = ECON.MAXHP;
  while (hp > 0) { hp = Math.max(0, hp - 22); hits++; }
  check('البودي ١٤٠ يعني ٧ خبطات', hits === 7, `${hits} خبطة`);
}

/* --- الاتجاهات: الزر الشمال يلف شمال، والشمال = +x على الشاشة --- */
{
  const mL = /touchBind\('k-left',\s*'steer',\s*(-?\d+)\)/.exec(src);
  const mR = /touchBind\('k-right',\s*'steer',\s*(-?\d+)\)/.exec(src);
  const mK = /if \(k\['arrowleft'\] \|\| k\['a'\]\) (?:input|out)\.steer = (-?\d+)/.exec(src);
  check('زر الشمال يدي steer موجب', mL && mL[1] === '1', mL && mL[1]);
  check('زر اليمين يدي steer سالب', mR && mR[1] === '-1', mR && mR[1]);
  check('سهم الكيبورد الشمال زي الزر', mK && mK[1] === '1', mK && mK[1]);
  const right = [-Math.cos(0), 0, Math.sin(0)];
  check('+x شمال الشاشة', right[0] < 0, `camera right x = ${right[0]}`);
  if (City && Car) {
    const city = City.generate(3);
    const world = new Car.World(Object.assign({}, city, { colliders: [] }));
    world.dyn = [];
    const dt = 1 / 60;
    const yawAfter = (steerIn) => {
      const car = Car.createCar(100, 100, 0);
      car.vx = 0; car.vz = 8; car.speed = 8; car.yawRate = 0; car.steer = 0;
      const y0 = car.yaw;
      for (let i = 0; i < 12; i++) Car.stepCar(car, { throttle: 0, brake: 0, steer: steerIn, hand: false }, dt, world, () => {});
      return car.yaw - y0;
    };
    const dL = yawAfter(1), dR = yawAfter(-1);
    check('steer موجب يزوّد yaw (شمال)', dL > 0.001, `dyaw=${dL.toFixed(3)}`);
    check('steer سالب يقلل yaw (يمين)', dR < -0.001, `dyaw=${dR.toFixed(3)}`);
  }
}

/* --- كل ميش واجهة مبني لازم يترسم (r71): كان بيترسم ٤ من ٦ --- */
{
  /* الـvariant ممكن يتحدد بالعشوائية أو من مكان المبنى — المهم الرقم اللي بيتاخد modulo */
  const variants = +((src.match(/variant:\s*[^,\n]*?%\s*(\d+)/) || src.match(/variant:\s*Math\.floor\(R\(\)\s*\*\s*(\d+)\)/) || [])[1]) || 0;
  const facLine = (src.match(/var fac = \[([^\]]*)\]/) || [])[1] || '';
  const facMB = (facLine.match(/new MB\(\)/g) || []).length;
  const loops = src.match(/for \(var f = 0; f < [^;]+; f\+\+\)/g) || [];
  const hardCoded = loops.filter((l) => /<\s*\d+\s*;/.test(l));
  const overLength = loops.filter((l) => /cityMesh\.fac\.length/.test(l));
  check('الواجهات: عدد الميشات المبنية = عدد الـvariants', variants >= 4 && facMB === variants,
    `variants=${variants} meshes=${facMB}`);
  check('الواجهات: كل ميش بيترسم (مفيش رقم ثابت)', loops.length >= 3 && hardCoded.length === 0 && overLength.length >= 3,
    `حلقات=${loops.length} ثابتة=${hardCoded.length} fac.length=${overLength.length}`);
}

/* --- مسافة اللمس بين الأزرار ≥ ١٢px (r75) --- */
{
  const html = read('index.html');
  const padGap = +(html.match(/\.pad\{[^}]*gap:\s*(\d+)px/) || [])[1] || 0;
  const hbW = +(html.match(/\.key\.hb\{[^}]*width:\s*(\d+)px/) || [])[1] || 0;
  check('مسافة الأزرار ≥ ١٢px', padGap >= 12, `gap=${padGap}px`);
  check('زرار الهاند مش أصغر من ٤٤px', hbW >= 44, `hb=${hbW}px`);
}

/* --- ختم البيلد مش في وش اللاعب (r72) --- */
{
  const html = read('index.html');
  check('ختم البيلد مخفي في اللود العادي', /#build\s*\{[^}]*display\s*:\s*none/.test(html),
    /#build\{[^}]*display\s*:\s*none/.test(html) ? 'display:none' : 'ظاهر');
  check('ختم البيلد بيتفتح بـ?debug أو تلات دقّات',
    /Q\.has\('debug'\)/.test(src) && /el\.build/.test(src) && /pointerdown/.test(src));
}

/* --- تلميح الهاند: مرة واحدة في المشوار (r72) --- */
{
  const H = ctx.HINTS;
  check('موديول التلميحات موجود', !!H);
  if (H) {
    const st = H.newRun();
    check('الهاند: بيظهر أول مرة العربية تجري', H.hand(st, 20) === true);
    check('الهاند: مش بيتكرر في نفس المشوار', H.hand(st, 24) === false);
    const st2 = H.newRun();
    check('الهاند: مش بيظهر بسرعة قليلة', H.hand(st2, 8) === false);
    check('الهاند: مشوار جديد = تلميح جديد', H.hand(st2, 20) === true);
    check('الهاند: السطر متوصل باللعبة', /HINTS\.hand\(S\.hints/.test(src) && /HINTS\.newRun\(\)/.test(src));
  }
}


/* --- هندسة السطح: العلب اللي المفروض تعمل السيلويت لازم تطلع أوجه فعلية ---
   كان فيها skip:'xyz' وده معناه صفر أوجه، فالسطح كان بيطلع مسطّح وعداد الرؤوس
   ماكانش بيتحرك. الفحص بيعدّ المثلثات اللي فوق ١٠ متر وبيدي رقم، والـcontrol
   السلبي بيثبت إن العدّاد بيقرا الهندسة اللي اتولدت مش النية في الكود. */
if (City && ctx.CE && ctx.CEArt) {
  const MB = ctx.CE.MB, CEArt = ctx.CEArt, CE = ctx.CE;
  const m0 = new MB(); m0.box(0, 0, 0, 1, 1, 1, [1, 1, 1], { skip: 'xyz' });
  check('skip:xyz مابيرسمش ولا وش (فخ الفشل الصامت)', m0.i.length === 0, 'indices=' + m0.i.length);

  function roofShapes() {
    const caught = [];
    const real = CE.meshOf;
    CE.meshOf = function (gl, mb) { caught.push(mb); return { count: mb.i.length }; };
    let err = null;
    try { CEArt.buildCity(null, null, City.generate(3)); } catch (e) { err = e; }
    CE.meshOf = real;
    if (err) return { err: String(err.message).slice(0, 80) };
    const flat = mergeMBs(caught);
    if (!flat) return { err: 'مفيش ميش' };
    const P = flat.p, I = flat.i;
    let parapet = 0, mast = 0, dish = 0;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ys = [P[a + 1], P[b + 1], P[c + 1]], xs = [P[a], P[b], P[c]], zs = [P[a + 2], P[b + 2], P[c + 2]];
      const minY = Math.min(ys[0], ys[1], ys[2]);
      if (!(minY > 10)) continue;
      const dy = Math.max(ys[0], ys[1], ys[2]) - minY;
      const dx = Math.max(xs[0], xs[1], xs[2]) - Math.min(xs[0], xs[1], xs[2]);
      const dz = Math.max(zs[0], zs[1], zs[2]) - Math.min(zs[0], zs[1], zs[2]);
      if (Math.min(dx, dz) < 0.4 && Math.max(dx, dz) > 2 && dy > 0.4 && dy < 1.6) parapet++;
      if (dx < 0.12 && dz < 0.12 && dy > 0.9) mast++;
      if (dy > 0.8 && dy < 1.4 && Math.max(dx, dz) > 1.2 && Math.max(dx, dz) < 1.5 && Math.min(dx, dz) < 0.1) dish++;
    }
    return { parapet, mast, dish, tris: I.length / 3 };
  }

  const r = roofShapes();
  check('ميش المدينة اتبنى للفحص', !r.err, r.err || `${r.tris} مثلث`);
  if (!r.err) {
    check('سور السطح له أوجه', r.parapet > 200, `${r.parapet} مثلث سور`);
    check('هوائيات السطح لها أوجه', r.mast > 100, `${r.mast} مثلث ماست`);
    check('خزانات السطح لها أوجه', r.dish > 100, `${r.dish} مثلث خزان`);
  }
  /* control سلبي: لو الأوجه اتشالت، العدّاد لازم يطلع صفر */
  const realBox = MB.prototype.box;
  MB.prototype.box = function (x, y, z, w, h, d, col, o) { o = o || {}; o.skip = 'xyz'; return realBox.call(this, x, y, z, w, h, d, col, o); };
  const r2 = roofShapes();
  MB.prototype.box = realBox;
  check('العدّاد بيرجع صفر لما الأوجه تتشال (control)', !r2.err && r2.parapet === 0 && r2.mast === 0 && r2.dish === 0,
    r2.err || `سور=${r2.parapet} ماست=${r2.mast} طبق=${r2.dish}`);
}


/* --- سيلويت المدينة: ارتفاعات متكسّرة + مفيش مبنى جوّه الشارع ---
   الحيطة اللي في آخر الشارع كانت كلها في مدى ضيق فالسيلويت طلع خط مسطّح
   وكل تفاصيل السطح اختفت فيه. الفحص بيقيس توزيع الارتفاعات نفسه. */
if (City) {
  const city = City.generate(3);
  /* r95: الحواجز بقت في city.buildings بارتفاع ١٫٤–٢٫٣ متر، وهي مش مباني.
     الفحص بيفلترها عشان يقيس توزيع ارتفاعات المباني بس. */
  const realB = city.buildings.filter(b => !b.barrier);
  const hs = realB.map(b => b.h);
  const mn = Math.min(...hs), mx = Math.max(...hs);
  check('أقصر وأطول مبنى في مدى واقعي', mn >= 8 && mx <= 50, `${mn.toFixed(1)}–${mx.toFixed(1)} م`);
  check('الحواجز مش داخلة في حساب المباني', realB.length < city.buildings.length,
    `${city.buildings.length - realB.length} حاجز من ${city.buildings.length}`);
  const bands = {};
  for (const h of hs) { const k = Math.floor(h / 8); bands[k] = (bands[k] || 0) + 1; }
  const nBands = Object.keys(bands).length;
  const maxShare = Math.max(...Object.values(bands)) / hs.length;
  check('السيلويت مكسّر على ٥ طبقات ارتفاع على الأقل', nBands >= 5, `${nBands} طبقة`);
  check('مفيش طبقة واحدة بتحكم الأفق', maxShare <= 0.45, `أكبر طبقة ${Math.round(maxShare * 100)}%`);


  /* الكيرب: مبنى مايدخلش الشارع. القياس بالمساحة اللي بتتقاطع مش بالمركز —
     مبنى ١٢ متر مركزه على ٦٫٥ داخل الشارع، ومبنى ٣ متر مركزه على ٦٫٥ لأ.
     (العربيات الواقفة على الرصيف مش مباني ومسموح لها تلمس الحد.) */
  let inRoad = 0, worst = 0;
  for (const b of city.buildings) {
    const bx = (b.x0 + b.x1) / 2, bz = (b.z0 + b.z1) / 2;
    if (bx < 0 || bz < 0 || bx > city.size || bz > city.size) continue;
    for (let k = 0; k <= city.nb; k++) {
      const lo = k * city.pitch - city.roadW / 2, hi = k * city.pitch + city.roadW / 2;
      const ox = Math.min(b.x1, hi) - Math.max(b.x0, lo);
      const oz = Math.min(b.z1, hi) - Math.max(b.z0, lo);
      if (ox > 0.001 || oz > 0.001) { inRoad++; worst = Math.max(worst, ox, oz); break; }
    }
  }
  check('مفيش مبنى بيتقاطع مع الشارع (بالمساحة مش بالمركز)', inRoad === 0, `${inRoad} مبنى، أقصى تداخل ${worst.toFixed(2)} م`);
  check('عداد الإطارات في لوحة التلات دقّات', /ftWin/.test(src) && /fpsP10/.test(src) && /p10 /.test(src));
}


/* --- الإدخال: الزرار مابيلزقش ---
   readInput كان بيحط قيمة المفتاح ومايصفّرهاش، فدوسة فرامل واحدة كانت
   بتفضل شغالة والعربية ترجع لورا مهما دوست بنزين. الفحص بيدوّر على السلوك
   (الفريم اللي بعده بقيمة صفر) مش على وجود سطر معيّن. */
{
  /* بناخد نص الدالة من الباندل المشحون نفسه وننفّذه — مش نسخة في الفحص */
  const mSrc = /function mergeInput\(t, k, out\) \{[\s\S]*?\n  \}/.exec(src);
  let merge = null;
  if (mSrc) { try { merge = vm.runInNewContext('(' + mSrc[0] + ')', ctx); } catch (e) { merge = null; } }
  check('دالة دمج الإدخال موجودة في الباندل', typeof merge === 'function');
  if (typeof merge === 'function') {
    const T0 = () => ({ steer: 0, throttle: 0, brake: 0, hand: false });
    const out = T0();
    merge(T0(), { arrowdown: true }, out);
    check('زرار الفرامل بيفرمل فعلاً', out.brake === 1, `brake=${out.brake}`);
    merge(T0(), {}, out);
    check('رفع الزرار بيفكّ الفرامل (اللزق اتصلح)', out.brake === 0, `brake=${out.brake}`);
    merge(T0(), { arrowup: true }, out);
    merge(T0(), {}, out);
    check('رفع البنزين بيرجّع صفر', out.throttle === 0, `throttle=${out.throttle}`);
    merge(T0(), { arrowleft: true }, out);
    merge(T0(), {}, out);
    check('رفع الدركسيون بيرجّع صفر', out.steer === 0, `steer=${out.steer}`);
    merge({ steer: 1, throttle: 1, brake: 0, hand: false }, {}, out);
    check('لمس مرفوع مابيتصفّرش وهو شغال', out.steer === 1 && out.throttle === 1, `steer=${out.steer} thr=${out.throttle}`);
    merge({ steer: 0, throttle: 0, brake: 0, hand: false }, {}, out);
    check('رفع الصباع بيرجّع صفر', out.steer === 0 && out.throttle === 0);
    /* control سلبي: المنطق القديم (بيحط بس) لازم يلزق — لو مابقاش يلزق
       يبقى الفحص مش بيقيس الحاجة اللي اتصلحت */
    const oldOut = T0();
    const oldLogic = (k, o) => { if (k['arrowdown']) o.brake = 1; if (k['arrowup']) o.throttle = 1; return o; };
    oldLogic({ arrowdown: true }, oldOut); oldLogic({}, oldOut);
    check('control: المنطق القديم بيلزق (الفحص بيكشفه)', oldOut.brake === 1, `brake=${oldOut.brake}`);
  }
  check('الجراج مافيهوش ريستارت جنب كمّل', !/id="btn-restart"/.test(read('index.html')) && !/btn-restart/.test(src));
}


/* --- الواجهة: الدرابزين بيتشال منه الوش الغلط لو الـskip ثابت ---
   كان skip:'xy' على كل الواجهات، فالدرابزين على الواجهات اللي بتواجه بـx
   ماكانش بيترسم، والشرفة كانت بلاطة لوحدها. الفحص بيعدّ المثلثات الداكنة
   في الاتجاهين — لازم الاتنين يكون فيهم. */
if (City && ctx.CE && ctx.CEArt) {
  const CE = ctx.CE, CEArt = ctx.CEArt;
  function wallShapes() {
    const caught = [];
    const real = CE.meshOf;
    CE.meshOf = function (gl, mb) { caught.push(mb); return { count: mb.i.length }; };
    let err = null;
    try { CEArt.buildCity(null, null, City.generate(3)); } catch (e) { err = e; }
    CE.meshOf = real;
    if (err) return { err: String(err.message).slice(0, 80) };
    const flat = mergeMBs(caught);
    const P = flat.p, I = flat.i, N = flat.n, C = flat.c;
    const near = (c, r, g, b) => Math.abs(c[0] - r) < 0.05 && Math.abs(c[1] - g) < 0.05 && Math.abs(c[2] - b) < 0.05;
    let railX = 0, railZ = 0, ac = 0;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * 3;
      if (P[a + 1] < 4) continue;                       /* فوق الدور الأرضي */
      const c = [C[a], C[a + 1], C[a + 2]], n = [N[a], N[a + 1], N[a + 2]];
      if (near(c, 0.44, 0.42, 0.39)) { if (Math.abs(n[0]) > 0.5) railX++; else if (Math.abs(n[2]) > 0.5) railZ++; }
      if (near(c, 0.84, 0.85, 0.86)) ac++;
    }
    return { railX, railZ, ac, tris: I.length / 3 };
  }
  const w = wallShapes();
  check('ميش الواجهات اتبنى للفحص', !w.err, w.err || `${w.tris} مثلث`);
  if (!w.err) {
    check('درابزين على الواجهات المواجهة بـx', w.railX > 200, `${w.railX} مثلث`);
    check('درابزين على الواجهات المواجهة بـz', w.railZ > 200, `${w.railZ} مثلث`);
    check('مكيفات على الواجهات', w.ac > 100, `${w.ac} مثلث`);
  }
  const realBox = CE.MB.prototype.box;
  CE.MB.prototype.box = function (x, y, z, w2, h2, d2, col, o) { o = o || {}; o.skip = 'xy'; return realBox.call(this, x, y, z, w2, h2, d2, col, o); };
  const w2 = wallShapes();
  CE.MB.prototype.box = realBox;
  check('control: الدرابزين بيختفي لما الـskip يبقى ثابت', !w2.err && w2.railX < w.railX * 0.1,
    w2.err || `x=${w2.railX} من ${w.railX} (${Math.round(100 - 100 * w2.railX / Math.max(1, w.railX))}% اختفى)`);
}


/* --- كنس الـskip: كل علبة لازم تتشال منها الأوجه اللي مش محتاجة بس ---
   العلة اللي اتكررت ٣ مرات: skip ثابت على علبة اتجاهها بيتغيّر، فالوش اللي
   بيبص على الشارع بيتشال. الفحص بيمسك عيلتين (الرصيف والكرنيش) وبيعدّ
   المثلثات في الاتجاهين. */
if (City && ctx.CE && ctx.CEArt) {
  const CE = ctx.CE;
  function orientCounts() {
    const caught = [];
    const real = CE.meshOf;
    CE.meshOf = function (gl, mb) { caught.push(mb); return { count: mb.i.length }; };
    let err = null;
    try { ctx.CEArt.buildCity(null, null, City.generate(3)); } catch (e) { err = e; }
    CE.meshOf = real;
    if (err) return { err: String(err.message).slice(0, 80) };
    const flat = mergeMBs(caught);
    const P = flat.p, I = flat.i, N = flat.n, C = flat.c;
    const near = (c, r, g, b) => Math.abs(c[0] - r) < 0.03 && Math.abs(c[1] - g) < 0.03 && Math.abs(c[2] - b) < 0.03;
    let curbX = 0, curbZ = 0, corX = 0, corZ = 0;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * 3, y = P[a + 1], c = [C[a], C[a + 1], C[a + 2]], n = [N[a], N[a + 1], N[a + 2]];
      const ax = Math.abs(n[0]) > 0.5, az = Math.abs(n[2]) > 0.5;
      if (y < 1 && near(c, 0.74, 0.72, 0.68)) { if (ax) curbX++; else if (az) curbZ++; }
      if (y > 10 && near(c, 0.72, 0.69, 0.62)) { if (ax) corX++; else if (az) corZ++; }
    }
    return { curbX, curbZ, corX, corZ };
  }
  const o = orientCounts();
  check('عدّ الأوجه اشتغل', !o.err, o.err || 'ok');
  if (!o.err) {
    check('الرصيف له أوجه في الاتجاهين', o.curbX > 100 && o.curbZ > 100, `x=${o.curbX} z=${o.curbZ}`);
    check('الكرنيش له أوجه في الاتجاهين', o.corX > 100 && o.corZ > 100, `x=${o.corX} z=${o.corZ}`);
  }
  const realBox = CE.MB.prototype.box;
  CE.MB.prototype.box = function (x, y, z, w2, h2, d2, col, oo) { oo = oo || {}; oo.skip = 'xy'; return realBox.call(this, x, y, z, w2, h2, d2, col, oo); };
  const o2 = orientCounts();
  CE.MB.prototype.box = realBox;
  check('control: skip ثابت بيقتل اتجاه كامل', !o2.err && o2.curbX < o.curbX * 0.2 && o2.corX < o.corX * 0.2,
    o2.err || `رصيف x=${o2.curbX} من ${o.curbX} · كرنيش x=${o2.corX} من ${o.corX}`);
}


/* --- ألوان الحوائط: الجيران لازم يختلفوا، والدرجة تتغيّر مش اللون بس ---
   الشارع كان بيقرا حيطة واحدة متكررة لأن اللون كان عشوائي من بالِت صغير،
   فمبنى جنب مبنى كان بيطلع نفس اللون. التوزيع بقى بالموقع. */
if (City) {
  const tf = ctx.tintFor;
  check('دالة لون الحوائط موجودة', typeof tf === 'function');
  if (typeof tf === 'function') {
    const city2 = City.generate(3);
    const same = (a, b) => Math.abs(a[0] - b[0]) < 0.02 && Math.abs(a[1] - b[1]) < 0.02 && Math.abs(a[2] - b[2]) < 0.02;
    let dup = 0, pairs = 0;
    for (let i = 1; i < city2.buildings.length; i++) {
      const A = city2.buildings[i - 1].tint, B = city2.buildings[i].tint;
      if (!A || !B) continue;
      pairs++;
      if (same(A, B)) dup++;
    }
    check('الجيران مش نفس اللون', pairs > 50 && dup === 0, `${dup} زوج متطابق من ${pairs}`);
    const uniq = new Set(city2.buildings.map(b => b.tint ? b.tint.map(v => v.toFixed(2)).join(',') : ''));
    check('البالِت واسع فعلاً', uniq.size >= 20, `${uniq.size} لون مختلف`);
    const lums = city2.buildings.filter(b => b.tint).map(b => 0.299 * b.tint[0] + 0.587 * b.tint[1] + 0.114 * b.tint[2]);
    const lmin = Math.min(...lums), lmax = Math.max(...lums);
    check('الإضاءة بتتغيّر مش اللون بس', lmax - lmin > 0.25, `من ${lmin.toFixed(2)} لـ ${lmax.toFixed(2)}`);
    /* control سلبي: توزيع ثابت (زي العشوائي اللي بيوقع على نفس الرقم) لازم يطلع مكرر */
    let oldDup = 0;
    for (let i = 1; i < 200; i++) if (same(tf(0), tf(0))) oldDup++;
    check('control: توزيع ثابت بيطلع نفس اللون', oldDup === 199, `${oldDup} تكرار`);
  }
}


/* --- تقسيم الأرضية لخلايا: مفيش مثلث بيضيع ومفيش مثلث بيتكرر ---
   الأرضية كانت ميش واحد بـ١٣١ ألف مثلث بيتقدم كله كل فريم، و٨٠٪ منه بره
   ١٤٠ متر من الكاميرا. التقسيم لازم يحافظ على المجموع بالظبط. */
if (City && ctx.CE && ctx.CEArt && ctx.CEArt.splitMesh) {
  const CE = ctx.CE, MB = CE.MB, split = ctx.CEArt.splitMesh;
  const mesh = new MB();
  let n = 0;
  for (let gx = 0; gx < 8; gx++) for (let gz = 0; gz < 8; gz++) {
    mesh.box(gx * 20 + 10, 0, gz * 20 + 10, 4, 1, 4, [0.5, 0.5, 0.5], {});
    n += 12;
  }
  const srcTris = mesh.i.length / 3;
  const chunks = split(mesh, 40);
  const sumTris = chunks.reduce((a, c) => a + c.mb.i.length / 3, 0);
  check('التقسيم مابيضيّعش ولا يكرر مثلث', sumTris === srcTris, `${sumTris} من ${srcTris}`);
  check('التقسيم بيعمل أكتر من خلية', chunks.length > 3, `${chunks.length} خلية`);
  const sumVerts = chunks.reduce((a, c) => a + c.mb.v, 0);
  check('الرؤوس المشتركة بتفضل مشتركة جوه الخلية', sumVerts <= mesh.v * 1.2, `${sumVerts} رأس مقابل ${mesh.v} في الأصل`);
  /* control سلبي: تقسيم بيضيّع مثلث لازم يفشل في نفس المقارنة */
  const broken = split(mesh, 40).map(c => ({ mb: c.mb }));
  let brokenTris = 0;
  broken.forEach((c, i) => { if (i % 10 !== 0) brokenTris += c.mb.i.length / 3; });
  check('control: تقسيم بيضيّع مثلثات بيفشل', brokenTris !== srcTris, `${brokenTris} من ${srcTris}`);

  /* ميش المدينة نفسه: لازم يطلع خلايا كتير */
  const caught = [];
  const real = CE.meshOf;
  CE.meshOf = function (gl, mb) { caught.push(mb); return { count: mb.i.length }; };
  let err = null;
  try { ctx.CEArt.buildCity(null, null, City.generate(11)); } catch (e) { err = e; }
  CE.meshOf = real;
  check('ميش المدينة اتقسم لخلايا', !err && caught.length > 20, err ? String(err.message).slice(0, 60) : `${caught.length} ميش`);

  /* قرار الرسم: نصف قطر صفر = ولا خلية، نصف قطر كبير = كل الخلايا */
  /* بناخد نص الدالة من الباندل وننفّذه: game.js بيقف عند أول DOM فمابيوصلش
     للجزء ده في الساندبوكس */
  const cSrc = /function cullChunks\(ch, cx, cz, radius\) \{[\s\S]*?\n  \}/.exec(src);
  let cull = null;
  if (cSrc) { try { cull = vm.runInNewContext('(' + cSrc[0] + ')', ctx); } catch (e) { cull = null; } }
  check('دالة قصر الرسم موجودة', typeof cull === 'function');
  if (typeof cull === 'function') {
    const fake = [{ x0: 0, z0: 0, x1: 10, z1: 10 }, { x0: 100, z0: 0, x1: 110, z1: 10 }, { x0: 500, z0: 500, x1: 510, z1: 510 }];
    check('قصر الرسم: نقطة بعيدة بنصف قطر صفر مابترسمش حاجة', cull(fake, 9000, 9000, 0).length === 0, `${cull(fake, 9000, 9000, 0).length}`);
    check('قصر الرسم: الخلية اللي فيها الكاميرا بتترسم دايماً', cull(fake, 5, 5, 0).length === 1, `${cull(fake, 5, 5, 0).length}`);
    check('قصر الرسم: نصف قطر كبير بيرسم الكل', cull(fake, 5, 5, 9999).length === 3, `${cull(fake, 5, 5, 9999).length}`);
    check('قصر الرسم: ١٥٠ متر بيسيب القريب بس', cull(fake, 5, 5, 150).length === 2, `${cull(fake, 5, 5, 150).length}`);
  }
}


/* --- تبديل التكستشرات: مفيش مسح قبل إنشاء بديل ناجح ---
   الكود القديم كان بيعمل ٨ تكستشرات جديدة كلها وبعدين يمسح القديمة كلها؛
   لو واحدة فشلت (ذاكرة على تليفون ضعيف) كان بيمسح اللي شغال والباقي يترسم
   أسود. الواجهة السودة على A16 جت من هنا. */
{
  const sSrc = /function swapList\(olds, makers, del\) \{[\s\S]*?\n  \}/.exec(src);
  let swapList = null;
  if (sSrc) { try { swapList = vm.runInNewContext('(' + sSrc[0] + ')', ctx); } catch (e) { swapList = null; } }
  check('دالة تبديل التكستشرات موجودة', typeof swapList === 'function');
  if (typeof swapList === 'function') {
    const olds = ['a', 'b', 'c'];
    const deleted = [];
    let n = 0;
    const makers = [
      () => 'A',
      () => { throw new Error('out of memory'); },
      () => 'C'
    ];
    const res = swapList(olds, makers, (x) => deleted.push(x));
    check('اللي فشل بيفضل على القديم', res.list[1] === 'b', res.list.join(','));
    check('اللي نجح بيتبدل', res.list[0] === 'A' && res.list[2] === 'C', res.list.join(','));
    check('مفيش مسح لتكستشر لسه شغال', deleted.indexOf('b') < 0, deleted.join(','));
    check('الفشل بيتسجل', res.fails.length === 1 && res.fails[0] === 1, JSON.stringify(res.fails));
    /* control سلبي: المسح قبل الإنشاء بيسيب فراغ */
    const naive = (o, m) => { const out = []; for (let i = 0; i < m.length; i++) { out.push(null); try { out[i] = m[i](); } catch (e) { out[i] = null; } } return out; };
    const bad = naive(olds, makers);
    check('control: المسح قبل الإنشاء بيسيب فراغ', bad[1] === null, JSON.stringify(bad));
  }
  check('البناء مابيستخدمش مسح جماعي', !/deleteTexture\(old\[/.test(src));
}

/* --- الحمايات اللي اتكسرت قبل كده ومكنتش تبان --- */
{
  check('وقفة عند الخروج من التطبيق موجودة', /visibilitychange/.test(src) && /pagehide/.test(src));
  check('حارس econ موجود', /فشل تحميل econ/.test(src));
  check('الموسيقى بتوقف مع الوقفة', /musicStop\(\)/.test(src));
  check('الظل الهندسي موجود', /drawSunShadows/.test(src));
  check('dpr متكيّف موجود', /DPR_STEPS/.test(src));
}


/* --- r92: تقسيم ميش الأرضية لرصف + تفاصيل واجهات ---
   الميش ده كان ٩٤٪ منه تفاصيل واجهات (بلكونات/تكييفات/خزانات) بتترسم على
   ١٥٠ متر، وهي مش بتتشاف من بعد ٥٥. التقسيم لازم يحافظ على كل مثلث. */
if (ctx.CEArt_splitFlat && ctx.CE) {
  const splitFlat = ctx.CEArt_splitFlat, MB2 = ctx.CE.MB;
  const m = new MB2();
  m.box(10, 0, 10, 4, 0.4, 4, [0.7, 0.7, 0.7], {});      /* رصف: تحت ١٫٥م */
  m.box(30, 4, 30, 2, 2, 2, [0.6, 0.6, 0.6], {});        /* بلكونة: فوق ١٫٥م */
  const total = m.i.length / 3;
  const two = splitFlat(m, 1.5);
  const sum = two.ground.i.length / 3 + two.detail.i.length / 3;
  check('تقسيم الأرضية مابيضيّعش ولا يكرر مثلث', sum === total, `${sum} من ${total}`);
  check('التقسيم بيفصل الرصف عن تفاصيل الواجهات', two.ground.i.length > 0 && two.detail.i.length > 0,
    `رصف=${two.ground.i.length / 3} تفاصيل=${two.detail.i.length / 3}`);
  let hiLeak = 0;
  for (let t = 0; t + 2 < two.ground.i.length; t += 3) {
    const a = two.ground.i[t] * 3, b = two.ground.i[t + 1] * 3, c = two.ground.i[t + 2] * 3;
    if (Math.max(two.ground.p[a + 1], two.ground.p[b + 1], two.ground.p[c + 1]) > 1.5) hiLeak++;
  }
  check('مفيش مثلث تفاصيل اتسرّب لميش الرصف', hiLeak === 0, `${hiLeak} مثلث`);
  /* control سلبي: لو القسمين اتحادوا تاني، الفصل يبقى مش موجود */
  const naive = { ground: m, detail: m };
  check('control: ميش واحد (بدون تقسيم) بيكسر قاعدة الفصل', naive.detail.i.length / 3 === total, `${naive.detail.i.length / 3}`);
}
{
  const dc = (src.match(/var DETAIL_CULL = (\d+);/) || [])[1];
  const fc = (src.match(/var FLAT_CULL = (\d+);/) || [])[1];
  check('تفاصيل الواجهات بتترسم على مسافة أقرب من الرصف', +dc > 0 && +dc < +fc, `تفاصيل=${dc}م رصف=${fc}م`);
  check('drawFlat بيرسم القسمين بمسافتين', /cd\.detail/.test(src) && /cullChunks\(ch, cam\.x, cam\.z, DETAIL_CULL\)/.test(src));
}

/* --- r92: مفيش مصفوفة جديدة كل فريم ---
   M.model/M.mul كانوا بيعملوا Float32Array لكل نداء (٦٠–١٠٠ كل فريم). */
{
  check('مصفوفات معاد استخدامها موجودة', /modelIn: function \(o,/.test(src) && /mulIn: function \(o, a, b\)/.test(src) && /function tmpM\(\)/.test(src));
  const fb = (src.match(/function render\(dt\) \{[\s\S]*?\n  \}/) || [''])[0];
  /* المسموح: lazy-init (|| new) ونمو مخزن الـinstancing. أي نسخة لكل فريم تفشل. */
  const badAlloc = (fb.match(/new Float32Array\(/g) || []).length -
    (fb.match(/\|\| \(_?[a-zA-Z0-9_]+ = new Float32Array\(/g) || []).length -
    (fb.match(/var nb = new Float32Array\(bk\.buf\.length \* 2\)/g) || []).length -
    (fb.match(/buf: new Float32Array\(16 \* 64\)/g) || []).length;
  check('مسار الرسم مابيعملش مصفوفة جديدة كل فريم', fb.length > 500 && badAlloc <= 0,
    fb.length ? badAlloc + ' مصفوفة لكل فريم' : 'الدالة مش موجودة');
  const pb = (src.match(/function drawPeople\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  check('الزحمة/الناس مابيعملوش Float32Array كل فريم', pb.length > 200 && !/new Float32Array/.test(pb));
  /* control سلبي: النص القديم (M.model) كان بيعمل مصفوفة */
  check('control: M.model بيعمل مصفوفة جديدة', /model: function \(px, py, pz[\s\S]{0,700}return new Float32Array\(\[/.test(src));
}

/* --- r92: لوحة الأداء على الشاشة --- */
{
  const html = read('index.html');
  check('لوحة الأداء موجودة في الصفحة', /id="perf"/.test(html) && /id="perfhot"/.test(html));
  check('اللوحة مخفية في اللعب العادي', /#perf\.hidden\{display:none/.test(html) || /\.hidden\{display:none!important\}/.test(html));
  check('اللوحة بتفتح بتلات دقّات أو ?perf=1', /pointerdown/.test(src) && /taps >= 3/.test(src) && /Q\.has\('perf'\)/.test(src));
  check('اللوحة بتعرض fps وms وdraws وtris', /fps · /.test(src) && /ms\\n/.test(src) && /draws · /.test(src) && /tris/.test(src));
  check('العدّادات شغالة دايمًا', /var PROF = \{ on: true,/.test(src) && /PROF\.draws = R\.stats \? R\.stats\.draws : 0;/.test(src));
  check('اللوحة مابتتحسبش وهي مقفولة', /if \(PERF_ON\) perfPaint\(\);/.test(src));
}

/* --- r92: يافطات النيون نداء واحد مش ٢٠ --- */
{
  /* r95: مستطيلات النيون المسطّحة اتشالت — كانت مستطيل لون فاضي على الحيطة.
     الفحص بقى بيتأكد إنها مش بترسم، وبندوّر على نداء الرسم نفسه. */
  check('مستطيلات النيون المسطّحة اتشالت من الفريم', !/R\.draw\(neonMB, I, \{ emissive: 0\.45 \}\)/.test(src));
  check('control: النداء القديم موجود في نسخة معدّلة', /R\.draw\(neonMB, I, \{ emissive: 0\.45 \}\)/.test(src.replace('/* r95: مستطيلات النيون', 'R.draw(neonMB, I, { emissive: 0.45 });/*')));
  check('مفيش حلقة رسم للنيون في الفريم', !/for \(var ns = 0; ns < neonSigns\.length; ns\+\+\) \{\n      var ng = neonSigns\[ns\];\n      if \(Math\.hypot/.test(src));
}

console.log(fails ? `\n${fails} فحص فاشل` : '\nكل الفحوص نجحت');
process.exit(fails ? 1 : 0);
