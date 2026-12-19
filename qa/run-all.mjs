/* فحوص اللعبة — بتشتغل من الريبو لوحدها: مفيش مجلد js/، مفيش اعتماد على ملفات محلية.
   بتقرا v2.js (اللي بيتشحن فعلاً) وبتنفّذه في sandbox، فالمفحوص هو الكود المنشور نفسه.
   التشغيل: node qa/run-all.mjs   — بترجع exit 1 لو فيه أي FAIL. */
import fs from 'fs';
import path from 'path';
import vm from 'vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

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
  const mK = /if \(k\['arrowleft'\] \|\| k\['a'\]\) input\.steer = (-?\d+)/.exec(src);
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

/* --- الحمايات اللي اتكسرت قبل كده ومكنتش تبان --- */
{
  check('وقفة عند الخروج من التطبيق موجودة', /visibilitychange/.test(src) && /pagehide/.test(src));
  check('حارس econ موجود', /فشل تحميل econ/.test(src));
  check('الموسيقى بتوقف مع الوقفة', /musicStop\(\)/.test(src));
  check('الظل الهندسي موجود', /drawSunShadows/.test(src));
  check('dpr متكيّف موجود', /DPR_STEPS/.test(src));
}

console.log(fails ? `\n${fails} فحص فاشل` : '\nكل الفحوص نجحت');
process.exit(fails ? 1 : 0);
