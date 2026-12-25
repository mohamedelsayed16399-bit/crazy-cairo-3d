# Visual upgrade patch for crazy-cairo-3d (idempotent-ish: asserts anchors, run once on pristine copy)
import os, sys
ROOT = os.path.expanduser("~/workspace/games-visual-upgrade/crazy-cairo-3d")
def patch(fname, pairs):
    p = os.path.join(ROOT, fname); s = open(p, encoding="utf-8").read()
    for old, new, cnt in pairs:
        if new in s and new != old: continue  # already applied
        n = s.count(old)
        assert n == cnt, f"{fname}: anchor count {n}!={cnt}: {old[:90]!r}"
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s); print(fname, "patched", len(pairs))

# one-shot on pristine copy: if upgrade already present, do nothing
_v2=open(os.path.join(ROOT,"v2.js"),encoding="utf-8").read()
_kc=open(os.path.join(ROOT,"kitcity.js"),encoding="utf-8").read()
if "pass3D" in _v2 and "alpha: 0.30" in _v2 and _kc.count("streetProps")==1 and "ls += 26" in _kc:
    print("already upgraded; nothing to do"); sys.exit(0)
HELPERS = r'''
  /* ---------- ترقية بصرية: إهليلجيات وأطراف مفصلية (لغة أصداء الموتى) ---------- */
  var taxiGlassMesh = null;
  function addEll(mb, cx, cy, cz, rx, ry, rz, col, seg, rings) {
    seg = seg || 9; rings = rings || 6;
    var base = mb.v, i, j;
    for (j = 0; j <= rings; j++) {
      var phi = j / rings * Math.PI, sp = Math.sin(phi), cp = Math.cos(phi);
      for (i = 0; i <= seg; i++) {
        var th = i / seg * Math.PI * 2, x = cx + rx * sp * Math.cos(th),
            y = cy + ry * cp, z = cz + rz * sp * Math.sin(th);
        var nx = (x - cx) / (rx * rx), ny = (y - cy) / (ry * ry), nz = (z - cz) / (rz * rz);
        var l = Math.hypot(nx, ny, nz) || 1;
        mb.vtx(x, y, z, nx / l, ny / l, nz / l, i / seg, j / rings, col);
      }
    }
    for (j = 0; j < rings; j++) for (i = 0; i < seg; i++) {
      var a = base + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
      mb.i.push(a, b, c, b, d, c);
    }
  }
  /* طرف مخروطي بين نقطتين + مفصل كروي عند الطرفين */
  function addLimb(mb, x0, y0, z0, x1, y1, z1, r0, r1, col) {
    var dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz) || 1;
    dx /= L; dy /= L; dz /= L;
    var ux = Math.abs(dy) < 0.9 ? -dz : 0, uy = 0, uz = Math.abs(dy) < 0.9 ? dx : 0;
    if (Math.abs(dy) >= 0.9) { ux = 1; uz = 0; }
    var ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uz /= ul;
    var vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    var seg = 7, base = mb.v, i, e;
    for (e = 0; e <= 1; e++) {
      var cx = e ? x1 : x0, cy = e ? y1 : y0, cz = e ? z1 : z0, r = e ? r1 : r0;
      for (i = 0; i <= seg; i++) {
        var th = i / seg * Math.PI * 2, co = Math.cos(th), si = Math.sin(th);
        var nx = ux * co + vx * si, ny = uy * co + vy * si, nz = uz * co + vz * si;
        mb.vtx(cx + nx * r, cy + ny * r, cz + nz * r, nx, ny, nz, i / seg, e, col);
      }
    }
    for (i = 0; i < seg; i++) {
      var a = base + i, b = a + 1, c = a + seg + 1, d = c + 1;
      mb.i.push(a, b, c, b, d, c);
    }
    addEll(mb, x0, y0, z0, r0, r0, r0, col, 7, 5);
    addEll(mb, x1, y1, z1, r1, r1, r1, col, 7, 5);
  }
  /* عجلة مفصلة: إطار + جنط + صرة + مسامير */
  function addWheel(mb, x, z, r, side) {
    addCyl(mb, x, r, z, r, r * 0.36, [0.05, 0.05, 0.06], [0.16, 0.16, 0.18], 14);
    addCyl(mb, x + side * r * 0.02, r, z, r * 0.58, r * 0.40, [0.52, 0.53, 0.56], [0.66, 0.67, 0.70], 12);
    addCyl(mb, x + side * r * 0.05, r, z, r * 0.20, r * 0.44, [0.30, 0.30, 0.33], [0.72, 0.73, 0.76], 8);
  }
'''
_done = "addEll" in open(os.path.join(ROOT,"v2.js"),encoding="utf-8").read()
if not _done: patch("v2.js", [
  # --- shader: fresnel rim + stronger spec, warmer wrap ---
  ("'float spec=pow(max(dot(n,H),0.0),28.0)*0.22;',",
   "'float spec=pow(max(dot(n,H),0.0),36.0)*0.30;float fres=pow(1.0-max(dot(n,V),0.0),3.0)*0.12;',", 1),
  ("'vec3 lit=base*(amb*0.74+vec3(1.0,0.90,0.74)*wrap*0.95)+vec3(1.0,0.90,0.76)*spec;',",
   "'vec3 lit=base*(amb*0.78+vec3(1.0,0.88,0.70)*wrap*1.02)+vec3(1.0,0.90,0.76)*spec+vec3(0.55,0.62,0.85)*fres;',", 1),
  # --- helpers before buildTaxi ---
  ("  function buildTaxi() {", HELPERS + "  function buildTaxi() {", 1),
])
print("stage1 ok")

