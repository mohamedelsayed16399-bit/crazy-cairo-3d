/* مدينة كيت: بتبني ميش واحد لكل خلية (٦٤م) من مبانٍ حقيقية + حاجات كايرو،
   والباقي بيتقصّ بالمسافة زي المدينة القديمة. */
(function (g) {
  'use strict';
  var MODELS = ['building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-f',
    'low-detail-building-a', 'low-detail-building-b', 'low-detail-building-c'];
  var WARM = [[0.94, 0.82, 0.63], [0.89, 0.75, 0.59], [0.85, 0.70, 0.56], [0.83, 0.77, 0.68],
    [0.91, 0.72, 0.57], [0.97, 0.86, 0.71], [0.80, 0.78, 0.75], [0.88, 0.76, 0.65]];

  function pushKit(mb, kit, px, py, pz, sx, sy, sz, col) {
    var P = kit.P, N = kit.N, T = kit.T, I = kit.I;
    var base = mb.v, i;
    for (i = 0; i < kit.v; i++) {
      var x = P[i * 3] * sx + px, y = P[i * 3 + 1] * sy + py, z = P[i * 3 + 2] * sz + pz;
      var nx = N[i * 3] / (sx || 1), ny = N[i * 3 + 1] / (sy || 1), nz = N[i * 3 + 2] / (sz || 1);
      var l = Math.hypot(nx, ny, nz) || 1;
      mb.vtx(x, y, z, nx / l, ny / l, nz / l, T[i * 2], T[i * 2 + 1], col);
    }
    for (i = 0; i < I.length; i++) mb.i.push(base + I[i]);
  }

  function boxCol(mb, x, y, z, w, h, d, col) { mb.box(x, y, z, w, h, d, col); }

  /* مبنى واحد: موديل كيت بحجم البلوك + بلكونات وتكييفات وغسيل ودش */
  function oneBuilding(mb, mb2, kit, b, col, rnd, bk) {
    var bb = kit.bb;
    var w = b.x1 - b.x0, d = b.z1 - b.z0, h = b.h;
    var hw = bb[1] - bb[0], hh = bb[3] - bb[2], hd = bb[5] - bb[4];
    var cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    pushKit(mb, kit, cx, 0, cz, w / hw, h / hh, d / hd, col);
    /* الواجهات الأربعة: بلكونات على الدور الثاني وطالع */
    var floors = Math.max(1, Math.floor((h - 4) / 3.2));
    var sides = [[0, -1, b.x0, b.x1, b.z0], [0, 1, b.x0, b.x1, b.z1], [-1, 0, b.z0, b.z1, b.x0], [1, 0, b.z0, b.z1, b.x1]];
    for (var s = 0; s < 4; s++) {
      var ax = sides[s][0], az = sides[s][1], a0 = sides[s][2], a1 = sides[s][3], face = sides[s][4];
      var len = a1 - a0;
      if (len < 6) continue;
      for (var f = 0; f < floors; f++) {
        var y = 4.2 + f * 3.2;
        if (y + 1.2 > h - 0.5) break;
        if (rnd() > 0.55 * PQ) continue;
        var bw = Math.min(len * 0.4, 3.2);
        var t = a0 + bw / 2 + rnd() * Math.max(0.1, len - bw);
        var bx = ax !== 0 ? face - ax * 0.45 : t;
        var bz = az !== 0 ? face - az * 0.45 : t;
        var pw = ax !== 0 ? 0.9 : bw, pd = az !== 0 ? 0.9 : bw;
        boxCol(mb2, bx, y, bz, pw, 0.16, pd, [0.74, 0.68, 0.58]);
        boxCol(mb2, bx - ax * 0.42, y + 0.16, bz - az * 0.42,
          ax !== 0 ? 0.09 : bw, 0.82, az !== 0 ? 0.09 : bw, [0.38, 0.36, 0.33]);
        if (rnd() < 0.4) boxCol(mb2, bx - ax * 0.3, y + 0.2, bz - az * 0.3, 0.3, 0.42, 0.52, [0.62, 0.62, 0.60]);
        if (rnd() < 0.3) {
          var lc = [[0.95, 0.42, 0.38], [0.55, 0.70, 0.86], [0.97, 0.94, 0.86]][Math.floor(rnd() * 3)];
          boxCol(mb2, bx - ax * 0.28, y + 0.62, bz - az * 0.28, 0.05, 0.4, 0.34, lc);
        }
      }
    }
    /* ---------- شبابيك على كل الأوشة ----------
       موديلات الكيت بتحط الشبابيك على وش واحد، واللي بيبان من كرسي السواقة
       هو الجوانب. فبنحط شبابيك بنفسنا على الأربعة أوشة: زجاج غامق،
       وبعضم نوّر (أصفر دافي)، وتكييفات وغسيل على الجوانب. */
    var WIN = [0.20, 0.24, 0.28], WINLIT = [0.86, 0.72, 0.42];
    var sides2 = [[b.x0, -1, 0, b.z0, b.z1], [b.x1, 1, 0, b.z0, b.z1],
      [b.z0, 0, -1, b.x0, b.x1], [b.z1, 0, 1, b.x0, b.x1]];
    for (var w2 = 0; w2 < 4; w2++) {
      var sd = sides2[w2], fx = sd[0], fnx = sd[1], fnz = sd[2], a0w = sd[3], a1w = sd[4];
      var lenW = a1w - a0w;
      if (lenW < 4) continue;
      var cols = Math.max(1, Math.floor(lenW / 2.7));
      var fls = Math.max(1, Math.floor((h - 4.4) / 3.2));
      for (var fw = 0; fw < fls; fw++) {
        var yw = 4.4 + fw * 3.2;
        if (yw + 1.8 > h - 0.4) break;
        for (var cw = 0; cw < cols; cw++) {
          var aw = a0w + (cw + 0.5) * (lenW / cols);
          if (rnd() < 0.12) continue;
          var wx = fnx !== 0 ? fx + fnx * 0.07 : aw;
          var wz = fnz !== 0 ? fx + fnz * 0.07 : aw;
          var lit = rnd() < 0.18;
          boxCol(mb2, wx, yw + 0.75, wz,
            fnx !== 0 ? 0.10 : 1.05, 1.35, fnz !== 0 ? 0.10 : 1.05, lit ? WINLIT : WIN);
          /* تكييف جنب الشباك */
          if (rnd() < 0.34) {
            var ox2 = fnx !== 0 ? 0 : (rnd() < 0.5 ? -0.85 : 0.85);
            var oz2 = fnz !== 0 ? 0 : (rnd() < 0.5 ? -0.85 : 0.85);
            boxCol(mb2, wx + ox2, yw + 0.35, wz + oz2,
              fnx !== 0 ? 0.42 : 0.62, 0.42, fnz !== 0 ? 0.42 : 0.62, [0.70, 0.70, 0.67]);
          }
          /* غسيل معلّق على الجانب */
          if (rnd() < 0.10) {
            var lc2 = [[0.95, 0.42, 0.38], [0.55, 0.70, 0.86], [0.97, 0.94, 0.86]][Math.floor(rnd() * 3)];
            boxCol(mb2, wx, yw - 0.15, wz, fnx !== 0 ? 0.06 : 0.9, 0.5, fnz !== 0 ? 0.06 : 0.9, lc2);
          }
        }
      }
    }
    /* ---------- المحلات على الأرض ----------
       الوش اللي على الشارع هو اللي قريب من حدود البلوك. المحل = فاترينة
       زجاج غامق + لوحة ملوّنة + مظلة، كلها في ميش من غير خامة. */
    var SHOP = [[0.86, 0.30, 0.26], [0.24, 0.52, 0.48], [0.92, 0.72, 0.24],
      [0.30, 0.42, 0.62], [0.78, 0.44, 0.62], [0.36, 0.60, 0.32]];
    var faces = [[b.x0, b.z0, b.z1, -1, 0], [b.x1, b.z0, b.z1, 1, 0],
      [b.z0, b.x0, b.x1, 0, -1], [b.z1, b.x0, b.x1, 0, 1]];
    for (var fi = 0; fi < 4; fi++) {
      var f = faces[fi], along0 = f[1], along1 = f[2], nx2 = f[3], nz2 = f[4];
      var fixed = f[0];
      /* على الشارع لو الوش قريب من حدود البلوك */
      /* المحلات على الأوشة الأربعة: الوش اللي جوّه البلوك مش بيتشاف،
         والوش اللي على الشارع هو اللي بيفرق — وده بيضمن إن كل مبنى
         عنده محل على الأرض مهما كان مرجوع لجوه. */
      if (b.h < 6.5) continue;
      var len2 = along1 - along0;
      if (len2 < 4) continue;
      var nShops = Math.max(1, Math.floor(len2 / 5.5));
      for (var s2 = 0; s2 < nShops; s2++) {
        var w2 = len2 / nShops - 0.5;
        var c2 = along0 + (s2 + 0.5) * (len2 / nShops);
        var px2 = nx2 !== 0 ? fixed + nx2 * 0.10 : c2;
        var pz2 = nz2 !== 0 ? fixed + nz2 * 0.10 : c2;
        var sx2 = nx2 !== 0 ? 0.16 : w2, sz2 = nz2 !== 0 ? 0.16 : w2;
        var cc = SHOP[Math.floor(rnd() * SHOP.length)];
        /* فاترينة */
        boxCol(mb2, px2, 1.25, pz2, sx2, 2.5, sz2, [0.22, 0.26, 0.30]);
        /* لوحة فوقها */
        boxCol(mb2, px2 + nx2 * 0.06, 3.25, pz2 + nz2 * 0.06,
          nx2 !== 0 ? 0.22 : w2, 1.0, nz2 !== 0 ? 0.22 : w2, cc);
        /* مظلة مايلة */
        if (rnd() < 0.72) boxCol(mb2, px2 + nx2 * 0.55, 2.72, pz2 + nz2 * 0.55,
          nx2 !== 0 ? 1.2 : w2 * 0.92, 0.12, nz2 !== 0 ? 1.2 : w2 * 0.92,
          [cc[0] * 0.72, cc[1] * 0.72, cc[2] * 0.72]);
      }
    }
    /* دش على السطح */
    if (rnd() < 0.6) {
      boxCol(mb2, cx + (rnd() - 0.5) * w * 0.6, h + 0.1, cz + (rnd() - 0.5) * d * 0.6, 0.12, 1.0, 0.12, [0.35, 0.34, 0.33]);
      boxCol(mb2, cx + (rnd() - 0.5) * w * 0.6, h + 1.0, cz + (rnd() - 0.5) * d * 0.6, 0.14, 0.8, 0.8, [0.72, 0.72, 0.70]);
    }
  }

  /* البلوك اللي فيه المبنى — عشان نعرف الوش اللي على الشارع */
  function blkOf(b) {
    var best = null, bd = 1e9;
    var B = blkOf.cache || (blkOf.cache = []);
    for (var i = 0; i < B.length; i++) {
      var k = B[i];
      if (b.x0 >= k.x0 - 0.5 && b.x1 <= k.x1 + 0.5 && b.z0 >= k.z0 - 0.5 && b.z1 <= k.z1 + 0.5) {
        var d = (k.x1 - k.x0) * (k.z1 - k.z0);
        if (d < bd) { bd = d; best = k; }
      }
    }
    return best || { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 };
  }

  /* كثافة التفاصيل: التفاصيل لوحدها كانت ٦٧٥ ألف مثلث مقابل ٣٢٨ ألف للمباني.
     ?propq=0.55 بيسيب ٥٥٪ من البيوت مزوّقة والباقي نضيف. */
  function propQ() {
    var q = 1;
    try {
      var m = /[?&]propq=([0-9.]+)/.exec((g.location && g.location.search) || '');
      if (m) q = Math.max(0.05, Math.min(1, parseFloat(m[1])));
    } catch (e) { }
    return q;
  }
  function build(R, tex, city) {
    var PQ = propQ();
    blkOf.cache = city.blocks;
    var gl = R.gl;
    var CELL = 64;
    var n = Math.ceil(city.size / CELL);
    var cells = [];
    var rndS = 12345;
    function rnd() { rndS = (rndS * 1103515245 + 12345) & 0x7fffffff; return rndS / 0x7fffffff; }
    var i, j;
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
      cells.push({ i: i, j: j, cx: (i + 0.5) * CELL, cz: (j + 0.5) * CELL, mb: new g.CE.MB(), mb2: new g.CE.MB() });
    }
    function cellAt(x, z) {
      var ci = Math.max(0, Math.min(n - 1, Math.floor(x / CELL)));
      var cj = Math.max(0, Math.min(n - 1, Math.floor(z / CELL)));
      return cells[cj * n + ci];
    }
    var cache = {};
    for (var bi = 0; bi < city.buildings.length; bi++) {
      var b = city.buildings[bi];
      var name = MODELS[bi % MODELS.length];
      var kit = cache[name] || (cache[name] = g.CE.KITS[name]);
      var cell = cellAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
      oneBuilding(cell.mb, cell.mb2, kit, b, WARM[bi % WARM.length], rnd, blkOf(b));
    }
    /* رصيف وكيرب حوالين كل بلوك */
    /* الرصيف 5 متر كان بيخلي الشارع ميدان. شوارع وسط البلد الضيقة رصيفها 2.6 */
    var WALK = Math.min(2.6, city.walk || 5), RW = city.roadW || 14;
    if (!g.__NOPAV) for (var bl = 0; bl < city.blocks.length; bl++) {
      var bk = city.blocks[bl];
      var cellB = cellAt((bk.x0 + bk.x1) / 2, (bk.z0 + bk.z1) / 2);
      var m2 = cellB.mb2;
      var PAV = [0.70, 0.66, 0.57], KERB = [0.60, 0.57, 0.51];
      /* شريط رصيف جوّه حدود البلوك */
      m2.box((bk.x0 + bk.x1) / 2, 0.16, bk.z0 + WALK / 2, bk.x1 - bk.x0, 0.08, WALK, PAV);
      m2.box((bk.x0 + bk.x1) / 2, 0.16, bk.z1 - WALK / 2, bk.x1 - bk.x0, 0.08, WALK, PAV);
      m2.box(bk.x0 + WALK / 2, 0.16, (bk.z0 + bk.z1) / 2, WALK, 0.08, bk.z1 - bk.z0 - WALK * 2, PAV);
      m2.box(bk.x1 - WALK / 2, 0.16, (bk.z0 + bk.z1) / 2, WALK, 0.08, bk.z1 - bk.z0 - WALK * 2, PAV);
      /* كيرب على الحرف */
      m2.box((bk.x0 + bk.x1) / 2, 0.10, bk.z0 + 0.15, bk.x1 - bk.x0, 0.20, 0.30, KERB);
      m2.box((bk.x0 + bk.x1) / 2, 0.10, bk.z1 - 0.15, bk.x1 - bk.x0, 0.20, 0.30, KERB);
      m2.box(bk.x0 + 0.15, 0.10, (bk.z0 + bk.z1) / 2, 0.30, 0.20, bk.z1 - bk.z0, KERB);
      m2.box(bk.x1 - 0.15, 0.10, (bk.z0 + bk.z1) / 2, 0.30, 0.20, bk.z1 - bk.z0, KERB);
    }

    /* ---------- حاجات على الأسفلت ----------
       التصلّيحات والحفر وفتحات الصرف: مربعات غامقة/فاتحة على y=0.03
       في الأماكن اللي برّه البلوكات (يعني في الشارع نفسه). */
    var PATCH = [[0.29, 0.28, 0.26], [0.24, 0.23, 0.22], [0.33, 0.31, 0.28]];
    function inBlock(x, z) {
      for (var q = 0; q < city.blocks.length; q++) {
        var k = city.blocks[q];
        if (x > k.x0 + 0.4 && x < k.x1 - 0.4 && z > k.z0 + 0.4 && z < k.z1 - 0.4) return true;
      }
      return false;
    }
    for (var ci2 = 0; ci2 < cells.length; ci2++) {
      var cc2 = cells[ci2], m2b = cc2.mb2;
      for (var ox = -28; ox <= 28; ox += 9) for (var oz = -28; oz <= 28; oz += 9) {
        var px3 = cc2.cx + ox + (rnd() - 0.5) * 5, pz3 = cc2.cz + oz + (rnd() - 0.5) * 5;
        if (inBlock(px3, pz3)) continue;
        var roll = rnd();
        if (roll < 0.22) {
          /* تصلّيح */
          var pw2 = 2.2 + rnd() * 3.4, pd2 = 1.8 + rnd() * 3.0;
          var pc = PATCH[Math.floor(rnd() * PATCH.length)];
          for (var pr = 0; pr < 3; pr++) {
            var jx = (rnd() - 0.5) * pw2 * 0.55, jz = (rnd() - 0.5) * pd2 * 0.55;
            var jw = pw2 * (0.5 + rnd() * 0.5), jd = pd2 * (0.5 + rnd() * 0.5);
            var cc2 = [pc[0] * (0.92 + rnd() * 0.16), pc[1] * (0.92 + rnd() * 0.16), pc[2] * (0.92 + rnd() * 0.16)];
            m2b.quad([px3 + jx - jw / 2, 0.03 + pr * 0.002, pz3 + jz + jd / 2],
              [px3 + jx + jw / 2, 0.03 + pr * 0.002, pz3 + jz + jd / 2],
              [px3 + jx + jw / 2, 0.03 + pr * 0.002, pz3 + jz - jd / 2],
              [px3 + jx - jw / 2, 0.03 + pr * 0.002, pz3 + jz - jd / 2],
              0, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], cc2);
          }
        } else if (roll < 0.36) {
          /* غطاء صرف */
          var r2 = 0.55 + rnd() * 0.2;
          m2b.quad([px3 - r2, 0.12, pz3 + r2], [px3 + r2, 0.12, pz3 + r2],
            [px3 + r2, 0.12, pz3 - r2], [px3 - r2, 0.12, pz3 - r2],
            0, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], [0.24, 0.24, 0.23]);
        } else if (roll < 0.46) {
          /* حفرة */
          var hw2 = 0.5 + rnd() * 0.7;
          m2b.quad([px3 - hw2, 0.04, pz3 + hw2 * 0.8], [px3 + hw2, 0.04, pz3 + hw2 * 0.8],
            [px3 + hw2, 0.04, pz3 - hw2 * 0.8], [px3 - hw2, 0.04, pz3 - hw2 * 0.8],
            0, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], [0.13, 0.12, 0.11]);
        }
      }
    }
    /* ---------- علامات الأسفلت ----------
       دهان باهت في نص الشارع، معابر عند التقاطعات، ومطبات. الشارع كان
       مساحة رمادية فاضية: الشكل هو اللي بيقوله إنه طريق. */
    var PAINT = [0.62, 0.60, 0.54], PAINT2 = [0.68, 0.66, 0.60];
    var P = city.pitch, RW = city.roadW, HALF = RW / 2;
    function paint(x, z, w, d, col, y) {
      var cE = cellAt(Math.max(0, Math.min(city.size - 1, x)), Math.max(0, Math.min(city.size - 1, z)));
      cE.mb2.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2],
        [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2],
        0, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], col);
    }
    for (var kk = 0; kk <= city.nb; kk++) {
      var rc = kk * P;
      if (rc < 2 || rc > city.size - 2) continue;
      /* خط متقطّع في نص الشارع الأفقي والرأسي */
      for (var s4 = 6; s4 < city.size - 6; s4 += 9) {
        paint(rc, s4, 0.16, 3.0, PAINT, 0.045);
        paint(s4, rc, 3.0, 0.16, PAINT, 0.045);
      }
      /* معبر مشاة عند كل تقاطع */
      for (var jj = 0; jj <= city.nb; jj++) {
        var ic = jj * P;
        if (ic < 6 || ic > city.size - 6) continue;
        for (var b2 = 0; b2 < 7; b2++) {
          var off = -HALF + 1.6 + b2 * 1.55;
          paint(rc + off, ic + HALF * 0.62, 0.62, 3.4, PAINT2, 0.12);
          paint(rc + HALF * 0.62, ic + off, 3.4, 0.62, PAINT2, 0.12);
        }
      }
      /* مطبات على فترات */
      for (var s5 = 24; s5 < city.size - 24; s5 += 62) {
        if (rnd() < 0.45) continue;
        var cE2 = cellAt(Math.max(0, Math.min(city.size - 1, rc)), Math.max(0, Math.min(city.size - 1, s5)));
        cE2.mb2.box(rc, 0.06, s5, RW - 2.4, 0.12, 2.4, [0.34, 0.32, 0.29]);
        cE2.mb2.box(rc, 0.13, s5, RW - 2.4, 0.03, 0.30, [0.66, 0.62, 0.52]);
      }
    }

    /* ---------- نخل 3D ---------- */
    function palm(mb2, px4, pz4, rr) {
      var h4 = 4.6 + rr * 3.4, seg = 6, lean = (rr - 0.5) * 1.4;
      for (var g3 = 0; g3 < seg; g3++) {
        var y4 = g3 * (h4 / seg) + (h4 / seg) / 2;
        var lx4 = lean * (g3 / seg) * (g3 / seg);
        mb2.box(px4 + lx4, y4, pz4, 0.36 - g3 * 0.028, h4 / seg, 0.36 - g3 * 0.028,
          [0.40 + g3 * 0.012, 0.34 + g3 * 0.010, 0.26 + g3 * 0.008]);
      }
      var cx4 = px4 + lean, cy4 = h4, cz4 = pz4;
      for (var a4 = 0; a4 < 8; a4++) {
        var ang4 = a4 * (Math.PI / 4) + rr * 0.7;
        var L4 = 2.1 + rr * 1.0, drop4 = 0.85 + rr * 0.5, wd4 = 0.46;
        var dx4 = Math.cos(ang4), dz4 = Math.sin(ang4);
        var ox4 = -dz4 * wd4, oz4 = dx4 * wd4;
        var g4 = [0.20 + rr * 0.06, 0.38 + rr * 0.10, 0.18 + rr * 0.05];
        var tx4 = cx4 + dx4 * L4, tz4 = cz4 + dz4 * L4, ty4 = cy4 - drop4;
        mb2.quad([cx4 - ox4, cy4 + 0.1, cz4 - oz4], [cx4 + ox4, cy4 + 0.1, cz4 + oz4],
          [tx4 + ox4 * 0.35, ty4, tz4 + oz4 * 0.35], [tx4 - ox4 * 0.35, ty4, tz4 - oz4 * 0.35],
          0, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], g4);
        mb2.quad([tx4 - ox4 * 0.35, ty4, tz4 - oz4 * 0.35], [tx4 + ox4 * 0.35, ty4, tz4 + oz4 * 0.35],
          [cx4 + ox4, cy4 + 0.1, cz4 + oz4], [cx4 - ox4, cy4 + 0.1, cz4 - oz4],
          0, -1, 0, [0, 0, 1, 0, 1, 1, 0, 1], g4);
      }
    }
    for (var bi4 = 0; bi4 < city.blocks.length; bi4++) {
      var bk4 = city.blocks[bi4];
      for (var sx4 = bk4.x0 + 3; sx4 < bk4.x1 - 3; sx4 += 15) {
        if (rnd() < 1 - 0.45 * PQ) continue;
        var cz5 = bk4.z0 + 1.3;
        palm(cellAt(Math.max(0, Math.min(city.size - 1, sx4)), Math.max(0, Math.min(city.size - 1, cz5))).mb2, sx4, cz5, rnd());
      }
      for (var sz4 = bk4.z0 + 3; sz4 < bk4.z1 - 3; sz4 += 15) {
        if (rnd() < 1 - 0.45 * PQ) continue;
        var cx5 = bk4.x0 + 1.3;
        palm(cellAt(Math.max(0, Math.min(city.size - 1, cx5)), Math.max(0, Math.min(city.size - 1, sz4))).mb2, cx5, sz4, rnd());
      }
    }

    /* ---------- دعائم الشارع: أعمدة نور وإشارات وصناديق وحواجز ---------- */
    (function streetProps() {
      var POLE = [0.42, 0.44, 0.46], LAMP = [2.1, 1.62, 0.88];
      function lamp(x, z, dx, dz) {
        var m = cellAt(Math.max(0, Math.min(city.size - 1, x)),
                       Math.max(0, Math.min(city.size - 1, z))).mb2;
        m.box(x, 0, z, 0.34, 0.5, 0.34, [0.42, 0.40, 0.37]);
        m.box(x, 0.4, z, 0.15, 5.4, 0.15, POLE);
        m.box(x + dx * 0.85, 5.72, z + dz * 0.85,
              dx ? 1.85 : 0.14, 0.13, dz ? 1.85 : 0.14, POLE);
        m.box(x + dx * 1.7, 5.48, z + dz * 1.7, 0.78, 0.24, 0.42, LAMP);
        m.box(x + dx * 1.7, 5.72, z + dz * 1.7, 0.70, 0.08, 0.42, POLE);
      }
      for (var lk = 0; lk <= city.nb; lk++) {
        var lrc = lk * city.pitch;
        if (lrc < 4 || lrc > city.size - 4) continue;
        for (var ls = 18, li = 0; ls < city.size - 10; ls += 26, li++) {
          var side = li % 2 ? 1 : -1;
          lamp(lrc + side * (RW / 2 + 1.15), ls, -side, 0);
          lamp(ls, lrc - side * (RW / 2 + 1.15), 0, side);
        }
      }
      /* إشارة مرور عند كل تقاطع */
      for (var ti = 0; ti <= city.nb; ti++) for (var tj = 0; tj <= city.nb; tj++) {
        var tx = ti * city.pitch, tz = tj * city.pitch;
        if (tx < 8 || tz < 8 || tx > city.size - 8 || tz > city.size - 8) continue;
        var px = tx + RW / 2 + 1.2, pz = tz + RW / 2 + 1.2;
        var mm = cellAt(px, pz).mb2;
        mm.box(px, 0, pz, 0.16, 3.6, 0.16, POLE);
        mm.box(px, 2.55, pz, 0.42, 1.15, 0.34, [0.12, 0.12, 0.13]);
        mm.box(px - 0.24, 3.38, pz, 0.08, 0.24, 0.24, [1.7, 0.22, 0.16]);
        mm.box(px - 0.24, 3.02, pz, 0.08, 0.24, 0.24, [1.7, 1.15, 0.25]);
        mm.box(px - 0.24, 2.66, pz, 0.08, 0.24, 0.24, [0.30, 1.55, 0.55]);
      }
      /* صناديق زبالة وكراسي قهوة وحواجز على الأرصفة */
      for (var bi5 = 0; bi5 < city.blocks.length; bi5++) {
        var bk5 = city.blocks[bi5];
        for (var ex = bk5.x0 + 4; ex < bk5.x1 - 3; ex += 13) {
          if (rnd() < 0.45) continue;
          var ez = bk5.z0 + 1.15, em = cellAt(ex, ez).mb2, roll5 = rnd();
          if (roll5 < 0.4) {          /* صندوق */
            em.box(ex, 0.18, ez, 0.62, 0.85, 0.62, [0.22, 0.42, 0.30]);
            em.box(ex, 1.03, ez, 0.70, 0.10, 0.70, [0.16, 0.32, 0.23]);
          } else if (roll5 < 0.72) { /* كراسي وترابيزة قهوة + شمسية */
            em.box(ex, 0.68, ez, 0.85, 0.07, 0.85, [0.86, 0.84, 0.80]);
            em.box(ex, 0.18, ez, 0.10, 0.52, 0.10, POLE);
            em.box(ex - 0.75, 0.18, ez, 0.42, 0.45, 0.42, [0.62, 0.44, 0.28]);
            em.box(ex + 0.75, 0.18, ez, 0.42, 0.45, 0.42, [0.62, 0.44, 0.28]);
            em.box(ex, 0.7, ez, 0.09, 1.7, 0.09, POLE);
            em.box(ex, 2.32, ez, 2.3, 0.10, 2.3, [0.80, 0.34, 0.26]);
            em.box(ex, 2.42, ez, 1.5, 0.10, 1.5, [0.88, 0.42, 0.32]);
          } else {                    /* حواجز رصيف */
            for (var bo = -1; bo <= 1; bo++)
              em.box(ex + bo * 1.5, 0.18, ez - 0.55, 0.22, 0.72, 0.22, [0.78, 0.76, 0.70]);
          }
        }
      }
    })();

    /* ميش لكل خلية */
    var out = [];
    for (var k = 0; k < cells.length; k++) {
      var c = cells[k];
      if (!c.mb.v && !c.mb2.v) continue;
      /* ظل الخلية بيتطبخ مرة واحدة عند التحميل: نفس هندسة المباني مسطّحة على
         الأرض بمصفوفة الشمس الثابتة (x-0.488y, z-0.337y). الشمس والمدينة مش
         بيتحركوا، فمفيش سبب نعيد رسم كل المباني كل فريم عشان ظلها. */
      out.push({ mesh: g.CE.meshOf(gl, c.mb), mesh2: c.mb2.v ? g.CE.meshOf(gl, c.mb2) : null,
        meshS: shadowMesh(gl, c.mb), cx: c.cx, cz: c.cz, r: CELL * 0.75 });
    }
    return { cells: out, tex: tex };
  }

  /* ميش عربية من الكيت (للاعب والزحمة) */
  function carMesh(gl, name) {
    var kit = g.CE.KITS[name], mb = new g.CE.MB();
    pushKit(mb, kit, 0, 0, 0, 1, 1, 1, [1, 1, 1]);
    return g.CE.meshOf(gl, mb);
  }
  function mergeMB(dst, src) {
    if (!src || !src.v) return;
    var base = dst.v, i;
    for (i = 0; i < src.p.length; i++) dst.p.push(src.p[i]);
    for (i = 0; i < src.n.length; i++) dst.n.push(src.n[i]);
    for (i = 0; i < src.uv.length; i++) dst.uv.push(src.uv[i]);
    for (i = 0; i < src.c.length; i++) dst.c.push(src.c[i]);
    for (i = 0; i < src.i.length; i++) dst.i.push(src.i[i] + base);
    dst.v += src.v;
  }
  function shadowMesh(gl, mb) {
    if (!mb || !mb.v) return null;
    var s = new g.CE.MB(), i;
    var ax = 0.42 / 0.86, az = 0.29 / 0.86;
    for (i = 0; i < mb.v; i++) {
      var x = mb.p[i * 3], y = mb.p[i * 3 + 1], z = mb.p[i * 3 + 2];
      s.vtx(x - ax * y, 0.02, z - az * y, 0, 1, 0, 0, 0, [1, 1, 1]);
    }
    for (i = 0; i < mb.i.length; i++) s.i.push(mb.i[i]);
    return s.v ? g.CE.meshOf(gl, s) : null;
  }

  g.CEKitCity = { build: build, carMesh: carMesh };
})(window);
