/* فحوص اللعبة — كل فحص بيطبع PASS/FAIL، والملف بيخرج بـexit 1 لو فيه أي FAIL.
   التشغيل: node qa/run-all.mjs
   الفحص اللي بيطبع FAIL ويخرج صفر مش فحص. */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const City = require(path.join(ROOT, 'js/city.js'));
const Car = require(path.join(ROOT, 'js/car.js'));
const AP = require(path.join(ROOT, 'js/autopilot.js'));
const ECON = require(path.join(ROOT, 'js/econ.js'));

let fails = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : ''));
  if (!ok) fails++;
}

/* 1) الختم: الملف المشحون (v2.js) لازم يطابق محتوى مصادره */
{
  const srcs = ['engine', 'city', 'art', 'car', 'autopilot', 'econ', 'music'].map(f => path.join(ROOT, 'js', f + '.js'));
  const shipped = fs.readFileSync(path.join(ROOT, 'v2.js'), 'utf8');
  const game = fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8');
  const stamped = (shipped.match(/var BUILT = '([^']*)';/) || [])[1];
  const round = (shipped.match(/var BUILD = '(r\d+)';/) || [])[1];
  const plain = game.replace(/var BUILT = '[^']*';/, "var BUILT = 'HASHHASH';");
  const h = crypto.createHash('md5');
  for (const f of srcs) h.update(fs.readFileSync(f));
  h.update(plain);
  const want = h.digest('hex').slice(0, 6);
  check('الختم مطابق للمحتوى', stamped === want, `v2.js=${stamped} المحسوب=${want}`);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('الختم في HTML مطابق', html.includes(round + ' · ' + stamped), `${round} · ${stamped}`);
}

/* 2) الاقتصاد: الترقية مش ضد نفسها */
{
  const t300 = ECON.timeLimitFor(300, 0), t600 = ECON.timeLimitFor(600, 0);
  check('الوقت بيتناسب مع الطول', t600 > t300 * 1.8, `300م=${t300}s 600م=${t600}s`);
  check('الوقت بيقص مع المشاوير (صعوبة)', ECON.timeLimitFor(300, 6) < t300, `مشوار٦=${ECON.timeLimitFor(300, 6)}s`);
  check('الوقت مش دالة في الترقيات', ECON.timeLimitFor.length === 2, `معاملات=${ECON.timeLimitFor.length}`);
  check('التصليح للخبطة ثابت', Math.abs(ECON.repairFor(22, 3) - 26) <= 1, `${ECON.repairFor(22, 3)}ج`);
  check('أول مشوار تصليحه صفر', ECON.repairFor(60, 0) === 0);
  check('أقل أجرة ≤ الأجرة الفعلية', ECON.minPayFor(190, false) <= ECON.fareFor(190, 0, false));
  check('أول مشوار بيكفي أول ترقية', ECON.minPayFor(ECON.FIRST_RIDE.lo, true) >= ECON.UPG1,
    `${ECON.minPayFor(ECON.FIRST_RIDE.lo, true)} ≥ ${ECON.UPG1}`);
}

/* 3) الاتجاهات: الزر الشمال يلف شمال، والشمال = +x على الشاشة */
{
  const game = fs.readFileSync(path.join(ROOT, 'js/game.js'), 'utf8');
  const mL = /touchBind\('k-left',\s*'steer',\s*(-?\d+)\)/.exec(game);
  const mR = /touchBind\('k-right',\s*'steer',\s*(-?\d+)\)/.exec(game);
  const mK = /if \(k\['arrowleft'\] \|\| k\['a'\]\) input\.steer = (-?\d+)/.exec(game);
  check('زر الشمال يدي steer موجب', mL && mL[1] === '1', mL && mL[1]);
  check('زر اليمين يدي steer سالب', mR && mR[1] === '-1', mR && mR[1]);
  check('سهم الكيبورد الشمال زي الزر', mK && mK[1] === '1', mK && mK[1]);
  /* محور يمين الكاميرا = (-cos yaw, 0, sin yaw) من lookAt المحرك */
  const right = [-Math.cos(0), 0, Math.sin(0)];
  check('+x شمال الشاشة', right[0] < 0, `camera right x = ${right[0]}`);
  /* وحدة فيزياء معزولة: بسرعة للأمام، steer موجب لازم يزوّد yaw */
  const city = City.generate(3);
  const world = new Car.World(Object.assign({}, city, { colliders: [] }));
  world.dyn = [];
  const dt = 1 / 60;
  function yawAfter(steerIn) {
    const car = Car.createCar(100, 100, 0);
    car.vx = 0; car.vz = 8; car.speed = 8; car.yawRate = 0; car.steer = 0;
    const y0 = car.yaw;
    for (let i = 0; i < 12; i++) Car.stepCar(car, { throttle: 0, brake: 0, steer: steerIn, hand: false }, dt, world, () => {});
    return car.yaw - y0;
  }
  const dL = yawAfter(1), dR = yawAfter(-1);
  check('steer موجب يزوّد yaw (شمال)', dL > 0.001, `dyaw=${dL.toFixed(3)}`);
  check('steer سالب يقلل yaw (يمين)', dR < -0.001, `dyaw=${dR.toFixed(3)}`);
}

/* 4) البودي: الهامش مش ٥ خبطات */
{
  check('MAXHP = 140', ECON.MAXHP === 140, String(ECON.MAXHP));
  let hits = 0, hp = ECON.MAXHP;
  while (hp > 0) { hp = Math.max(0, hp - 22); hits++; }
  check('البودي ١٤٠ يعني ٧ خبطات', hits === 7, `${hits} خبطة`);
}

/* 5) الأداء: منطق اللعبة مش العنق */
{
  const city = City.generate(5);
  const world = new Car.World(city); world.dyn = [];
  function mulberry(a){return function(){a|=0;a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
  const traffic = new Car.Traffic(city, 60, mulberry(8));
  const a = city.stops[10], b = city.stops[40];
  const car = Car.createCar(a.x, a.z, 0);
  const drv = new AP.Driver(city, world);
  const dt = 1 / 60, N = 3000;
  function tick() { world.dyn.length = 0; for (const t of traffic.cars) world.dyn.push({ x: t.x, z: t.z, r: 1.5, speed: t.speed, owner: t }); drv.setTarget(car, b); const inp = drv.drive(car, dt); Car.stepCar(car, inp, dt, world, () => {}); traffic.step(dt, car, true); }
  for (let i = 0; i < 300; i++) tick();
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) tick();
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / N;
  check('التِك أقل من ١ مللي', ms < 1, `${ms.toFixed(3)} ms/tick`);
}

console.log(fails ? `\n${fails} فحص فاشل` : '\nكل الفحوص نجحت');
process.exit(fails ? 1 : 0);