# ---------- stage 2: traffic cars (fallback meshes) ----------
patch("v2.js", [
  # tuk wheels -> cylinders + driver + bench
  ("""      addBoxRot(mb, 0, 0.28, 0.95, 0.2, 0.52, 0.5, 0, dark);
      addBoxRot(mb, 0.56, 0.28, -0.6, 0.18, 0.5, 0.5, 0, dark);
      addBoxRot(mb, -0.56, 0.28, -0.6, 0.18, 0.5, 0.5, 0, dark);""",
   """      addWheel(mb, 0, 0.92, 0.27, 1); addWheel(mb, 0.56, -0.62, 0.29, 1); addWheel(mb, -0.56, -0.62, 0.29, -1);
      addBoxRot(mb, 0, 0.52, -0.62, 0.92, 0.10, 0.42, 0, [0.24, 0.16, 0.12]);
      addBoxRot(mb, 0, 0.62, -0.86, 0.92, 0.42, 0.10, 0, [0.24, 0.16, 0.12]);
      addEll(mb, 0, 1.24, 0.42, 0.13, 0.15, 0.13, [0.58, 0.42, 0.30], 8, 6);
      addEll(mb, 0, 1.33, 0.40, 0.135, 0.09, 0.135, [0.10, 0.09, 0.09], 8, 5);
      addPrism(mb, 0.72, 1.12, 0.21, 0.15, 0.17, 0.12, 0.42, [0.82, 0.80, 0.72], {});
      addLimb(mb, -0.20, 1.06, 0.46, -0.30, 0.88, 0.78, 0.05, 0.04, [0.58, 0.42, 0.30]);
      addLimb(mb, 0.20, 1.06, 0.46, 0.30, 0.88, 0.78, 0.05, 0.04, [0.58, 0.42, 0.30]);
      addBoxRot(mb, 0, 0.86, 0.82, 0.66, 0.05, 0.06, 0, dark);
      addBoxRot(mb, 0.60, 0.92, 0.86, 0.16, 0.10, 0.05, 0, dark);
      addBoxRot(mb, -0.60, 0.92, 0.86, 0.16, 0.10, 0.05, 0, dark);""", 1),
  # micro wheels + pillars/sign/door
  ("""      for (var w = 0; w < 4; w++) {
        var wx = w % 2 ? 0.94 : -0.94, wz = w < 2 ? 1.72 : -1.72;
        addBoxRot(mb, wx, 0.02, wz, 0.26, 0.66, 0.70, 0, tyre);
        addBoxRot(mb, wx + (w % 2 ? 0.02 : -0.02), 0.18, wz, 0.28, 0.30, 0.30, 0, hub);
      }""",
   """      for (var w = 0; w < 4; w++) addWheel(mb, w % 2 ? 0.94 : -0.94, w < 2 ? 1.72 : -1.72, 0.35, w % 2 ? 1 : -1);
      for (var pi2 = 0; pi2 < 5; pi2++) {
        var pz2 = -1.95 + pi2 * 0.98;
        addBoxRot(mb, 0.735, 1.50, pz2, 0.05, 0.62, 0.10, 0, mcol);
        addBoxRot(mb, -0.735, 1.50, pz2, 0.05, 0.62, 0.10, 0, mcol);
      }
      addBoxRot(mb, 0, 2.02, 2.30, 1.05, 0.30, 0.10, 0, [0.96, 0.93, 0.82]);
      addBoxRot(mb, 0, 2.10, 2.36, 0.80, 0.07, 0.03, 0, [0.16, 0.30, 0.55]);
      addBoxRot(mb, 1.02, 0.86, 0.55, 0.04, 0.05, 2.3, 0, dark);
      addBoxRot(mb, 1.02, 0.30, 1.55, 0.04, 1.05, 0.05, 0, dark);
      addBoxRot(mb, 1.04, 1.42, 2.42, 0.20, 0.26, 0.06, 0, dark);
      addBoxRot(mb, -1.04, 1.42, 2.42, 0.20, 0.26, 0.06, 0, dark);
      addBoxRot(mb, 0, 0.42, 2.70, 0.56, 0.17, 0.04, 0, [0.94, 0.94, 0.90]);""", 1),
  # truck wheels + ribs/mudflaps/exhaust
  ("      for (var w2 = 0; w2 < 4; w2++) addBoxRot(mb, w2 % 2 ? 1.0 : -1.0, 0, w2 < 2 ? 1.6 : -2.2, 0.3, 0.7, 0.7, 0, dark);",
   """      for (var w2 = 0; w2 < 4; w2++) addWheel(mb, w2 % 2 ? 1.0 : -1.0, w2 < 2 ? 1.6 : -2.2, 0.38, w2 % 2 ? 1 : -1);
      for (var rb = 0; rb < 6; rb++) {
        var rz2 = -3.05 + rb * 0.62;
        addBoxRot(mb, 1.085, 0.62, rz2, 0.04, 1.80, 0.09, 0, [0.76, 0.74, 0.70]);
        addBoxRot(mb, -1.085, 0.62, rz2, 0.04, 1.80, 0.09, 0, [0.76, 0.74, 0.70]);
      }
      addBoxRot(mb, 0.98, 0.02, -2.72, 0.34, 0.42, 0.05, 0, dark);
      addBoxRot(mb, -0.98, 0.02, -2.72, 0.34, 0.42, 0.05, 0, dark);
      addLimb(mb, 0.92, 0.30, 0.55, 0.92, 0.30, -3.15, 0.055, 0.055, [0.42, 0.42, 0.45]);
      addBoxRot(mb, 1.10, 1.30, 2.42, 0.20, 0.30, 0.06, 0, dark);
      addBoxRot(mb, -1.10, 1.30, 2.42, 0.20, 0.30, 0.06, 0, dark);
      addBoxRot(mb, 0, 0.40, -3.36, 0.58, 0.18, 0.04, 0, [0.94, 0.94, 0.90]);""", 1),
  # sedan: prism cabin, cyl wheels, mirrors/handles/plate/grille/trim
  ("""      addBoxRot(mb, 0, 0.32, 0, 1.85, 0.72, 4.3, 0, col);
      addBoxRot(mb, 0, 1.02, -0.1, 1.44, 0.62, 2.2, 0, glass, { top: col });""",
   """      addPrism(mb, 0.30, 1.04, 0.90, 2.14, 0.93, 2.16, 0, col, { top: col });
      addPrism(mb, 1.02, 1.64, 0.80, 1.24, 0.66, 0.88, -0.12, glass, { top: col, front: glass2, back: glass2 });""", 1),
  ("      for (var w3 = 0; w3 < 4; w3++) addBoxRot(mb, w3 % 2 ? 0.88 : -0.88, 0, w3 < 2 ? 1.35 : -1.35, 0.22, 0.6, 0.6, 0, dark);",
   """      for (var w3 = 0; w3 < 4; w3++) addWheel(mb, w3 % 2 ? 0.88 : -0.88, w3 < 2 ? 1.35 : -1.35, 0.34, w3 % 2 ? 1 : -1);
      addBoxRot(mb, 0.99, 1.06, 0.86, 0.20, 0.13, 0.09, 0, dark);
      addBoxRot(mb, -0.99, 1.06, 0.86, 0.20, 0.13, 0.09, 0, dark);
      addBoxRot(mb, 0.945, 0.88, 0.42, 0.03, 0.05, 0.30, 0, chrome0);
      addBoxRot(mb, -0.945, 0.88, 0.42, 0.03, 0.05, 0.30, 0, chrome0);
      addBoxRot(mb, 0.945, 0.88, -0.72, 0.03, 0.05, 0.30, 0, chrome0);
      addBoxRot(mb, -0.945, 0.88, -0.72, 0.03, 0.05, 0.30, 0, chrome0);
      addBoxRot(mb, 0.935, 0.48, 0.05, 0.02, 0.52, 0.035, 0, dark);
      addBoxRot(mb, -0.935, 0.48, 0.05, 0.02, 0.52, 0.035, 0, dark);
      addBoxRot(mb, 0, 0.66, 2.16, 0.92, 0.20, 0.06, 0, dark);
      addBoxRot(mb, 0, 0.44, 2.20, 0.54, 0.16, 0.04, 0, [0.94, 0.94, 0.90]);
      addBoxRot(mb, 0, 0.48, -2.20, 0.54, 0.16, 0.04, 0, [0.94, 0.94, 0.90]);
      addLimb(mb, 0.62, 0.16, -2.05, 0.62, 0.16, -2.34, 0.045, 0.045, chrome0);""", 1),
  ("var glass = [0.13, 0.16, 0.21], glass2 = [0.08, 0.10, 0.13], glassD = [0.055, 0.07, 0.095], dark = [0.1, 0.1, 0.11], tyre = [0.045, 0.045, 0.055], hub = [0.46, 0.47, 0.50], light = [1, 0.95, 0.7], red = [0.85, 0.12, 0.1];",
   "var glass = [0.16, 0.20, 0.26], glass2 = [0.24, 0.31, 0.40], glassD = [0.055, 0.07, 0.095], dark = [0.1, 0.1, 0.11], tyre = [0.045, 0.045, 0.055], hub = [0.46, 0.47, 0.50], light = [1, 0.95, 0.7], red = [0.85, 0.12, 0.1], chrome0 = [0.72, 0.73, 0.76];", 1),
])
print("stage2 ok")

# ---------- stage 3: taxi interior + driver + translucent glass ----------
patch("v2.js", [
  ("  function buildTaxi() {\n    var mb = new MB();",
   "  function buildTaxi() {\n    var mb = new MB(), gmb = new MB();", 1),
  ("""    /* كابينة مايلة (إزاز) + سطج */
    addPrism(mb, 0.94, 1.68, 0.85, 1.48, 0.70, 1.00, -0.22, glass, { top: yellow, front: glass2, back: glass2 });""",
   """    /* كابينة مايلة: الإزاز بقى طبقة شفافة لوحده، وجوّه صالون وسواق */
    addPrism(gmb, 0.94, 1.68, 0.85, 1.48, 0.70, 1.00, -0.22,
      [0.42, 0.54, 0.66], { top: false, front: [0.58, 0.70, 0.82], back: [0.50, 0.62, 0.74] });
    (function interior() {
      var seat = [0.16, 0.30, 0.34], seatD = [0.11, 0.21, 0.24], dash = [0.13, 0.13, 0.15];
      addBoxRot(mb, 0, 0.92, 1.02, 1.58, 0.24, 0.42, 0, dash);
      addBoxRot(mb, 0, 1.14, 0.96, 1.58, 0.05, 0.30, 0, [0.20, 0.20, 0.22]);
      addBoxRot(mb, 0.42, 1.18, 0.92, 0.34, 0.10, 0.20, 0, [0.90, 0.88, 0.82]); /* علبة مناديل */
      addBoxRot(mb, 0, 1.52, 0.86, 0.46, 0.13, 0.04, 0, dash);                  /* مراية صالون */
      addLimb(mb, 0, 1.52, 0.86, 0.02, 1.34, 0.86, 0.012, 0.012, dash);
      addEll(mb, 0.02, 1.29, 0.86, 0.045, 0.07, 0.045, [0.85, 0.25, 0.30], 7, 5); /* تعليقة */
      [-0.40, 0.40].forEach(function (sx) {
        addBoxRot(mb, sx, 0.62, 0.18, 0.58, 0.16, 0.55, 0, seat);
        addBoxRot(mb, sx, 0.74, -0.12, 0.58, 0.62, 0.14, 0, seatD);
        addBoxRot(mb, sx, 1.38, -0.14, 0.34, 0.20, 0.12, 0, seatD);
      });
      addBoxRot(mb, 0, 0.62, -0.95, 1.45, 0.16, 0.52, 0, seat);
      addBoxRot(mb, 0, 0.74, -1.26, 1.45, 0.60, 0.14, 0, seatD);
      /* طارة الدركسيون: حلقة من قطع صغيرة + عمود */
      var wx = -0.40, wy = 1.14, wz = 0.72;
      addLimb(mb, wx, wy - 0.04, wz + 0.24, wx, wy, wz, 0.035, 0.035, dash);
      for (var wi = 0; wi < 12; wi++) {
        var a0 = wi / 12 * Math.PI * 2, a1 = (wi + 1) / 12 * Math.PI * 2;
        addLimb(mb, wx + Math.cos(a0) * 0.21, wy + Math.sin(a0) * 0.21, wz,
                    wx + Math.cos(a1) * 0.21, wy + Math.sin(a1) * 0.21, wz, 0.028, 0.028, dash);
      }
      addLimb(mb, wx - 0.20, wy, wz, wx + 0.20, wy, wz, 0.022, 0.022, dash);
      addEll(mb, wx, wy, wz, 0.07, 0.07, 0.05, dash, 8, 5);
      /* السواق: جذع ورأس ودراعين على الطارة ورجلين */
      var skin = [0.60, 0.44, 0.31], shirt = [0.88, 0.86, 0.78], hair = [0.09, 0.08, 0.08];
      addEll(mb, -0.40, 1.02, 0.22, 0.235, 0.32, 0.165, shirt, 9, 6);
      addBoxRot(mb, -0.40, 0.70, 0.24, 0.42, 0.10, 0.30, 0, [0.22, 0.24, 0.32]);
      addEll(mb, -0.40, 1.46, 0.24, 0.125, 0.15, 0.13, skin, 9, 6);
      addEll(mb, -0.40, 1.545, 0.20, 0.13, 0.085, 0.135, hair, 9, 5);
      addEll(mb, -0.40, 1.44, 0.375, 0.035, 0.05, 0.035, skin, 6, 4);
      addBoxRot(mb, -0.40, 1.52, 0.40, 0.20, 0.03, 0.14, 0, [0.16, 0.30, 0.55]); /* كاب */
      addLimb(mb, -0.60, 1.24, 0.28, -0.66, 1.02, 0.52, 0.06, 0.05, shirt);
      addLimb(mb, -0.66, 1.02, 0.52, -0.59, 1.20, 0.72, 0.045, 0.04, skin);
      addLimb(mb, -0.20, 1.24, 0.28, -0.14, 1.02, 0.52, 0.06, 0.05, shirt);
      addLimb(mb, -0.14, 1.02, 0.52, -0.21, 1.20, 0.72, 0.045, 0.04, skin);
      addLimb(mb, -0.52, 0.74, 0.34, -0.54, 0.62, 0.78, 0.085, 0.07, [0.22, 0.24, 0.32]);
      addLimb(mb, -0.28, 0.74, 0.34, -0.26, 0.62, 0.78, 0.085, 0.07, [0.22, 0.24, 0.32]);
    })();""", 1),
  ("    addPrism(mb, 1.02, 1.56, 0.80, 0.30, 0.68, 0.18, -1.30, glass, { top: yellow, front: glass2, back: glass2 });",
   "    addPrism(gmb, 1.02, 1.56, 0.80, 0.30, 0.68, 0.18, -1.30, [0.42, 0.54, 0.66], { top: false, front: [0.58, 0.70, 0.82], back: [0.50, 0.62, 0.74] });", 1),
  # exterior extras + glass mesh export (anchor: last roof-sign stripe before return)
  ("""    addBoxRot(mb, 0, 1.76, -0.22, 0.60, 0.03, 0.26, 0, [0.30, 0.30, 0.32]);
    return CE.meshOf(R.gl, mb);""",
   """    addBoxRot(mb, 0, 1.76, -0.22, 0.60, 0.03, 0.26, 0, [0.30, 0.30, 0.32]);
    /* تفاصيل برّه: مقابض، مسّاحات، شكمان، أريال، حروف يافطة السطح */
    [1, -1].forEach(function (s) {
      addBoxRot(mb, s * 0.945, 0.86, 0.62, 0.03, 0.05, 0.30, 0, chrome);
      addBoxRot(mb, s * 0.945, 0.86, -0.68, 0.03, 0.05, 0.30, 0, chrome);
      addBoxRot(mb, s * 0.945, 0.66, 1.02, 0.03, 0.09, 0.16, 0, amber);
      addBoxRot(mb, s * 0.90, 0.02, -1.95, 0.30, 0.34, 0.05, 0, black);
    });
    addLimb(mb, -0.34, 1.02, 1.30, -0.10, 1.30, 1.06, 0.018, 0.014, black);
    addLimb(mb, 0.30, 1.02, 1.30, 0.54, 1.30, 1.06, 0.018, 0.014, black);
    addLimb(mb, 0.64, 0.18, -2.02, 0.64, 0.18, -2.36, 0.05, 0.05, chrome);
    addLimb(mb, -0.84, 0.98, -1.92, -0.88, 1.78, -2.02, 0.012, 0.006, black);
    addEll(mb, -0.88, 1.80, -2.02, 0.025, 0.025, 0.025, chrome, 6, 4);
    for (var sg = 0; sg < 4; sg++) {
      addBoxRot(mb, -0.18 + sg * 0.12, 1.90, -0.155, 0.07, 0.16, 0.02, 0, [0.16, 0.13, 0.08]);
      addBoxRot(mb, -0.18 + sg * 0.12, 1.90, -0.455, 0.07, 0.16, 0.02, 0, [0.16, 0.13, 0.08]);
    }
    taxiGlassMesh = CE.meshOf(R.gl, gmb);
    return CE.meshOf(R.gl, mb);""", 1),
  # draw glass after taxi body
  ("""      R.draw(meshes.taxi, M.modelIn(M.tmp(), car.x, carY, car.z, car.yaw, pitch, roll, 1, 1, 1), {});
    }""",
   """      R.draw(meshes.taxi, M.modelIn(M.tmp(), car.x, carY, car.z, car.yaw, pitch, roll, 1, 1, 1), {});
      if (taxiGlassMesh) R.draw(taxiGlassMesh, M.modelIn(M.tmp(), car.x, carY, car.z, car.yaw, pitch, roll, 1, 1, 1),
        { blend: true, alpha: 0.42 });
    }""", 1),
])
print("stage3 ok")

# ---------- stage 4: articulated people + passenger, parked cars, ground, lighting ----------
PERSON = r'''  /* ---------- الناس: شخصيات مفصلية بإهليلجيات وأطلس ألوان مرسوم ---------- */
  function buildPerson(v, pose, wave) {
    var SKIN = [[0.62,0.45,0.33],[0.55,0.39,0.28],[0.66,0.50,0.37],[0.58,0.41,0.30]];
    var TOP = [[0.86,0.31,0.25],[0.20,0.55,0.58],[0.90,0.84,0.70],[0.31,0.58,0.41]];
    var BOT = [[0.19,0.23,0.36],[0.45,0.25,0.42],[0.84,0.78,0.64],[0.25,0.25,0.28]];
    var skin = SKIN[v], top = TOP[v], bot = BOT[v], hair = [0.10,0.09,0.09];
    var mb = new MB(), sw = pose ? 1 : -1;
    var dress = (v === 1), galabeya = (v === 2);
    /* رجلين: فخذ وساق وحذاء، طورين مشي متقابلين */
    [-1, 1].forEach(function (s) {
      var f = s * sw;
      var hip = [s * 0.105, 0.88, 0], knee = [s * 0.115, 0.47, f * 0.15], ank = [s * 0.115, 0.09, -f * 0.17];
      if (!dress && !galabeya) {
        addLimb(mb, hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 0.085, 0.062, bot);
        addLimb(mb, knee[0], knee[1], knee[2], ank[0], ank[1], ank[2], 0.058, 0.045, bot);
      } else {
        addLimb(mb, knee[0], knee[1] - 0.18, knee[2] * 0.6, ank[0], ank[1], ank[2], 0.052, 0.042, skin);
      }
      addBoxRot(mb, ank[0], 0.0, ank[2] + 0.055, 0.11, 0.07, 0.27, 0, [0.16,0.13,0.11]);
      addBoxRot(mb, ank[0], 0.055, ank[2] + 0.02, 0.115, 0.035, 0.16, 0, [0.92,0.90,0.86]);
    });
    /* جذع: فستان/جلابية مخروطية أو قميص مخروطي بحزام وأزرار */
    if (dress || galabeya) {
      addPrism(mb, 0.14, 0.98, 0.30, 0.21, 0.185, 0.135, 0, dress ? bot : top, {});
      addPrism(mb, 0.94, 1.40, 0.20, 0.14, 0.165, 0.115, 0, top, {});
      addBoxRot(mb, 0, 0.94, 0, 0.42, 0.07, 0.30, 0, dress ? top : [0.55,0.44,0.28]);
    } else {
      addPrism(mb, 0.80, 1.40, 0.215, 0.14, 0.175, 0.12, 0, top, {});
      addBoxRot(mb, 0, 0.80, 0, 0.44, 0.08, 0.29, 0, [0.14,0.12,0.11]);
      addBoxRot(mb, 0, 1.06, 0.135, 0.05, 0.30, 0.02, 0, [0.95,0.93,0.88]);
      addBoxRot(mb, 0, 1.24, 0.13, 0.30, 0.06, 0.02, 0, [0.95,0.93,0.88]);
    }
    /* دراعين: عضد وساعد ويد، بيلوّح للراكب المنتظر */
    [-1, 1].forEach(function (s) {
      var sh = [s * 0.235, 1.34, 0], el, ha;
      if (wave && s === 1) { el = [0.36, 1.52, 0.06]; ha = [0.30, 1.80, 0.10]; }
      else { var f2 = -s * sw; el = [s * 0.31, 1.06, f2 * 0.10]; ha = [s * 0.29, 0.82, -f2 * 0.13]; }
      addLimb(mb, sh[0], sh[1], sh[2], el[0], el[1], el[2], 0.062, 0.05, top);
      addLimb(mb, el[0], el[1], el[2], ha[0], ha[1], ha[2], 0.046, 0.04, skin);
      addEll(mb, ha[0], ha[1] - 0.03, ha[2], 0.045, 0.065, 0.045, skin, 7, 5);
    });
    /* رقبة ورأس إهليلجي ووش وشعر/حجاب/طاقية */
    addLimb(mb, 0, 1.36, 0, 0, 1.48, 0.01, 0.055, 0.05, skin);
    addEll(mb, 0, 1.60, 0.01, 0.125, 0.15, 0.13, skin, 10, 7);
    addEll(mb, 0, 1.575, 0.135, 0.032, 0.05, 0.035, skin, 6, 4);
    addBoxRot(mb, -0.048, 1.625, 0.125, 0.028, 0.02, 0.02, 0, [0.08,0.07,0.07]);
    addBoxRot(mb, 0.048, 1.625, 0.125, 0.028, 0.02, 0.02, 0, [0.08,0.07,0.07]);
    if (v === 1) { /* حجاب */
      addEll(mb, 0, 1.635, -0.025, 0.145, 0.155, 0.15, [0.92,0.88,0.80], 10, 7);
      addPrism(mb, 1.30, 1.56, 0.20, 0.16, 0.145, 0.13, -0.02, [0.92,0.88,0.80], {});
      addEll(mb, 0, 1.60, 0.045, 0.115, 0.14, 0.115, skin, 10, 7);
    } else if (v === 2) { /* طاقية */
      addEll(mb, 0, 1.705, 0.0, 0.13, 0.07, 0.135, [0.94,0.92,0.86], 10, 5);
    } else if (v === 0) { /* كاب */
      addEll(mb, 0, 1.69, -0.01, 0.135, 0.085, 0.14, [0.16,0.30,0.55], 10, 5);
      addBoxRot(mb, 0, 1.66, 0.17, 0.19, 0.025, 0.15, 0, [0.16,0.30,0.55]);
    } else {
      addEll(mb, 0, 1.67, -0.03, 0.135, 0.11, 0.14, hair, 10, 6);
      addEll(mb, 0, 1.72, -0.14, 0.07, 0.07, 0.07, hair, 7, 5);
    }
    /* شنطة كتف لنسختين */
    if (v === 0 || v === 3) {
      addLimb(mb, -0.20, 1.36, 0.10, 0.24, 0.92, 0.13, 0.022, 0.022, [0.20,0.16,0.12]);
      addBoxRot(mb, 0.27, 0.68, 0.10, 0.13, 0.26, 0.20, 0, v ? [0.55,0.36,0.20] : [0.24,0.20,0.18]);
    }
    return CE.meshOf(R.gl, mb);
  }
  var person3D = [], pass3D = [];
  for (var pv = 0; pv < 4; pv++) {
    person3D.push(buildPerson(pv, 0, false)); person3D.push(buildPerson(pv, 1, false));
    pass3D.push(buildPerson(pv, 0, true));
  }'''
OLD_PERSON = """  var person3D = (function () {
    var shirts = [[0.86,0.31,0.25],[0.26,0.45,0.74],[0.90,0.84,0.70],[0.31,0.58,0.41]];
    var trousers = [0.19,0.21,0.27], skin = [0.62,0.45,0.33], hairC = [0.10,0.09,0.09];
    var out = [];
    for (var v = 0; v < shirts.length; v++) {
      var mb = new MB(), sh = shirts[v];
      mb.box(-0.105, 0.00, 0, 0.155, 0.78, 0.175, trousers);
      mb.box( 0.105, 0.00, 0, 0.155, 0.78, 0.175, trousers);
      mb.box(0, 0.78, 0, 0.44, 0.58, 0.255, sh);
      mb.box(-0.275, 0.80, 0, 0.115, 0.52, 0.135, sh);
      mb.box( 0.275, 0.80, 0, 0.115, 0.52, 0.135, sh);
      mb.box(0, 1.355, 0.005, 0.225, 0.235, 0.215, skin);
      mb.box(0, 1.560, 0, 0.245, 0.070, 0.235, hairC);
      out.push(CE.meshOf(R.gl, mb));
    }
    return out;
  })();"""
patch("v2.js", [
  (OLD_PERSON, PERSON, 1),
  ("    var mats = [[], [], [], []], shadowMats = [], sn = 0;",
   "    var mats = [[], [], [], [], [], [], [], []], shadowMats = [], sn = 0;", 1),
  ("      if (dx * dx + dz * dz > 125 * 125) continue;",
   "      if (dx * dx + dz * dz > 98 * 98) continue;", 1),
  ("      for (var k = 0; k < 16; k++) mats[p.v].push(mm[k]);",
   "      var bk9 = p.v * 2 + (Math.sin(p.ph) > 0 ? 1 : 0);\n      for (var k = 0; k < 16; k++) mats[bk9].push(mm[k]);", 1),
  ("""    for (var v = 0; v < 4; v++) {
      if (mats[v].length) R.drawInstanced(person3D[v],""",
   """    for (var v = 0; v < 8; v++) {
      if (mats[v].length) R.drawInstanced(person3D[v],""", 1),
  ("""    var pYaw = Math.atan2(cam.x - p.x, cam.z - p.z);
    var bob2 = Math.abs(Math.sin(p.ph)) * 0.05;
    R.draw(person3D[p.v % 4], M.model(p.x, bob2, p.z, pYaw, 0, 0, 1.05, 1.05, 1.05), {});""",
   """    var pYaw = S.car ? Math.atan2(S.car.x - p.x, S.car.z - p.z)
                     : Math.atan2(cam.x - p.x, cam.z - p.z);
    var bob2 = Math.abs(Math.sin(p.ph)) * 0.05;
    var pMesh = (p.st === 'walk') ? person3D[(p.v % 4) * 2 + (Math.sin(p.ph) > 0 ? 1 : 0)]
                                  : pass3D[p.v % 4];
    R.draw(pMesh, M.model(p.x, bob2, p.z, pYaw, 0, 0, 1.05, 1.05, 1.05), {});""", 1),
  # parked cars: prism cabin + cyl wheels + details
  ("""    mb.box(0, 0.34, 0, 1.78, 0.62, 4.10, body, { top: [1, 1, 1] });
    mb.box(0, 0.96, -0.16, 1.62, 0.56, 2.10, body, { top: [1, 1, 1] });
    mb.box(0, 1.02, -0.16, 1.66, 0.40, 1.90, glass, { skip: 'y' });
    mb.box(0, 0.30, 2.02, 1.70, 0.18, 0.18, dark);
    mb.box(0, 0.30, -2.02, 1.70, 0.18, 0.18, dark);
    for (var sx = -1; sx <= 1; sx += 2) for (var sz = -1; sz <= 1; sz += 2) {
      mb.box(sx * 0.86, 0.00, sz * 1.42, 0.24, 0.62, 0.62, tyre);
    }""",
   """    addPrism(mb, 0.30, 0.98, 0.88, 2.04, 0.90, 2.06, 0, body, { top: [1, 1, 1] });
    addPrism(mb, 0.96, 1.52, 0.78, 1.18, 0.64, 0.84, -0.14, glass, { top: [1, 1, 1], front: [0.34, 0.42, 0.52], back: [0.30, 0.38, 0.48] });
    mb.box(0, 0.28, 2.04, 1.74, 0.20, 0.18, dark);
    mb.box(0, 0.28, -2.04, 1.74, 0.20, 0.18, dark);
    mb.box(0.58, 0.62, 2.08, 0.42, 0.18, 0.06, [1.2, 1.14, 0.84]);
    mb.box(-0.58, 0.62, 2.08, 0.42, 0.18, 0.06, [1.2, 1.14, 0.84]);
    mb.box(0.58, 0.64, -2.08, 0.42, 0.18, 0.06, [0.85, 0.14, 0.12]);
    mb.box(-0.58, 0.64, -2.08, 0.42, 0.18, 0.06, [0.85, 0.14, 0.12]);
    mb.box(0, 0.44, 2.14, 0.52, 0.16, 0.04, [0.94, 0.94, 0.90]);
    mb.box(0, 0.46, -2.14, 0.52, 0.16, 0.04, [0.94, 0.94, 0.90]);
    mb.box(0.97, 1.00, 0.80, 0.20, 0.13, 0.09, dark);
    mb.box(-0.97, 1.00, 0.80, 0.20, 0.13, 0.09, dark);
    mb.box(0.915, 0.82, 0.40, 0.03, 0.05, 0.28, dark);
    mb.box(-0.915, 0.82, 0.40, 0.03, 0.05, 0.28, dark);
    for (var sx = -1; sx <= 1; sx += 2) for (var sz = -1; sz <= 1; sz += 2)
      addWheel(mb, sx * 0.86, sz * 1.40, 0.33, sx);""", 1),
  # ground textured (paving) instead of flat color
  ("""    mb.quad([-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1], 0, 1, 0,
      [0, 0, 1, 0, 1, 1, 0, 1], [0.62, 0.60, 0.54]);
    return CE.meshOf(R.gl, mb);
  })();
  var roadMB""",
   """    mb.quad([-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1], 0, 1, 0,
      [0, 0, 110, 0, 110, 110, 0, 110], [0.72, 0.68, 0.60]);
    return CE.meshOf(R.gl, mb);
  })();
  var roadMB""", 1),
  ("R.draw(groundMB, groundM, Q.has('gtest') ? { tint: [1, 0, 0] } : {});",
   "R.draw(groundMB, groundM, Q.has('gtest') ? { tint: [1, 0, 0] } : { tex: tex.walk, tint: [0.92, 0.86, 0.74] });", 3),
  # kit detail layer lit instead of unlit flat
  ("if (ce.mesh2 && kq < (kd2 + ce.r) * (kd2 + ce.r)) R.draw(ce.mesh2, I, { unlit: true });",
   "if (ce.mesh2 && kq < (kd2 + ce.r) * (kd2 + ce.r)) R.draw(ce.mesh2, I, { tint: [1.14, 1.11, 1.05] });", 1),
  # debug() crash guard + visual counts
  ("cityMesh.flatChunks.reduce(function (a, c) { return a + c.mesh.count; }, 0)",
   "cityMesh.flatChunks.reduce(function (a, c) { return a + (c.mesh ? c.mesh.count : 0); }, 0)", 1),
  ("sign: cityMesh.sign.count, stat: staticMesh.count, taxi: meshes.taxi.count },",
   "sign: cityMesh.sign.count, stat: staticMesh.count, taxi: meshes.taxi.count,\n            taxiGlass: taxiGlassMesh ? taxiGlassMesh.count : 0, person: person3D[0].count, pass: pass3D[0].count },", 1),
])
print("stage4 ok")

# ---------- stage 5: Cairo street props in kitcity + cache version ----------
PROPS = r'''    /* ---------- دعائم الشارع: أعمدة نور وإشارات وصناديق وحواجز ---------- */
    (function streetProps() {
      var POLE = [0.30, 0.32, 0.34], LAMP = [1.85, 1.42, 0.78];
      function lamp(x, z, dx, dz) {
        var m = cellAt(Math.max(0, Math.min(city.size - 1, x)),
                       Math.max(0, Math.min(city.size - 1, z))).mb2;
        m.box(x, 0, z, 0.34, 0.5, 0.34, [0.42, 0.40, 0.37]);
        m.box(x, 0.4, z, 0.15, 5.4, 0.15, POLE);
        m.box(x + dx * 0.85, 5.72, z + dz * 0.85,
              dx ? 1.85 : 0.14, 0.13, dz ? 1.85 : 0.14, POLE);
        m.box(x + dx * 1.7, 5.52, z + dz * 1.7, 0.62, 0.20, 0.34, LAMP);
        m.box(x + dx * 1.7, 5.72, z + dz * 1.7, 0.70, 0.08, 0.42, POLE);
      }
      for (var lk = 0; lk <= city.nb; lk++) {
        var lrc = lk * city.pitch;
        if (lrc < 4 || lrc > city.size - 4) continue;
        for (var ls = 18, li = 0; ls < city.size - 10; ls += 34, li++) {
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

'''
patch("kitcity.js", [
  ("    /* ميش لكل خلية */", PROPS + "    /* ميش لكل خلية */", 1),
])
patch("index.html", [
  ("v2.js?v=49267f", "v2.js?v=ccvis1", 1),
  ("kits.js?v=49267f", "kits.js?v=ccvis1", 1),
  ("kitcity.js?v=49267f", "kitcity.js?v=ccvis1", 1),
])
print("stage5 ok")

# ---------- stage 6: fixes from after-screenshot inspection ----------
patch("v2.js", [
  # person tri budget: cheaper joints/limbs/head
  ("    var seg = 7, base = mb.v, i, e;", "    var seg = 6, base = mb.v, i, e;", 1),
  ("    addEll(mb, x0, y0, z0, r0, r0, r0, col, 7, 5);\n    addEll(mb, x1, y1, z1, r1, r1, r1, col, 7, 5);",
   "    addEll(mb, x0, y0, z0, r0, r0, r0, col, 5, 3);\n    addEll(mb, x1, y1, z1, r1, r1, r1, col, 5, 3);", 1),
  ("addEll(mb, 0, 1.60, 0.01, 0.125, 0.15, 0.13, skin, 10, 7);",
   "addEll(mb, 0, 1.60, 0.01, 0.125, 0.15, 0.13, skin, 8, 5);", 1),
  # dress/galabeya less pawn-like
  ("addPrism(mb, 0.14, 0.98, 0.30, 0.21, 0.185, 0.135, 0, dress ? bot : top, {});",
   "addPrism(mb, 0.24, 0.98, 0.245, 0.175, 0.185, 0.135, 0, dress ? bot : top, {});", 1),
  # hijab smaller, face proud of it
  ("addEll(mb, 0, 1.635, -0.025, 0.145, 0.155, 0.15, [0.92,0.88,0.80], 10, 7);",
   "addEll(mb, 0, 1.65, -0.04, 0.14, 0.145, 0.145, [0.92,0.88,0.80], 8, 5);", 1),
  ("addEll(mb, 0, 1.60, 0.045, 0.115, 0.14, 0.115, skin, 10, 7);",
   "addEll(mb, 0, 1.595, 0.06, 0.11, 0.135, 0.11, skin, 8, 5);", 1),
  # glass lighter + more transparent so driver/interior read
  ("[0.42, 0.54, 0.66], { top: false, front: [0.58, 0.70, 0.82], back: [0.50, 0.62, 0.74] });\n    (function interior()",
   "[0.62, 0.74, 0.86], { top: false, front: [0.78, 0.88, 0.98], back: [0.70, 0.82, 0.92] });\n    (function interior()", 1),
  ("addPrism(gmb, 1.02, 1.56, 0.80, 0.30, 0.68, 0.18, -1.30, [0.42, 0.54, 0.66], { top: false, front: [0.58, 0.70, 0.82], back: [0.50, 0.62, 0.74] });",
   "addPrism(gmb, 1.02, 1.56, 0.80, 0.30, 0.68, 0.18, -1.30, [0.62, 0.74, 0.86], { top: false, front: [0.78, 0.88, 0.98], back: [0.70, 0.82, 0.92] });", 1),
  ("{ blend: true, alpha: 0.42 });", "{ blend: true, alpha: 0.30 });", 1),
  ("var seat = [0.16, 0.30, 0.34], seatD = [0.11, 0.21, 0.24], dash = [0.13, 0.13, 0.15];",
   "var seat = [0.24, 0.42, 0.46], seatD = [0.17, 0.32, 0.36], dash = [0.18, 0.18, 0.20];", 1),
  ("{ tex: tex.walk, tint: [0.92, 0.86, 0.74] }", "{ tex: tex.walk, tint: [0.84, 0.78, 0.66] }", 3),
])
patch("kitcity.js", [
  ("for (var ls = 18, li = 0; ls < city.size - 10; ls += 34, li++) {",
   "for (var ls = 14, li = 0; ls < city.size - 10; ls += 26, li++) {", 1),
  ("m.box(x + dx * 1.7, 5.52, z + dz * 1.7, 0.62, 0.20, 0.34, LAMP);",
   "m.box(x + dx * 1.7, 5.48, z + dz * 1.7, 0.78, 0.24, 0.42, LAMP);", 1),
  ("var POLE = [0.30, 0.32, 0.34], LAMP = [1.85, 1.42, 0.78];",
   "var POLE = [0.42, 0.44, 0.46], LAMP = [2.1, 1.62, 0.88];", 1),
])
print("stage6 ok")

# ---------- stage 7: favicon (kills the 404 console errors) ----------
patch("index.html", [
  ('<title>كريزي كايرو — تاكسي وسط البلد</title>',
   '<title>كريزي كايرو — تاكسي وسط البلد</title>\n<link rel="icon" type="image/png" href="icon-512.png">\n<link rel="apple-touch-icon" href="icon-512.png">', 1),
])
print("stage7 ok")
