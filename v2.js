/* كريزي كايرو — محرك رسم WebGL خفيف من غير أي مكتبات */
(function (g) {
  'use strict';
  /* تيار عشوائية للرسم بس، منفصل عن تيار اللعب */
  var _vs = 20261219;
  function vrnd() {
    _vs = (_vs + 0x6D2B79F5) | 0;
    var t = Math.imul(_vs ^ (_vs >>> 15), 1 | _vs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  g.vrnd = vrnd;

  /* ---------- رياضيات ---------- */
  var M = {
    persp: function (fovy, aspect, near, far) {
      var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    },
    lookAt: function (ex, ey, ez, cx, cy, cz, ux, uy, uz) {
      var zx = ex - cx, zy = ey - cy, zz = ez - cz;
      var l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      var xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * ex + xy * ey + xz * ez), -(yx * ex + yy * ey + yz * ez), -(zx * ex + zy * ey + zz * ez), 1]);
    },
    /* T * Ry * Rz(roll) * Rx(pitch) * S */
    model: function (px, py, pz, yaw, pitch, roll, sx, sy, sz) {
      var cy = Math.cos(yaw), sy2 = Math.sin(yaw);
      var cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
      var cp = Math.cos(pitch || 0), sp = Math.sin(pitch || 0);
      // R = Ry * Rz * Rx
      var m00 = cy * cr, m01 = -cy * sr * cp + sy2 * sp, m02 = cy * sr * sp + sy2 * cp;
      var m10 = sr, m11 = cr * cp, m12 = -cr * sp;
      var m20 = -sy2 * cr, m21 = sy2 * sr * cp + cy * sp, m22 = -sy2 * sr * sp + cy * cp;
      return new Float32Array([
        m00 * sx, m10 * sx, m20 * sx, 0,
        m01 * sy, m11 * sy, m21 * sy, 0,
        m02 * sz, m12 * sz, m22 * sz, 0,
        px, py, pz, 1]);
    },
    /* نسخة بتكتب في مصفوفة موجودة — الفريم مابيعملش Float32Array جديدة */
    modelIn: function (o, px, py, pz, yaw, pitch, roll, sx, sy, sz) {
      var cy = Math.cos(yaw), sy2 = Math.sin(yaw);
      var cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
      var cp = Math.cos(pitch || 0), sp = Math.sin(pitch || 0);
      var m00 = cy * cr, m01 = -cy * sr * cp + sy2 * sp, m02 = cy * sr * sp + sy2 * cp;
      var m10 = sr, m11 = cr * cp, m12 = -cr * sp;
      var m20 = -sy2 * cr, m21 = sy2 * sr * cp + cy * sp, m22 = -sy2 * sr * sp + cy * cp;
      o[0] = m00 * sx; o[1] = m10 * sx; o[2] = m20 * sx; o[3] = 0;
      o[4] = m01 * sy; o[5] = m11 * sy; o[6] = m21 * sy; o[7] = 0;
      o[8] = m02 * sz; o[9] = m12 * sz; o[10] = m22 * sz; o[11] = 0;
      o[12] = px; o[13] = py; o[14] = pz; o[15] = 1;
      return o;
    },
    mulIn: function (o, a, b) {
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
        var s2 = 0; for (var k = 0; k < 4; k++) s2 += a[k * 4 + j] * b[i * 4 + k];
        o[i * 4 + j] = s2;
      }
      return o;
    },
    mul: function (a, b) {
      var o = new Float32Array(16);
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
        var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
        o[i * 4 + j] = s;
      }
      return o;
    }
  };

  /* حلقة مصفوفات للفريم: ٣٢ مصفوفة بتتعاد استخدامها بدل واحدة جديدة كل نداء */
  var _mring = [], _mri = 0;
  function tmpM() {
    var m = _mring[_mri];
    if (!m) m = _mring[_mri] = new Float32Array(16);
    _mri = (_mri + 1) & 31;
    return m;
  }
  M.tmp = tmpM;
  /* مخزن نسخ للمصفوفات المرسومة بالـinstancing: بيكبر مرة واحدة وبعدها بيتعاد */
  var _instBuf = null;
  function instMats(src, n) {
    var need = n * 16;
    if (!_instBuf || _instBuf.length < need) _instBuf = new Float32Array(Math.max(need, 1024));
    for (var i = 0; i < need; i++) _instBuf[i] = src[i];
    return _instBuf;
  }
  M.instMats = instMats;

  /* ---------- بناء الأشكال ---------- */
  function MB() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; this.v = 0; }
  MB.prototype.vtx = function (x, y, z, nx, ny, nz, u, v, col) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v);
    this.c.push(col[0], col[1], col[2]); this.v++;
  };
  MB.prototype.quad = function (a, b, c, d, nx, ny, nz, uvs, col) {
    var base = this.v;
    this.vtx(a[0], a[1], a[2], nx, ny, nz, uvs[0], uvs[1], col);
    this.vtx(b[0], b[1], b[2], nx, ny, nz, uvs[2], uvs[3], col);
    this.vtx(c[0], c[1], c[2], nx, ny, nz, uvs[4], uvs[5], col);
    this.vtx(d[0], d[1], d[2], nx, ny, nz, uvs[6], uvs[7], col);
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  /* صندوق بستة أوجه، مع تكرار خامة لكل وجه */
  MB.prototype.box = function (x, y, z, w, h, d, col, o) {
    o = o || {};
    var tu = o.tu || 1, tv = o.tv || 1, skip = o.skip || '', top = o.top;
    var x0 = x - w / 2, x1 = x + w / 2, y0 = y, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
    var uo = o.uo || 0, vo = o.vo || 0;
    var uw = (w / tu) + uo, ud = (d / tu) + uo, vh = (h / tv) + vo;
    if (skip.indexOf('x') < 0) {
      this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, [uo, 0, ud, 0, ud, vh, uo, vh], col);
      this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, [uo, 0, ud, 0, ud, vh, uo, vh], col);
    }
    if (skip.indexOf('z') < 0) {
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, [uo, 0, uw, 0, uw, vh, uo, vh], col);
      this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, [uo, 0, uw, 0, uw, vh, uo, vh], col);
    }
    if (skip.indexOf('y') < 0 && top !== false) {
      var tc = top || col;
      this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, [uo, 0, uw, 0, uw, vh, uo, vh], tc);
    }
    if (o.bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, [0, 0, uw, 0, uw, vh, 0, vh], col);
  };
  MB.prototype.planeY = function (x, z, w, d, y, col, tu) {
    tu = tu || 4;
    this.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2],
      0, 1, 0, [0, 0, w / tu, 0, w / tu, d / tu, 0, d / tu], col);
  };
  MB.prototype.tri = function (a, b, c, nx, ny, nz, col) {
    var base = this.v;
    this.vtx(a[0], a[1], a[2], nx, ny, nz, 0, 0, col);
    this.vtx(b[0], b[1], b[2], nx, ny, nz, 0, 0, col);
    this.vtx(c[0], c[1], c[2], nx, ny, nz, 0, 0, col);
    this.i.push(base, base + 1, base + 2);
  };

  /* ---------- تحميل على الكارت ---------- */
  /* الـindex كان Uint16 دايمًا. أي ميش عدّى ٦٥٥٣٦ رأس كان الـindex بيلف
     (٦٥٥٣٦+k بيرجع k) فالهندسة بتتفرقع: مثلثات بتوصل رؤوس متباعدة وبتطلع
     حتت طايرة في السما. دلوقتي: 32-bit لو المتصفح بيدعمها، وإلا الميش بيتقسّم
     لأكتر من بافر كل واحد تحت ٦٥٥٣٦ رأس. */
  function meshOf(gl, mb) {
    function buf(arr) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      return b;
    }
    var maxIdx = 0, i;
    for (i = 0; i < mb.i.length; i++) if (mb.i[i] > maxIdx) maxIdx = mb.i[i];
    if (maxIdx <= 65535) {
      var ib0 = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib0);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mb.i), gl.STATIC_DRAW);
      return { pos: buf(mb.p), nrm: buf(mb.n), uv: buf(mb.uv), col: buf(mb.c), idx: ib0, count: mb.i.length, type: gl.UNSIGNED_SHORT, parts: null };
    }
    /* كبير: ٣٢ بت لو ينفع */
    var u32 = gl.getExtension('OES_element_index_uint');
    if (u32) {
      var ib1 = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib1);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mb.i), gl.STATIC_DRAW);
      return { pos: buf(mb.p), nrm: buf(mb.n), uv: buf(mb.uv), col: buf(mb.c), idx: ib1, count: mb.i.length, type: gl.UNSIGNED_INT, parts: null };
    }
    /* مفيش ٣٢ بت: تقسيم لأجزاء، كل جزء رؤوسه مُعاد ترقيمها من الصفر */
    var parts = [], cur = null;
    function newPart() { cur = { map: {}, np: [], nn: [], nu: [], nc: [], ni: [] }; parts.push(cur); return cur; }
    for (var t = 0; t < mb.i.length; t += 3) {
      var a = mb.i[t], b2 = mb.i[t + 1], c2 = mb.i[t + 2];
      if (!cur) newPart();
      var need = 0;
      var seen = {};
      var tri = [a, b2, c2];
      for (var k = 0; k < 3; k++) { if (!(tri[k] in cur.map) && !seen[tri[k]]) { seen[tri[k]] = 1; need++; } }
      if (Object.keys(cur.map).length + need > 65536) newPart();
      for (var k2 = 0; k2 < 3; k2++) {
        var vi = tri[k2], m = cur.map[vi];
        if (m === undefined) {
          m = Object.keys(cur.map).length;
          cur.map[vi] = m;
          cur.np.push(mb.p[vi * 3], mb.p[vi * 3 + 1], mb.p[vi * 3 + 2]);
          cur.nn.push(mb.n[vi * 3], mb.n[vi * 3 + 1], mb.n[vi * 3 + 2]);
          cur.nu.push(mb.uv[vi * 2], mb.uv[vi * 2 + 1]);
          cur.nc.push(mb.c[vi * 3], mb.c[vi * 3 + 1], mb.c[vi * 3 + 2]);
        }
        cur.ni.push(m);
      }
    }
    var outParts = [];
    for (var q = 0; q < parts.length; q++) {
      var pp = parts[q];
      var ibq = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibq);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(pp.ni), gl.STATIC_DRAW);
      outParts.push({ pos: buf(pp.np), nrm: buf(pp.nn), uv: buf(pp.nu), col: buf(pp.nc), idx: ibq, count: pp.ni.length, type: gl.UNSIGNED_SHORT });
    }
    return { pos: outParts[0].pos, nrm: outParts[0].nrm, uv: outParts[0].uv, col: outParts[0].col, idx: outParts[0].idx, count: outParts[0].count, type: gl.UNSIGNED_SHORT, parts: outParts };
  }

  var VS = [
    'attribute vec3 aPos;attribute vec3 aNrm;attribute vec2 aUV;attribute vec3 aCol;',
    /* instancing: مصفوفة لكل نسخة في ٤ خصائص vec4 (GLSL ES 1.0 ماعندهاش mat4 attribute) */
    'attribute vec4 aI0;attribute vec4 aI1;attribute vec4 aI2;attribute vec4 aI3;uniform float uInst;',
    'uniform mat4 uProj,uView,uModel;uniform vec3 uSun,uEye;uniform float uAlpha;',
    'varying vec3 vCol;varying vec2 vUV;varying float vAlpha;varying vec3 vVP;varying vec3 vN;varying vec3 vW;',
    'void main(){mat4 M=uModel;if(uInst>0.5){M=mat4(aI0,aI1,aI2,aI3);}vec4 wp=M*vec4(aPos,1.0);',
    /* الإضاءة بقت في الفراجمنت: لكل بكسل مش لكل رأس. الرأس بيسلّم النورمال
       والموضع في العالم بس، والحساب كله تحت. */
    'vN=normalize(mat3(M)*aNrm);vW=wp.xyz;vCol=aCol;vUV=aUV;vAlpha=uAlpha;',
    'vVP=(uView*wp).xyz;gl_Position=uProj*uView*wp;}'
  ].join('\n');
  var FS = [
    'precision mediump float;varying vec3 vCol;varying vec2 vUV;varying float vAlpha;varying vec3 vVP;',
    'varying vec3 vN;varying vec3 vW;',
    'uniform sampler2D uTex;uniform float uUseTex;uniform vec3 uFogColor,uTint,uSun,uEye,uSky,uGround;',
    'uniform float uEmissive,uCut,uFogDensity,uUnlit;',
    'void main(){float dist=length(vVP);float vFog=1.0-exp(-uFogDensity*uFogDensity*dist*dist);',
    'vec4 tx=texture2D(uTex,vUV);',
    'vec3 t=mix(vec3(1.0),tx.rgb,uUseTex);float a=mix(1.0,tx.a,uUseTex);',
    'if(a<uCut)discard;',
    'vec3 base=vCol*t*uTint;',
    /* ambient نص-كرة: السما فوق والأرض تحت. ده اللي بيدّي الأسطح النازلة
       والطلعة لونين مختلفين بدل ما كل حاجة تبقى نفس الدرجة. */
    'vec3 n=normalize(vN);',
    'vec3 amb=mix(uGround,uSky,0.5+0.5*n.y);',
    'float ndl=max(dot(n,uSun),0.0);',
    'float wrap=max((dot(n,uSun)+0.35)/1.35,0.0);',
    'vec3 V=normalize(uEye-vW);vec3 H=normalize(uSun+V);',
    'float spec=pow(max(dot(n,H),0.0),36.0)*0.30;float fres=pow(1.0-max(dot(n,V),0.0),3.0)*0.12;',
    'vec3 lit=base*(amb*0.78+vec3(1.0,0.88,0.70)*wrap*1.02)+vec3(1.0,0.90,0.76)*spec+vec3(0.55,0.62,0.85)*fres;',
    'vec3 c=mix(lit,base,uUnlit);',
    'c=mix(c,vec3(1.0),uEmissive);',
    'c=mix(c,uFogColor,clamp(vFog,0.0,0.99));gl_FragColor=vec4(c,vAlpha*a);}'
  ].join('\n');

  function Renderer(canvas) {
    var gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false, depth: true })
      || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('no webgl');
    this.gl = gl;
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    this.p = p;
    var self = this;
    this.u = {};
    ['uProj', 'uView', 'uModel', 'uFogColor', 'uFogDensity', 'uSun', 'uAlpha', 'uUseTex', 'uTex', 'uTint', 'uEmissive', 'uCut', 'uEye', 'uSky', 'uGround', 'uUnlit', 'uInst'].forEach(function (n) {
      self.u[n] = gl.getUniformLocation(p, n);
    });
    this.aPos = gl.getAttribLocation(p, 'aPos');
    this.aNrm = gl.getAttribLocation(p, 'aNrm');
    this.aUV = gl.getAttribLocation(p, 'aUV');
    this.aCol = gl.getAttribLocation(p, 'aCol');
    this.aI = [gl.getAttribLocation(p, 'aI0'), gl.getAttribLocation(p, 'aI1'), gl.getAttribLocation(p, 'aI2'), gl.getAttribLocation(p, 'aI3')];
    this.instExt = gl.getExtension('ANGLE_instanced_arrays') || null;
    this.instBuf = gl.createBuffer();
    gl.uniform1f(this.u.uInst, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0.79, 0.84, 0.88, 1);
    this.identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    gl.uniform1i(this.u.uTex, 0);
    /* شمس المغرب: واطية (٠٫٤٨ فوق) فظلالها طويلة على الأسفلت */
    gl.uniform3f(this.u.uSun, 0.79, 0.48, 0.37);
    /* لون السما من فوق ولون الأرض من تحت — الـambient النص-كرة */
    gl.uniform3f(this.u.uSky, 0.26, 0.30, 0.46);
    gl.uniform3f(this.u.uGround, 0.34, 0.24, 0.18);
    gl.uniform1f(this.u.uUnlit, 0);
    gl.uniform3f(this.u.uTint, 1, 1, 1);
    gl.uniform1f(this.u.uEmissive, 0);
    gl.uniform1f(this.u.uCut, 0);
  }
  Renderer.prototype.setFog = function (r, gg, b, d) {
    var gl = this.gl;
    this._fogD = d;
    gl.uniform3f(this.u.uFogColor, r, gg, b);
    gl.uniform1f(this.u.uFogDensity, d);
    gl.clearColor(r, gg, b, 1);
  };
  Renderer.prototype.setCamera = function (proj, view, eye) {
    var gl = this.gl;
    gl.uniformMatrix4fv(this.u.uProj, false, proj);
    gl.uniformMatrix4fv(this.u.uView, false, view);
    if (eye) gl.uniform3f(this.u.uEye, eye[0], eye[1], eye[2]);
  };
  Renderer.prototype.begin = function () {
    var gl = this.gl;
    this.stats = { draws: 0, tris: 0 };
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  };
  Renderer.prototype.bind = function (mesh) {
    var gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pos); gl.enableVertexAttribArray(this.aPos); gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.nrm); gl.enableVertexAttribArray(this.aNrm); gl.vertexAttribPointer(this.aNrm, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uv); gl.enableVertexAttribArray(this.aUV); gl.vertexAttribPointer(this.aUV, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.col); gl.enableVertexAttribArray(this.aCol); gl.vertexAttribPointer(this.aCol, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
  };
  Renderer.prototype.draw = function (mesh, model, o) {
    var gl = this.gl; o = o || {};
    /* عدّاد للتحليل: كم درا وكام مثلث في الفريم */
    var st = this.stats;
    if (st) {
      if (mesh.parts) { for (var sp = 0; sp < mesh.parts.length; sp++) { st.draws++; st.tris += mesh.parts[sp].count / 3; } }
      else { st.draws++; st.tris += (mesh.count || 0) / 3; }
    }
    gl.uniformMatrix4fv(this.u.uModel, false, model || this.identity);
    gl.uniform1f(this.u.uUseTex, o.tex ? 1 : 0);
    if (o.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o.tex); }
    if (o.tint) gl.uniform3f(this.u.uTint, o.tint[0], o.tint[1], o.tint[2]); else gl.uniform3f(this.u.uTint, 1, 1, 1);
    gl.uniform1f(this.u.uEmissive, o.emissive || 0);
    gl.uniform1f(this.u.uAlpha, o.alpha === undefined ? 1 : o.alpha);
    gl.uniform1f(this.u.uCut, o.cut === undefined ? 0 : o.cut);
    if (o.nofog) gl.uniform1f(this.u.uFogDensity, 0);
    gl.uniform1f(this.u.uUnlit, o.unlit ? 1 : 0);
    if (o.depthOff) gl.disable(gl.DEPTH_TEST);
    if (o.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    if (mesh.parts) {
      for (var pi = 0; pi < mesh.parts.length; pi++) {
        this.bind(mesh.parts[pi]);
        gl.drawElements(gl.TRIANGLES, mesh.parts[pi].count, mesh.parts[pi].type, 0);
      }
    } else {
      this.bind(mesh);
      gl.drawElements(gl.TRIANGLES, mesh.count, mesh.type || gl.UNSIGNED_SHORT, 0);
    }
    if (o.blend) { gl.disable(gl.BLEND); gl.depthMask(true); }
    if (o.depthOff) gl.enable(gl.DEPTH_TEST);
    if (o.nofog) gl.uniform1f(this.u.uFogDensity, this._fogD);
  };
  /* رسم N نسخة من نفس الميش في نداء واحد. mats = Float32Array بطول 16×N. */
  Renderer.prototype.drawInstanced = function (mesh, mats, n, o) {
    var gl = this.gl, ext = this.instExt;
    if (!ext || !n) return 0;
    o = o || {};
    gl.uniform1f(this.u.uInst, 1);
    gl.uniform1f(this.u.uUseTex, o.tex ? 1 : 0);
    if (o.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o.tex); }
    if (o.tint) gl.uniform3f(this.u.uTint, o.tint[0], o.tint[1], o.tint[2]); else gl.uniform3f(this.u.uTint, 1, 1, 1);
    gl.uniform1f(this.u.uEmissive, o.emissive || 0);
    gl.uniform1f(this.u.uAlpha, o.alpha === undefined ? 1 : o.alpha);
    gl.uniform1f(this.u.uCut, o.cut === undefined ? 0 : o.cut);
    if (o.nofog) gl.uniform1f(this.u.uFogDensity, 0);
    gl.uniform1f(this.u.uUnlit, o.unlit ? 1 : 0);
    if (o.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mats, gl.DYNAMIC_DRAW);
    for (var i = 0; i < 4; i++) {
      var loc = this.aI[i];
      if (loc < 0) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 64, i * 16);
      ext.vertexAttribDivisorANGLE(loc, 1);
    }
    this.bind(mesh);
    var cnt = mesh.parts ? 0 : mesh.count;
    if (mesh.parts) {
      for (var pi = 0; pi < mesh.parts.length; pi++) {
        this.bind(mesh.parts[pi]);
        ext.drawElementsInstancedANGLE(gl.TRIANGLES, mesh.parts[pi].count, mesh.parts[pi].type, 0, n);
      }
    } else {
      ext.drawElementsInstancedANGLE(gl.TRIANGLES, cnt, mesh.type || gl.UNSIGNED_SHORT, 0, n);
    }
    for (var j = 0; j < 4; j++) { if (this.aI[j] >= 0) { ext.vertexAttribDivisorANGLE(this.aI[j], 0); gl.disableVertexAttribArray(this.aI[j]); } }
    gl.uniform1f(this.u.uInst, 0);
    if (o.blend) { gl.disable(gl.BLEND); gl.depthMask(true); }
    if (o.nofog) gl.uniform1f(this.u.uFogDensity, this._fogD);
    var st = this.stats;
    if (st) { st.draws++; st.tris += (mesh.count || 0) / 3 * n; }
    return n;
  };
  Renderer.prototype.texture = function (canvas, repeat, nomip) {
    var gl = this.gl;
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nomip ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (!nomip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };

  /* دمج مش استبدال: kits.js بيحط CE.KITS قبل ما المحرك يشتغل،
     والاستبدال كان بيمسحه (وده اللي وقّع تحميل المدينة الجديدة). */
  g.CE = g.CE || {};
  g.CE.M = M; g.CE.MB = MB; g.CE.meshOf = meshOf; g.CE.Renderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
/* كريزي كايرو — توليد وسط البلد (من غير دوم: بيشتغل في المتصفح وفي نود) */
(function (g) {
  'use strict';
  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  var NB = 7, PITCH = 64, ROADW = 14, WALK = 5.0;


  /* ألوان حوائط وسط البلد: أوكر، وردي مترب، أخضر باهت، كريمي، طوبي،
     أسمنت رمادي، رملي، تركواز باهت. كل لون بثلاث درجات إضاءة —
     اللون لوحده مش كفاية: صف كله بنفس الإضاءة بيقرا مادة واحدة. */
  /* بالِت القاهرة: أوكر باهت، وردي مغبّر، أخضر فاتح، كريمي، أزرق سماوي باهت،
     طوب محروق. الألوان دي هي اللي بتخلي الشارع يقرا مصر مش مدينة موديلز. */
  var WALLS = [
    [1.00, 0.82, 0.55], [0.97, 0.74, 0.70], [0.76, 0.86, 0.74], [1.00, 0.95, 0.82],
    [0.88, 0.52, 0.40], [0.74, 0.82, 0.90], [0.94, 0.86, 0.60], [0.70, 0.80, 0.78],
    [0.86, 0.64, 0.46], [0.98, 0.90, 0.74], [0.68, 0.58, 0.48], [0.84, 0.76, 0.64]
  ];
  var WALL_V = [1.00, 0.86, 1.10];
  /* التوزيع بالموقع مش بالعشوائية: الجيران لازم يختلفوا. اللون بيتحرك ٣
     خطوات والدرجة خطوة كل مبنى، فمبنى جنب مبنى عمره ما يطلع نفس اللون. */
  function tintFor(i) {
    var c = WALLS[(i * 5 + Math.floor(i / 7)) % WALLS.length], v = WALL_V[i % WALL_V.length];
    return [Math.min(1, c[0] * v), Math.min(1, c[1] * v), Math.min(1, c[2] * v)];
  }
  g.tintFor = tintFor;
  function generate(seed) {
    var R = rng(seed || 12345);
    var pick = function (a) { return a[Math.floor(R() * a.length)]; };
    var city = {
      nb: NB, pitch: PITCH, roadW: ROADW, walk: WALK,
      size: NB * PITCH, half: NB * PITCH / 2,
      buildings: [], blocks: [], colliders: [], props: [], bumps: [], lights: [], parked: [],
      graph: { n: [], adj: [] }, stops: [], seed: seed || 12345
    };
    var i, j, k;
    /* ---- التقاطعات ---- */
    for (j = 0; j <= NB; j++) for (i = 0; i <= NB; i++) {
      var id = j * (NB + 1) + i;
      city.graph.n.push({ id: id, i: i, j: j, x: i * PITCH, z: j * PITCH });
      city.graph.adj.push([]);
    }
    function nid(i, j) { return j * (NB + 1) + i; }
    for (j = 0; j <= NB; j++) for (i = 0; i <= NB; i++) {
      if (i < NB) { city.graph.adj[nid(i, j)].push({ to: nid(i + 1, j), len: PITCH, dir: 0 }); city.graph.adj[nid(i + 1, j)].push({ to: nid(i, j), len: PITCH, dir: 2 }); }
      if (j < NB) { city.graph.adj[nid(i, j)].push({ to: nid(i, j + 1), len: PITCH, dir: 1 }); city.graph.adj[nid(i, j + 1)].push({ to: nid(i, j), len: PITCH, dir: 3 }); }
    }
    /* ---- البلكات والمباني ---- */
    var PAL = [[0.85, 0.76, 0.62], [0.91, 0.86, 0.73], [0.80, 0.70, 0.55], [0.84, 0.72, 0.62],
      [0.72, 0.71, 0.64], [0.69, 0.45, 0.34], [0.88, 0.80, 0.66], [0.77, 0.66, 0.50]];
    for (j = 0; j < NB; j++) for (i = 0; i < NB; i++) {
      var bx0 = i * PITCH + ROADW / 2, bx1 = (i + 1) * PITCH - ROADW / 2;
      var bz0 = j * PITCH + ROADW / 2, bz1 = (j + 1) * PITCH - ROADW / 2;
      var plaza = (i === 3 && j === 3);
      city.blocks.push({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, plaza: plaza });
      if (plaza) { city.props.push({ t: 'monument', x: (bx0 + bx1) / 2, z: (bz0 + bz1) / 2 }); continue; }
      var gx0 = bx0 + WALK, gx1 = bx1 - WALK, gz0 = bz0 + WALK, gz1 = bz1 - WALK;
      var nx = R() < 0.45 ? 1 : 2, nz = R() < 0.5 ? 1 : 2;
      var gap = 2.2;
      for (var a = 0; a < nx; a++) for (var b = 0; b < nz; b++) {
        var px0 = gx0 + (gx1 - gx0) * (a / nx) + (a ? gap : 0), px1 = gx0 + (gx1 - gx0) * ((a + 1) / nx) - (a < nx - 1 ? gap : 0);
        var pz0 = gz0 + (gz1 - gz0) * (b / nz) + (b ? gap : 0), pz1 = gz0 + (gz1 - gz0) * ((b + 1) / nz) - (b < nz - 1 ? gap : 0);
        if (px1 - px0 < 6 || pz1 - pz0 < 6) continue;
        /* ارتفاعات متكسّرة: أربع طبقات — واطي، وسط، عالي، برج. الحيطة اللي
           بتبان في آخر الشارع كانت كلها في نفس المدى فالسيلويت بقى خط مسطّح.
           المدى ٩–٤٨ متر (وسط البلد الحقيقي)، والكاميرا على ٤٫٦–٨ متر فمفيش قص. */
        var hr = R();
        var h = hr < 0.25 ? 9 + R() * 8
              : hr < 0.60 ? 17 + R() * 10
              : hr < 0.85 ? 27 + R() * 10
              : 37 + R() * 11;
        var bld = {
          x0: px0, z0: pz0, x1: px1, z1: pz1, h: h,
          /* الإيقاع بيتحدد من المكان مش من العشوائية: الجيران بيختلفوا */
          col: pick(PAL), variant: ((Math.round(px0) + Math.round(pz0) * 2) % 6 + 6) % 6, shop: R() < 0.82,
          id: city.buildings.length
        };
        bld.tint = tintFor(city.buildings.length);
        city.buildings.push(bld);
        city.colliders.push({ x0: px0, z0: pz0, x1: px1, z1: pz1, h: h });
      }
    }
    /* ---- سور المدينة: صف مباني حوالين الحدود عشان ما تشوفش فراغ بره ---- */
    (function () {
      /* r95: السور اتأخّر ٣ متر بره حرم الطريق — قبل كده كان بيغطي ١٠٫٥ من ١٣ متر
   من عرض الشارع، فالشارع كان بيخلص جوّه عمارة من غير أي علامة. */
      var SZ = city.size, d0 = -32, d1 = -ROADW / 2 - 4.5, seg = 33;
      var wc = [[0.78, 0.68, 0.55], [0.70, 0.62, 0.50], [0.85, 0.78, 0.64], [0.66, 0.58, 0.48], [0.80, 0.72, 0.60]];
      for (var side = 0; side < 4; side++) {
        for (var t = -32; t < SZ + 32; t += seg) {
          var a0 = t, a1 = Math.min(SZ + 32, t + seg - 2.5);
          if (a1 - a0 < 8) continue;
          var h = 12 + R() * 34, col = pick(wc), v = Math.floor(R() * 6), b;
          if (side === 0) b = { x0: a0, z0: d0, x1: a1, z1: d1 };
          else if (side === 1) b = { x0: a0, z0: SZ - d1, x1: a1, z1: SZ - d0 };
          else if (side === 2) b = { x0: d0, z0: a0, x1: d1, z1: a1 };
          else b = { x0: SZ - d1, z0: a0, x1: SZ - d0, z1: a1 };
          b.h = h; b.col = col; b.variant = v; b.shop = R() < 0.35; b.id = city.buildings.length; b.tint = tintFor(city.buildings.length);
          city.buildings.push(b);
          city.colliders.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, h: h });
        }
      }
    })();
    /* ---- حواجز آخر كل شارع (r95) ----
       الشارع بيكمّل لآخره، وفي آخره حاجز منصوب بيتشاف من بعيد: عمودين فاتحين
       وعارضة غامقة على ارتفاع ١٫٤ متر. الكوليدر بتاعه بيوقّف العربية، والارتداد
       اللي في stepCar بيرجّعها — الحاجز حد، مش كارثة. */
    (function () {
      var SZ = city.size, bh = 1.45, bd = 0.9;
      var postC = [0.90, 0.90, 0.88], railC = [0.78, 0.16, 0.13];
      function barrier(bx, bz, alongX) {
        var w = alongX ? ROADW - 0.6 : bd, d = alongX ? bd : ROADW - 0.6;
        var b = { x0: bx - w / 2, z0: bz - d / 2, x1: bx + w / 2, z1: bz + d / 2, h: bh,
                  col: railC, variant: 0, shop: false, id: city.buildings.length, tint: 0, barrier: true };
        city.buildings.push(b);
        city.colliders.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, h: bh, barrier: true });
        /* عمودين فاتحين على الطرفين عشان الحاجز يتشاف على البعد */
        var px = alongX ? [b.x0 + 0.35, b.x1 - 0.35] : [bx, bx];
        var pz = alongX ? [bz, bz] : [b.z0 + 0.35, b.z1 - 0.35];
        for (var q = 0; q < 2; q++) {
          var pb = { x0: px[q] - 0.35, z0: pz[q] - 0.35, x1: px[q] + 0.35, z1: pz[q] + 0.35, h: 2.3,
                     col: postC, variant: 0, shop: false, id: city.buildings.length, tint: 0, barrier: true };
          city.buildings.push(pb);
          city.colliders.push({ x0: pb.x0, z0: pb.z0, x1: pb.x1, z1: pb.z1, h: 2.3, barrier: true });
        }
      }
      for (var k = 0; k <= NB; k++) {
        var cxk = k * PITCH;
        barrier(cxk, SZ + 0.7, true);
        barrier(cxk, -0.7, true);
        barrier(SZ + 0.7, cxk, false);
        barrier(-0.7, cxk, false);
      }
    })();
    /* ---- ميدان التحرير: نصب + رصيف واسع ---- */
    /* ---- عربيات واقفة على الرصيف ---- */
    for (j = 0; j <= NB; j++) for (i = 0; i < NB; i++) {
      if (R() < 0.5) continue;
      var t = 0.15 + R() * 0.7;
      var x = (i + t) * PITCH, z = j * PITCH + (R() < 0.5 ? -1 : 1) * (ROADW / 2 - 1.15);
      city.parked.push({ x: x, z: z, yaw: Math.PI / 2 * (R() < 0.5 ? 1 : -1), col: Math.floor(R() * 6) });
      city.colliders.push({ x0: x - 2.3, z0: z - 1.0, x1: x + 2.3, z1: z + 1.0, h: 1.5, car: true });
    }
    for (i = 0; i <= NB; i++) for (j = 0; j < NB; j++) {
      if (R() < 0.55) continue;
      var t2 = 0.15 + R() * 0.7;
      var x2 = i * PITCH + (R() < 0.5 ? -1 : 1) * (ROADW / 2 - 1.15), z2 = (j + t2) * PITCH;
      city.parked.push({ x: x2, z: z2, yaw: (R() < 0.5 ? 0 : Math.PI), col: Math.floor(R() * 6) });
      city.colliders.push({ x0: x2 - 1.0, z0: z2 - 2.3, x1: x2 + 1.0, z1: z2 + 2.3, h: 1.5, car: true });
    }
    /* ---- مطبات على شوارع فرعية ---- */
    for (j = 0; j <= NB; j++) for (i = 0; i < NB; i++) {
      if (R() < 0.62) continue;
      var bx = (i + 0.5) * PITCH, bz = j * PITCH;
      city.bumps.push({ x: bx, z: bz, w: ROADW - 1, d: 1.4, axis: 'z' });
    }
    /* ---- إشارات مرور على بعض التقاطعات ---- */
    for (j = 1; j < NB; j++) for (i = 1; i < NB; i++) {
      if (R() < 0.55) continue;
      city.lights.push({ i: i, j: j, x: i * PITCH, z: j * PITCH, phase: R() * 16, cycle: 16 });
    }
    /* ---- باعة وأشجار وكشكات على الأرصفة ---- */
    for (j = 0; j < NB; j++) for (i = 0; i < NB; i++) {
      var b = city.blocks[j * NB + i];
      if (b.plaza) continue;
      var n = 1 + Math.floor(R() * 3);
      for (k = 0; k < n; k++) {
        var side = Math.floor(R() * 4);
        var sx, sz, yy = 0;
        if (side === 0) { sx = b.x0 + R() * (b.x1 - b.x0); sz = b.z0 + 1.4; }
        else if (side === 1) { sx = b.x0 + R() * (b.x1 - b.x0); sz = b.z1 - 1.4; }
        else if (side === 2) { sx = b.x0 + 1.4; sz = b.z0 + R() * (b.z1 - b.z0); }
        else { sx = b.x1 - 1.4; sz = b.z0 + R() * (b.z1 - b.z0); }
        var kind = R();
        if (kind < 0.34) city.props.push({ t: 'vendor', x: sx, z: sz, yaw: side === 0 ? 0 : side === 1 ? Math.PI : side === 2 ? Math.PI / 2 : -Math.PI / 2 });
        else if (kind < 0.68) city.props.push({ t: 'palm', x: sx, z: sz, s: 0.8 + R() * 0.6 });
        else if (kind < 0.85) city.props.push({ t: 'kiosk', x: sx, z: sz, yaw: side * Math.PI / 2 });
        else city.props.push({ t: 'bin', x: sx, z: sz });
      }
    }
    /* ---- نقاط المشاوير: نص الطرق ---- */
    for (j = 0; j <= NB; j++) for (i = 0; i < NB; i++) {
      [0.28, 0.5, 0.72].forEach(function (t) {
        city.stops.push({ x: (i + t) * PITCH, z: j * PITCH + ROADW / 4, node: nid(i, j), road: 'h', street: j, t: t });
        city.stops.push({ x: (i + t) * PITCH, z: j * PITCH - ROADW / 4, node: nid(i + 1, j), road: 'h', street: j, t: 1 - t });
      });
    }
    for (i = 0; i <= NB; i++) for (j = 0; j < NB; j++) {
      [0.28, 0.5, 0.72].forEach(function (t) {
        city.stops.push({ x: i * PITCH - ROADW / 4, z: (j + t) * PITCH, node: nid(i, j), road: 'v', street: i, t: t });
        city.stops.push({ x: i * PITCH + ROADW / 4, z: (j + t) * PITCH, node: nid(i, j + 1), road: 'v', street: i, t: 1 - t });
      });
    }
    city.names = ['شارع طلعت حرب', 'شارع قصر النيل', 'شارع شريف', 'شارع عبد الخالق ثروت', 'شارع عماد الدين',
      'شارع الجمهورية', 'شارع الأزهر', 'شارع ٢٦ يوليو', 'شارع رمسيس', 'ميدان التحرير', 'شارع محمد محمود', 'كورنيش النيل'];
    city.minX = -ROADW; city.maxX = city.size + ROADW; city.minZ = -ROADW; city.maxZ = city.size + ROADW;
    return city;
  }

  /* هل النقطة على طريق مفتوح؟ */
  function onRoad(city, x, z) {
    var p = city.pitch, rw = city.roadW / 2;
    var mx = ((x % p) + p) % p, mz = ((z % p) + p) % p;
    return mx < rw || mx > p - rw || mz < rw || mz > p - rw;
  }
  /* التقاطعات المرشحة لنقطة على الشارع */
  function nodeCandidates(city, p) {
    var P = city.pitch, rw = city.roadW / 2, NB2 = city.nb;
    var mx = ((p.x % P) + P) % P, mz = ((p.z % P) + P) % P;
    var onV = mx < rw || mx > P - rw;
    var onH = mz < rw || mz > P - rw;
    var i = Math.round(p.x / P), j = Math.round(p.z / P);
    var out = [];
    function add(ii, jj) {
      ii = Math.max(0, Math.min(NB2, ii)); jj = Math.max(0, Math.min(NB2, jj));
      var id = jj * (NB2 + 1) + ii, n = city.graph.n[id];
      var d = Math.hypot(n.x - p.x, n.z - p.z);
      for (var k = 0; k < out.length; k++) if (out[k].id === id) return;
      out.push({ id: id, d: d });
    }
    if (onV && onH) { add(i, j); return out; }
    if (onV) { var j0 = Math.floor(p.z / P); add(i, j0); add(i, j0 + 1); }
    if (onH) { var i0 = Math.floor(p.x / P); add(i0, j); add(i0 + 1, j); }
    if (!out.length) add(i, j);
    return out;
  }
  /* أسرع مسار (دايكسترا) بين نقطتين على شبكة الشوارع */
  function path(city, from, to) {
    var n = city.graph.n, adj = city.graph.adj, N = n.length;
    var srcs = nodeCandidates(city, from), dsts = nodeCandidates(city, to);
    var dist = new Array(N).fill(Infinity), prev = new Array(N).fill(-1), done = new Array(N).fill(false);
    var srcId = {}, dstId = {};
    srcs.forEach(function (s) { dist[s.id] = s.d; srcId[s.id] = 1; });
    dsts.forEach(function (t) { dstId[t.id] = t.d; });
    var endNode = -1;
    for (var it = 0; it < N; it++) {
      var u = -1, best = Infinity;
      for (var i = 0; i < N; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
      if (u < 0) break;
      done[u] = true;
      if (dstId[u] !== undefined) { endNode = u; break; }
      for (var e = 0; e < adj[u].length; e++) {
        var v = adj[u][e].to, nd = dist[u] + adj[u][e].len;
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
      }
    }
    var chain = [], cur = endNode;
    while (cur >= 0) { chain.unshift(cur); cur = prev[cur]; }
    var pts = [{ x: from.x, z: from.z }];
    for (var q = 0; q < chain.length; q++) pts.push({ x: n[chain[q]].x, z: n[chain[q]].z });
    pts.push({ x: to.x, z: to.z });
    /* شيل النقاط المكررة */
    var clean = [pts[0]];
    for (var c2 = 1; c2 < pts.length; c2++) {
      var l = clean[clean.length - 1];
      if (Math.hypot(pts[c2].x - l.x, pts[c2].z - l.z) > 1.5) clean.push(pts[c2]);
    }
    var len = 0;
    for (var p2 = 1; p2 < clean.length; p2++) len += Math.hypot(clean[p2].x - clean[p2 - 1].x, clean[p2].z - clean[p2 - 1].z);
    return { pts: clean, len: len };
  }

  var API = { generate: generate, onRoad: onRoad, path: path, nodeCandidates: nodeCandidates, NB: NB, PITCH: PITCH, ROADW: ROADW, WALK: WALK };
  g.City = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
/* كريزي كايرو — رسم الخامات والأشكال (كله بالكود، من غير أي ملفات) */
(function (g) {
  'use strict';
  var CE = g.CE, vrnd = g.vrnd;
  /* تكستشرات حقيقية CC0 (AmbientCG) بتتحمّل بعد ما اللعبة تبدأ، وبتتبدّل في
     مكانها من غير ما توقف أول فريم. ?lite=1 بيسيب التكستشر المرسوم بالإيد. */
  var IMG = {};
  function setImg(k, im) { IMG[k] = im; }
  function drawBase(x, S, key, tint) {
    var im = IMG[key];
    if (!im) return false;
    x.drawImage(im, 0, 0, S, S);
    if (tint) {
      x.globalCompositeOperation = 'multiply';
      x.fillStyle = tint;
      x.globalAlpha = 0.55;
      x.fillRect(0, 0, S, S);
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
    }
    return true;
  }

  function cv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function noise(ctx, w, h, amt) {
    var d = ctx.getImageData(0, 0, w, h), p = d.data;
    for (var i = 0; i < p.length; i += 4) {
      var n = (vrnd() - 0.5) * amt;
      p[i] += n; p[i + 1] += n; p[i + 2] += n;
    }
    ctx.putImageData(d, 0, 0);
  }

  /* واجهة عمارة: 256×256 = 3.4م × 3.4م */
  /* واجهة عمارة: شباك غاطس بعتبة وبروز، ستارة، بلكونة ببلاطة وظل تحتها،
     مكيف بقطرة وسخ تحته، وتنويع في الطوب/المحارة. ٥١٢ بدل ٢٥٦ عشان التفاصيل
     تبان والعربية هي مرجع المقياس. */
  function facadeTex(variant) {
    var S = 512, c = cv(S, S), x = c.getContext('2d');
    /* البلاستر بقى محايد: اللون بييجي من tint المبنى (بالِت القاهرة)،
       فالجار يقدر يبقى أخضر باهت واللي جنبه وردي محروق. قبل كده كل
       واجهة كانت شايلة لونها من التكستشر فالشارع كله طلع بني واحد. */
    var BASE = ['#d9cfc0', '#d6cbbd', '#dcd3c6', '#d4c9ba', '#d8cec2', '#d7ccc0'];
    var base = BASE[variant % 6];
    x.fillStyle = base; x.fillRect(0, 0, S, S);
    /* لو فيه بلاستر حقيقي: بيتحط كأساس وبيتلوّن بلون الواجهة، والمحارة والشبابيك بتترسم فوقه */
    if (!drawBase(x, S, 'plaster', base)) { /* مرسوم بالإيد */ }

    /* محارة: بقع فاتحة وغامقة + حبيبات */
    noise(x, S, S, 16);
    for (var p = 0; p < 26; p++) {
      x.fillStyle = 'rgba(255,255,255,' + (0.03 + vrnd() * 0.07) + ')';
      x.beginPath(); x.ellipse(vrnd() * S, vrnd() * S, 20 + vrnd() * 80, 12 + vrnd() * 48, vrnd() * 3, 0, 7); x.fill();
    }
    for (var q = 0; q < 20; q++) {
      x.fillStyle = 'rgba(60,45,30,' + (0.04 + vrnd() * 0.08) + ')';
      x.beginPath(); x.ellipse(vrnd() * S, vrnd() * S, 24 + vrnd() * 68, 16 + vrnd() * 40, vrnd() * 3, 0, 7); x.fill();
    }
    /* طوب باين تحت المحارة في حتت */
    x.strokeStyle = 'rgba(120,80,60,0.12)'; x.lineWidth = 2;
    for (var by = 0; by < S; by += 26) {
      x.beginPath(); x.moveTo(0, by); x.lineTo(S, by); x.stroke();
      for (var bx = (by / 26) % 2 ? 0 : 32; bx < S; bx += 64) {
        x.beginPath(); x.moveTo(bx, by); x.lineTo(bx, by + 26); x.stroke();
      }
    }

    /* الشباك: بروز حواليه، غاطس جوه.
       ٤ إيقاعات مختلفة (variant % 4) — نفس البلاستر والستارة، لكن الشباك
       بمقاس وقضبان وشيش مختلفين، عشان العمار اللي جنب بعضها ما تتشابهش. */
    var RHY = [
      { wx: 124, wy: 72, ww: 264, wh: 224, bars: 'cross' },
      { wx: 150, wy: 96, ww: 212, wh: 176, bars: 'lattice' },
      { wx: 56, wy: 112, ww: 400, wh: 148, bars: 'band' },
      { wx: 92, wy: 56, ww: 328, wh: 256, bars: 'shutter' }
    ][variant % 4];
    var wx = RHY.wx, wy = RHY.wy, ww = RHY.ww, wh = RHY.wh;
    x.fillStyle = 'rgba(255,255,255,0.10)'; x.fillRect(wx - 20, wy - 20, ww + 40, wh + 40);   /* بروز */
    x.fillStyle = 'rgba(40,32,24,0.42)'; x.fillRect(wx - 14, wy - 14, ww + 28, wh + 28);      /* غاطس */
    x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);
    var wg = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
    wg.addColorStop(0, '#31414d'); wg.addColorStop(0.45, '#5b7a8c'); wg.addColorStop(1, '#1b2229');
    x.fillStyle = wg; x.fillRect(wx, wy, ww, wh);
    /* انعكاس السما في النص */
    x.fillStyle = 'rgba(200,225,240,0.16)';
    x.beginPath(); x.moveTo(wx, wy + wh * 0.2); x.lineTo(wx + ww * 0.62, wy); x.lineTo(wx + ww * 0.38, wy + wh * 0.5); x.closePath(); x.fill();
    /* ضلف وقضبان: الشكل هو اللي بيفرّق الإيقاعات */
    if (RHY.bars === 'cross') {
      x.strokeStyle = 'rgba(235,240,245,0.42)'; x.lineWidth = 6;
      x.beginPath(); x.moveTo(wx + ww / 2, wy); x.lineTo(wx + ww / 2, wy + wh); x.stroke();
      x.beginPath(); x.moveTo(wx, wy + wh * 0.44); x.lineTo(wx + ww, wy + wh * 0.44); x.stroke();
    } else if (RHY.bars === 'lattice') {
      /* مشربية: شبكة قضبان رفيعة */
      x.strokeStyle = 'rgba(228,236,242,0.34)'; x.lineWidth = 3;
      for (var lb = 1; lb < 5; lb++) {
        x.beginPath(); x.moveTo(wx + ww * lb / 5, wy); x.lineTo(wx + ww * lb / 5, wy + wh); x.stroke();
      }
      for (var lb2 = 1; lb2 < 6; lb2++) {
        x.beginPath(); x.moveTo(wx, wy + wh * lb2 / 6); x.lineTo(wx + ww, wy + wh * lb2 / 6); x.stroke();
      }
    } else if (RHY.bars === 'band') {
      /* شباك عريض: قضيبين أفقيين بس، الزجاج بيملا */
      x.strokeStyle = 'rgba(235,240,245,0.38)'; x.lineWidth = 5;
      x.beginPath(); x.moveTo(wx, wy + wh * 0.34); x.lineTo(wx + ww, wy + wh * 0.34); x.stroke();
      x.beginPath(); x.moveTo(wx, wy + wh * 0.68); x.lineTo(wx + ww, wy + wh * 0.68); x.stroke();
    } else {
      /* ضلفتين خشب مقفولين على الجنبين */
      x.fillStyle = 'rgba(84,66,46,0.92)';
      x.fillRect(wx, wy, ww * 0.30, wh); x.fillRect(wx + ww * 0.70, wy, ww * 0.30, wh);
      x.strokeStyle = 'rgba(40,30,20,0.55)'; x.lineWidth = 3;
      for (var sl = 0; sl < 9; sl++) {
        var sy2 = wy + 10 + sl * (wh - 20) / 9;
        x.beginPath(); x.moveTo(wx + 4, sy2); x.lineTo(wx + ww * 0.30 - 4, sy2); x.stroke();
        x.beginPath(); x.moveTo(wx + ww * 0.70 + 4, sy2); x.lineTo(wx + ww - 4, sy2); x.stroke();
      }
    }
    x.strokeStyle = 'rgba(20,24,28,0.55)'; x.lineWidth = 2;
    x.strokeRect(wx, wy, ww, wh);

    /* ستارة على الجنبين */
    var shc = variant % 2 ? '#59684a' : '#6b4a2e';
    x.fillStyle = shc; x.fillRect(wx - 58, wy, 52, wh); x.fillRect(wx + ww + 6, wy, 52, wh);
    x.strokeStyle = 'rgba(0,0,0,0.32)'; x.lineWidth = 3;
    for (var l = 0; l < 12; l++) {
      x.beginPath(); x.moveTo(wx - 58, wy + 18 + l * 18); x.lineTo(wx - 6, wy + 18 + l * 18); x.stroke();
      x.beginPath(); x.moveTo(wx + ww + 6, wy + 18 + l * 18); x.lineTo(wx + ww + 58, wy + 18 + l * 18); x.stroke();
    }

    /* العتبة: حجر فاتح فوقه ظل، والوسخ بينزل منها */
    x.fillStyle = 'rgba(0,0,0,0.30)'; x.fillRect(wx - 24, wy + wh + 6, ww + 48, 10);
    x.fillStyle = '#cfc7b6'; x.fillRect(wx - 30, wy + wh + 14, ww + 60, 18);
    x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(wx - 30, wy + wh + 14, ww + 60, 4);
    for (var st = 0; st < 7; st++) {
      var sx2 = wx - 20 + vrnd() * (ww + 40);
      x.fillStyle = 'rgba(70,58,44,' + (0.05 + vrnd() * 0.08) + ')';
      x.fillRect(sx2, wy + wh + 32, 6 + vrnd() * 14, 20 + vrnd() * 60);
    }

    /* بلكونة: بلاطة + درابزين + ظل تحتها */
    x.fillStyle = 'rgba(30,28,26,0.94)'; x.fillRect(wx - 70, wy + wh + 40, ww + 140, 12);
    x.strokeStyle = 'rgba(28,26,24,0.88)'; x.lineWidth = 6;
    for (var b = 0; b < 18; b++) { x.beginPath(); x.moveTo(wx - 64 + b * 23, wy + wh + 40); x.lineTo(wx - 64 + b * 23, wy + wh + 96); x.stroke(); }
    x.beginPath(); x.moveTo(wx - 70, wy + wh + 96); x.lineTo(wx + ww + 70, wy + wh + 96); x.stroke();
    x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(wx - 70, wy + wh + 100, ww + 140, 14);

    /* مكيف: علبة بيضا بفتحة، وقطرة وسخ تحتها */
    if (variant % 3 !== 2) {
      x.fillStyle = '#e2e0da'; x.fillRect(wx + ww + 44, wy + wh - 58, 56, 46);
      x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(wx + ww + 50, wy + wh - 52, 44, 28);
      x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2; x.strokeRect(wx + ww + 44, wy + wh - 58, 56, 46);
      x.fillStyle = 'rgba(70,60,46,0.20)'; x.fillRect(wx + ww + 56, wy + wh - 12, 30, 22);
    }
    /* حبل غسيل */
    if (variant % 2 === 0) {
      x.strokeStyle = 'rgba(60,60,60,0.7)'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(wx - 70, wy + wh + 122); x.lineTo(wx + ww + 70, wy + wh + 118); x.stroke();
      var CL = ['#d94f4f', '#4f7fd9', '#e8d24f', '#f0f0f0', '#63c07a'];
      for (var cl = 0; cl < 5; cl++) { x.fillStyle = CL[cl]; x.fillRect(wx - 44 + cl * 62, wy + wh + 118, 30, 44); }
    }
    /* خطوط الأدوار */
    x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 3;
    for (var fy = 34; fy < S - 24; fy += 68) {
      x.beginPath(); x.moveTo(0, fy); x.lineTo(S, fy); x.stroke();
      x.fillStyle = 'rgba(0,0,0,0.06)'; x.fillRect(0, fy + 3, S, 18);
    }
    /* قاعدة العمارة: وسخ ورشح */
    x.fillStyle = 'rgba(90,78,62,0.55)'; x.fillRect(0, S - 18, S, 14);
    for (var gr = 0; gr < 12; gr++) {
      x.fillStyle = 'rgba(60,50,40,' + (0.05 + vrnd() * 0.08) + ')';
      x.fillRect(vrnd() * S, S - 60 - vrnd() * 40, 8 + vrnd() * 18, 60 + vrnd() * 40);
    }
    return c;
  }
  function shopTex() {
    var S = 256, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = '#c9c0ae'; x.fillRect(0, 0, S, S);
    noise(x, S, S, 14);
    x.fillStyle = '#b8452f'; x.fillRect(0, 0, S, 34);
    x.fillStyle = '#f0e6d2';
    for (var i = 0; i < 8; i++) x.fillRect(i * 32, 0, 16, 34);
    x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, 34, S, 5);
    var vg = x.createLinearGradient(0, 46, 0, S);
    vg.addColorStop(0, '#3a3630'); vg.addColorStop(0.5, '#5d564b'); vg.addColorStop(1, '#2b2823');
    x.fillStyle = vg; x.fillRect(14, 46, S - 28, S - 46);
    x.fillStyle = '#8d8b84'; x.fillRect(14, 46, S - 28, 54);
    x.strokeStyle = 'rgba(0,0,0,0.22)'; x.lineWidth = 2;
    for (var j = 0; j < 9; j++) { x.beginPath(); x.moveTo(14, 50 + j * 6); x.lineTo(S - 14, 50 + j * 6); x.stroke(); }
    x.fillStyle = 'rgba(230,222,205,0.85)'; x.fillRect(6, 40, 10, S - 40); x.fillRect(S - 16, 40, 10, S - 40);
    return c;
  }

  var SIGN_WORDS = ['كافيه الأندلس', 'صيدلية النور', 'بقالة الحاج سيد', 'ورشة حدادة', 'عصير مانجو', 'كشري التحرير',
    'مطعم الشرق', 'حلاق الأمل', 'مكتبة المعارف', 'فول وطعمية', 'جزارة الأسمر', 'موبايلات النصر',
    'أدوات منزلية', 'خياط رجالي', 'شاي وقهوة', 'مخبز التحرير'];
  function signAtlas() {
    var W = 1024, H = 512, c = cv(W, H), x = c.getContext('2d');
    var COLS = ['#8e2b20', '#12455e', '#1d5c37', '#6b3d10', '#2b2b6b', '#7a1636', '#0f4f4f', '#5b2a6b'];
    for (var i = 0; i < 16; i++) {
      var cx = (i % 4) * 256, cy = Math.floor(i / 4) * 128;
      x.fillStyle = COLS[i % COLS.length]; x.fillRect(cx + 2, cy + 2, 252, 124);
      x.strokeStyle = 'rgba(255,225,150,0.75)'; x.lineWidth = 4; x.strokeRect(cx + 8, cy + 8, 240, 112);
      x.fillStyle = '#ffe9b0';
      x.font = 'bold 44px "Noto Sans Arabic",Tahoma,Arial,sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(SIGN_WORDS[i], cx + 128, cy + 66, 228);
    }
    return c;
  }

  /* الأسفلت المصري: حصى، رقع إصلاح، خيوط قطران، وشقوق. مفيش علامات طريق هنا —
     العلامات هندسة في المشهد، والتكستشر بيلف على كل الطريق. */
  function roadTex() {
    var S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = '#4a4845'; x.fillRect(0, 0, S, S);
    if (drawBase(x, S, 'asphalt')) { noise(x, S, S, 14); }
    else noise(x, S, S, 30);
    /* حصى: نقط فاتحة وغامقة بمقاسات مختلفة */
    for (var g = 0; g < 2600; g++) {
      var gv = vrnd();
      x.fillStyle = gv > 0.5 ? 'rgba(150,146,138,' + (0.05 + vrnd() * 0.16) + ')'
                             : 'rgba(28,27,25,' + (0.06 + vrnd() * 0.20) + ')';
      var gr = 0.6 + vrnd() * 2.2;
      x.beginPath(); x.arc(vrnd() * S, vrnd() * S, gr, 0, 7); x.fill();
    }
    /* رقع إصلاح: مستطيلات أغمق بحدود مستقيمة — دي اللي بتقول «شارع متصلّح» */
    for (var pch = 0; pch < 7; pch++) {
      var px = vrnd() * S, py = vrnd() * S, pw = 40 + vrnd() * 120, ph = 26 + vrnd() * 90;
      x.fillStyle = 'rgba(30,30,30,' + (0.14 + vrnd() * 0.14) + ')';
      x.fillRect(px, py, pw, ph);
      x.strokeStyle = 'rgba(16,16,16,0.45)'; x.lineWidth = 2;
      x.strokeRect(px, py, pw, ph);
    }
    /* خيوط قطران: خطوط سودا منحنية زي اللي بتترش على الشقوق */
    for (var j = 0; j < 14; j++) {
      var sx = vrnd() * S, sy = vrnd() * S;
      x.strokeStyle = 'rgba(14,14,14,' + (0.25 + vrnd() * 0.3) + ')';
      x.lineWidth = 1.5 + vrnd() * 3;
      x.beginPath(); x.moveTo(sx, sy);
      for (var k = 0; k < 4; k++) { sx += (vrnd() - 0.5) * 90; sy += (vrnd() - 0.5) * 90; x.lineTo(sx, sy); }
      x.stroke();
    }
    /* شقوق رفيعة */
    for (var cr = 0; cr < 24; cr++) {
      var cx2 = vrnd() * S, cy2 = vrnd() * S;
      x.strokeStyle = 'rgba(10,10,10,' + (0.2 + vrnd() * 0.25) + ')';
      x.lineWidth = 0.7 + vrnd() * 1.1;
      x.beginPath(); x.moveTo(cx2, cy2);
      for (var c2 = 0; c2 < 5; c2++) { cx2 += (vrnd() - 0.5) * 46; cy2 += (vrnd() - 0.5) * 46; x.lineTo(cx2, cy2); }
      x.stroke();
    }
    /* بقع زيت وغبار */
    for (var i = 0; i < 26; i++) {
      x.fillStyle = 'rgba(12,12,12,' + (0.08 + vrnd() * 0.16) + ')';
      x.beginPath(); x.ellipse(vrnd() * S, vrnd() * S, 8 + vrnd() * 44, 5 + vrnd() * 22, vrnd() * 3, 0, 7); x.fill();
    }
    return c;
  }
  /* الرصيف: بلاط بحدود واضحة، وحواف مكسورة، ووسخ في الأركان */
  function walkTex() {
    var S = 512, c = cv(S, S), x = c.getContext('2d');
    x.fillStyle = '#b6afa1'; x.fillRect(0, 0, S, S);
    if (drawBase(x, S, 'paving')) { noise(x, S, S, 10); }
    else noise(x, S, S, 22);
    var T = 128;
    for (var ty = 0; ty < S; ty += T) for (var tx = 0; tx < S; tx += T) {
      var sh = 0.90 + vrnd() * 0.10;
      x.fillStyle = 'rgba(' + Math.round(182 * sh) + ',' + Math.round(175 * sh) + ',' + Math.round(161 * sh) + ',0.55)';
      x.fillRect(tx + 3, ty + 3, T - 6, T - 6);
      /* حدود غاطة: خط غامق فوق وخط فاتح تحته = إحساس بعمق البلاطة */
      x.strokeStyle = 'rgba(92,86,76,0.55)'; x.lineWidth = 3;
      x.strokeRect(tx + 2, ty + 2, T - 4, T - 4);
      x.strokeStyle = 'rgba(226,220,208,0.35)'; x.lineWidth = 1.5;
      x.strokeRect(tx + 5, ty + 5, T - 10, T - 10);
      /* كسر في الحرف */
      if (vrnd() < 0.35) {
        x.strokeStyle = 'rgba(70,64,56,0.5)'; x.lineWidth = 1.4;
        x.beginPath(); x.moveTo(tx + vrnd() * T, ty + 2); x.lineTo(tx + vrnd() * T, ty + 2 + vrnd() * 22); x.stroke();
      }
      /* وسخ في الأركان */
      for (var d = 0; d < 3; d++) {
        x.fillStyle = 'rgba(74,66,56,' + (0.04 + vrnd() * 0.07) + ')';
        x.beginPath(); x.arc(tx + vrnd() * T, ty + vrnd() * T, 4 + vrnd() * 14, 0, 7); x.fill();
      }
    }
    return c;
  }
  function shadowTex() {
    var S = 64, c = cv(S, S), x = c.getContext('2d');
    var gr = x.createRadialGradient(32, 32, 1, 32, 32, 30);
    gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.80)');
    gr.addColorStop(0.72, 'rgba(0,0,0,0.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    return c;
  }
  /* السما: تدرّج واحد ناعم من الأزرق فوق لهواية دافية عند الأفق (نفس لون
     الضباب 0.88/0.85/0.78 عشان العمار البعيدة تذوب فيه)، وسحاب رفيع خطوط
     باهتة. قاعدة ثابتة: مفيش ولا بكسل في السما بيوصل ٢٥٥ — الأبيض المتشبّع
     في السما هو أول حاجة العين بتشوفها وبيخلّي المنظر رخيص. */
  function skyTex() {
    var S = 512, c = cv(S, S), x = c.getContext('2d');
    var g2 = x.createLinearGradient(0, 0, 0, S);
    /* مغرب: أزرق غامق فوق، ورمادي بنفسجي في النص، وبرتقالي ترابي عند الأفق.
       الخط الفاصل (0.5) هو الأفق، وتحته لون الأرض البعيد. */
    g2.addColorStop(0.00, '#0d1c3e');
    g2.addColorStop(0.10, '#142a52');
    g2.addColorStop(0.22, '#22406b');
    g2.addColorStop(0.32, '#2f4a7c');
    g2.addColorStop(0.395, '#4e5b88');
    g2.addColorStop(0.445, '#8f6e7c');
    g2.addColorStop(0.478, '#d29a6e');
    g2.addColorStop(0.497, '#e8ab6a');
    g2.addColorStop(0.500, '#d99a5e');
    /* الطرف اللي بيتشال في آخر الشارع كان كريمي فاتح، فالشارع كان بيخلص في نور.
       درجتين أغمق وأبرد عند الأفق: الشارع بيخلص في عمارة، والسما فوق لسه زرقا. */
    g2.addColorStop(0.560, '#a87a52');
    g2.addColorStop(0.720, '#8a6446');
    g2.addColorStop(1.000, '#6d5138');
    x.fillStyle = g2; x.fillRect(0, 0, S, S);
    /* سحاب: بقع ناعمة بتدرّج طويل. العين بتقرا المنطقة اللي قيمتها ثابتة
       كخرم في السما مش كسحابة، فمفيش هنا أي بقعة بلون واحد — كل بقعة بتتحرك
       على ٥ درجات شفافية. مرتين: بنك كبير بيغطي السما كلها (تغيّر واسع
       يمنع أي رقعة ثابتة)، وسحابات أصغر فوقه (شكل). */
    function puff(cx2, cy2, rx2, ry2, a0) {
      var cg = x.createRadialGradient(cx2, cy2, 1, cx2, cy2, rx2);
      cg.addColorStop(0.00, 'rgba(247,250,253,' + a0.toFixed(3) + ')');
      cg.addColorStop(0.30, 'rgba(244,248,252,' + (a0 * 0.72).toFixed(3) + ')');
      cg.addColorStop(0.58, 'rgba(240,245,250,' + (a0 * 0.40).toFixed(3) + ')');
      cg.addColorStop(0.80, 'rgba(236,242,248,' + (a0 * 0.16).toFixed(3) + ')');
      cg.addColorStop(1.00, 'rgba(232,240,246,0)');
      x.save(); x.translate(cx2, cy2); x.scale(1, ry2 / rx2); x.translate(-cx2, -cy2);
      x.fillStyle = cg; x.beginPath(); x.arc(cx2, cy2, rx2, 0, 7); x.fill(); x.restore();
      var uy = cy2 + ry2 * 0.7;
      var ug = x.createRadialGradient(cx2, uy, 1, cx2, uy, rx2 * 0.85);
      ug.addColorStop(0.00, 'rgba(132,154,182,' + (a0 * 0.55).toFixed(3) + ')');
      ug.addColorStop(0.55, 'rgba(132,154,182,' + (a0 * 0.20).toFixed(3) + ')');
      ug.addColorStop(1.00, 'rgba(132,154,182,0)');
      x.save(); x.translate(cx2, uy); x.scale(1, ry2 / rx2); x.translate(-cx2, -uy);
      x.fillStyle = ug; x.beginPath(); x.arc(cx2, uy, rx2 * 0.85, 0, 7); x.fill(); x.restore();
    }
    /* البنك: تغيّر واسع على السما كلها */
    for (var b2 = 0; b2 < 5; b2++) {
      puff(S * (0.02 + vrnd() * 0.96), S * (0.16 + vrnd() * 0.24),
        200 + vrnd() * 120, 60 + vrnd() * 50, 0.05 + vrnd() * 0.04);
    }
    /* السحابات: شكل */
    for (var i = 0; i < 9; i++) {
      puff(S * (0.02 + vrnd() * 0.96), S * (0.20 + vrnd() * 0.26),
        70 + vrnd() * 130, 18 + vrnd() * 28, 0.30 + vrnd() * 0.13);
    }
    /* وهج الشمس الواطية على ناحية الشمس (يمين الأفق) — ده اللي بيقول «مغرب» */
    var sg = x.createRadialGradient(S * 0.78, S * 0.49, 1, S * 0.78, S * 0.49, S * 0.55);
    sg.addColorStop(0.00, 'rgba(255,196,120,0.55)');
    sg.addColorStop(0.35, 'rgba(255,166,92,0.26)');
    sg.addColorStop(0.70, 'rgba(240,140,80,0.08)');
    sg.addColorStop(1.00, 'rgba(240,140,80,0)');
    x.fillStyle = sg; x.fillRect(0, 0, S, S * 0.5);
    /* دِثر خفيف يمنع الشرايط (banding) على ٣٦٠px */
    noise(x, S, S, 5);
    return c;
  }
  function beamTex() {
    var W = 64, H = 128, c = cv(W, H), x = c.getContext('2d');
    var g = x.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, 'rgba(255,236,170,0.95)');
    g.addColorStop(0.35, 'rgba(255,214,110,0.55)');
    g.addColorStop(0.75, 'rgba(255,200,90,0.18)');
    g.addColorStop(1, 'rgba(255,200,90,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    var hg = x.createLinearGradient(0, 0, W, 0);
    hg.addColorStop(0, 'rgba(0,0,0,1)');
    hg.addColorStop(0.22, 'rgba(0,0,0,0)');
    hg.addColorStop(0.78, 'rgba(0,0,0,0)');
    hg.addColorStop(1, 'rgba(0,0,0,1)');
    x.globalCompositeOperation = 'destination-out';
    x.fillStyle = hg; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'source-over';
    return c;
  }
  /* هالة الشمس: توهّج بس، من غير قرص ولا لب أبيض */
  function sunTex() {
    var S = 128, c = cv(S, S), x = c.getContext('2d');
    var g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0.00, 'rgba(255,236,202,0.40)');
    g.addColorStop(0.16, 'rgba(255,230,188,0.32)');
    g.addColorStop(0.36, 'rgba(255,219,166,0.19)');
    g.addColorStop(0.60, 'rgba(255,209,148,0.08)');
    g.addColorStop(1.00, 'rgba(255,203,142,0)');
    x.fillStyle = g; x.beginPath(); x.arc(64, 64, 64, 0, 7); x.fill();
    return c;
  }
  function bigSignTex() {
    var W = 1024, H = 512, c = cv(W, H), x = c.getContext('2d');
    var WORDS = ['كشري التحرير', 'صيدلية النور', 'موبايلات النصر', 'بوفيه القاهرة'];
    var COLS = ['#c0392b', '#1b5e8c', '#1d6b3a', '#7a4a12'];
    for (var i = 0; i < 4; i++) {
      var cx = (i % 2) * 512, cy = Math.floor(i / 2) * 256;
      x.fillStyle = COLS[i]; x.fillRect(cx + 2, cy + 2, 508, 252);
      x.strokeStyle = 'rgba(255,240,190,0.9)'; x.lineWidth = 8; x.strokeRect(cx + 14, cy + 14, 484, 228);
      x.fillStyle = '#fff6d8';
      x.font = 'bold 96px "Noto Sans Arabic",Tahoma,Arial,sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(WORDS[i], cx + 256, cy + 132, 450);
    }
    return c;
  }

  function spriteAtlas() {
    var W = 512, c = cv(W, W), x = c.getContext('2d');
    x.clearRect(0, 0, W, W);
    function cell(i) { return { x: (i % 4) * 128, y: Math.floor(i / 4) * 128 }; }
    var k = cell(0);
    x.save(); x.translate(k.x + 64, k.y + 122);
    for (var i = 0; i < 9; i++) { x.fillStyle = i % 2 ? '#6b5136' : '#7d6141'; x.fillRect(-8, -i * 12 - 12, 16, 12); }
    for (var m = 0; m < 9; m++) {
      x.save(); x.rotate(-1.15 + m * 0.29); x.fillStyle = m % 2 ? '#2f6b34' : '#3f8a3c';
      x.beginPath(); x.ellipse(0, -30, 9, 30, 0, 0, 7); x.fill(); x.restore();
    }
    x.restore();
    k = cell(1);
    x.fillStyle = '#c9a227'; x.fillRect(k.x + 14, k.y + 96, 100, 22);
    x.fillStyle = '#8a6b1f'; x.fillRect(k.x + 10, k.y + 116, 108, 8);
    x.fillStyle = '#2f2f2f'; x.beginPath(); x.arc(k.x + 34, k.y + 126, 9, 0, 7); x.fill();
    x.beginPath(); x.arc(k.x + 94, k.y + 126, 9, 0, 7); x.fill();
    x.fillStyle = '#e8e2d0'; x.beginPath(); x.moveTo(k.x + 64, k.y + 26); x.lineTo(k.x + 8, k.y + 58); x.lineTo(k.x + 120, k.y + 58); x.closePath(); x.fill();
    x.fillStyle = '#d94f3d'; x.beginPath(); x.moveTo(k.x + 64, k.y + 18); x.lineTo(k.x + 14, k.y + 44); x.lineTo(k.x + 114, k.y + 44); x.closePath(); x.fill();
    x.fillStyle = '#3b3b3b'; x.fillRect(k.x + 61, k.y + 44, 6, 54);
    x.fillStyle = '#e8a020';
    for (var q = 0; q < 6; q++) { x.beginPath(); x.arc(k.x + 26 + q * 15, k.y + 90, 7, 0, 7); x.fill(); }
    k = cell(2);
    x.fillStyle = '#2f5d8a'; x.fillRect(k.x + 22, k.y + 40, 84, 84);
    x.fillStyle = '#e8e2d0'; x.fillRect(k.x + 18, k.y + 32, 92, 12);
    x.fillStyle = '#1b2a38'; x.fillRect(k.x + 34, k.y + 56, 60, 38);
    x.fillStyle = '#f0c040'; x.fillRect(k.x + 28, k.y + 100, 72, 18);
    x.fillStyle = '#2b2b2b'; x.font = 'bold 15px Tahoma'; x.textAlign = 'center';
    x.fillText('كشري', k.x + 64, k.y + 114);
    k = cell(3);
    x.fillStyle = '#4a5b3a'; x.fillRect(k.x + 44, k.y + 74, 40, 46);
    x.fillStyle = '#39482d'; x.fillRect(k.x + 40, k.y + 66, 48, 10);
    var PCOL = [['#f2f2ee', '#f8f6ee'], ['#3f7fd0', '#f0e6cc'], ['#e07b39', '#f6efdc'], ['#d94f7a', '#f8f2e4']];
    for (var p = 0; p < 4; p++) {
      var kk = cell(4 + p);
      x.fillStyle = PCOL[p][0]; x.fillRect(kk.x + 50, kk.y + 52, 28, 40);
      x.fillStyle = '#c89b6a'; x.beginPath(); x.arc(kk.x + 64, kk.y + 40, 13, 0, 7); x.fill();
      x.fillStyle = '#2a2a2a'; x.fillRect(kk.x + 52, kk.y + 32, 24, 8);
      x.fillStyle = PCOL[p][1]; x.fillRect(kk.x + 50, kk.y + 90, 11, 26); x.fillRect(kk.x + 67, kk.y + 90, 11, 26);
    }
    k = cell(8);
    x.fillStyle = '#e0d6bd'; x.fillRect(k.x + 54, k.y + 40, 20, 88);
    x.fillStyle = '#cfc3a8'; x.fillRect(k.x + 42, k.y + 56, 44, 10); x.fillRect(k.x + 44, k.y + 88, 40, 10);
    x.fillStyle = '#2f6b4a'; x.beginPath(); x.moveTo(k.x + 64, k.y + 8); x.lineTo(k.x + 46, k.y + 38); x.lineTo(k.x + 82, k.y + 38); x.closePath(); x.fill();
    k = cell(9);
    x.fillStyle = '#d8d2c4'; x.fillRect(k.x + 40, k.y + 56, 48, 46);
    x.fillStyle = '#b9b3a6'; x.fillRect(k.x + 36, k.y + 48, 56, 9);
    x.fillStyle = '#8d8b84'; x.fillRect(k.x + 46, k.y + 100, 8, 14); x.fillRect(k.x + 74, k.y + 100, 8, 14);
    k = cell(10);
    x.fillStyle = '#5a5a5a'; x.fillRect(k.x + 60, k.y + 30, 8, 98);
    x.fillStyle = '#7a7a7a'; x.fillRect(k.x + 40, k.y + 24, 48, 8);
    x.fillStyle = '#ffe9a0'; x.fillRect(k.x + 42, k.y + 32, 16, 7);
    k = cell(11);
    x.fillStyle = '#c0392b'; x.fillRect(k.x + 10, k.y + 40, 108, 18);
    x.fillStyle = '#f0e6d2';
    for (var s2 = 0; s2 < 6; s2++) x.fillRect(k.x + 10 + s2 * 18, k.y + 40, 9, 18);
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(k.x + 10, k.y + 58, 108, 4);
    k = cell(12);
    x.fillStyle = '#f2f0e6'; x.beginPath(); x.moveTo(k.x + 64, k.y + 20); x.lineTo(k.x + 96, k.y + 100); x.lineTo(k.x + 32, k.y + 100); x.closePath(); x.fill();
    x.fillStyle = '#8a6b3f'; x.fillRect(k.x + 18, k.y + 100, 92, 12);
    k = cell(13);
    x.fillStyle = '#6b6b6b'; x.fillRect(k.x + 60, k.y + 40, 8, 88);
    x.fillStyle = '#1d5c37'; x.fillRect(k.x + 26, k.y + 20, 76, 26);
    x.fillStyle = '#ffe9b0'; x.font = 'bold 14px Tahoma'; x.textAlign = 'center';
    x.fillText('شارع شريف', k.x + 64, k.y + 38);
    return c;
  }

  /* ------- أشكال المدينة ------- */

  /* تقسيم ميش ثابت لخلايا بالأرضية: كل مثلث بيروح للخلية اللي مركزه فيها،
     والرؤوس بتتعاد فهرستها لكل خلية (الرأس المشترك يفضل مشترك جوه الخلية)
     عشان الكارت يفضل يستفيد من الكاش. الهدف: نقدر نشيل الخلايا البعيدة
     وقت الرسم — ٨٠٪ من مثلثات الأرضية بره ١٤٠ متر من الكاميرا.
     المجموع لازم يفضل زي ما هو بالظبط: مفيش مثلث بيضيع ومفيش مثلث بيتكرر. */
  /* تقسيم ميش الأرضية لقسمين: الرصف والعلامات (y ≤ 1.5) وتفاصيل الواجهات
     (بلكونات، تكييفات، خزانات، دشوش — فوق ١٫٥ متر). ٩٤٪ من مثلثات الميش ده
     تفاصيل واجهات مش أرضية، ودي مش بتتشاف من بعد ٥٥ متر. */
  function splitFlatByHeight(mb, yCut) {
    var lo = new CE.MB(), hi = new CE.MB();
    var mapLo = {}, mapHi = {};
    function copy(dst, map, vi) {
      var m = map[vi];
      if (m !== undefined) return m;
      m = dst.v;
      map[vi] = m;
      dst.vtx(mb.p[vi * 3], mb.p[vi * 3 + 1], mb.p[vi * 3 + 2],
        mb.n[vi * 3], mb.n[vi * 3 + 1], mb.n[vi * 3 + 2],
        mb.uv[vi * 2], mb.uv[vi * 2 + 1],
        [mb.c[vi * 3], mb.c[vi * 3 + 1], mb.c[vi * 3 + 2]]);
      return m;
    }
    for (var t = 0; t + 2 < mb.i.length; t += 3) {
      var a = mb.i[t], b = mb.i[t + 1], c = mb.i[t + 2];
      var maxY = Math.max(mb.p[a * 3 + 1], mb.p[b * 3 + 1], mb.p[c * 3 + 1]);
      var dst = maxY > yCut ? hi : lo, map = maxY > yCut ? mapHi : mapLo;
      dst.i.push(copy(dst, map, a), copy(dst, map, b), copy(dst, map, c));
    }
    return { ground: lo, detail: hi };
  }
  function splitMesh(mb, cell) {
    var MBx = CE.MB;
    var map = {}, out = [];
    for (var t = 0; t + 2 < mb.i.length; t += 3) {
      var ia = mb.i[t], ib = mb.i[t + 1], ic = mb.i[t + 2];
      var cx = (mb.p[ia * 3] + mb.p[ib * 3] + mb.p[ic * 3]) / 3;
      var cz = (mb.p[ia * 3 + 2] + mb.p[ib * 3 + 2] + mb.p[ic * 3 + 2]) / 3;
      var key = Math.floor(cx / cell) + '|' + Math.floor(cz / cell);
      var ch = map[key];
      if (!ch) { ch = map[key] = { mb: new MBx(), remap: {}, x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 }; out.push(ch); }
      var tri = [ia, ib, ic];
      for (var k = 0; k < 3; k++) {
        var old = tri[k], nw = ch.remap[old];
        if (nw === undefined) {
          nw = ch.mb.v;
          ch.remap[old] = nw;
          ch.mb.vtx(mb.p[old * 3], mb.p[old * 3 + 1], mb.p[old * 3 + 2],
            mb.n[old * 3], mb.n[old * 3 + 1], mb.n[old * 3 + 2],
            mb.uv[old * 2], mb.uv[old * 2 + 1],
            [mb.c[old * 3], mb.c[old * 3 + 1], mb.c[old * 3 + 2]]);
        }
        ch.mb.i.push(nw);
        var vx = mb.p[old * 3], vz = mb.p[old * 3 + 2];
        if (vx < ch.x0) ch.x0 = vx; if (vx > ch.x1) ch.x1 = vx;
        if (vz < ch.z0) ch.z0 = vz; if (vz > ch.z1) ch.z1 = vz;
      }
    }
    return out;
  }
  function buildCity(gl, r, city) {
    var MB = CE.MB;
    var fac = [new MB(), new MB(), new MB(), new MB(), new MB(), new MB()], shop = new MB(), sign = new MB(), big = new MB();
    var road = new MB(), walk = new MB(), flat = new MB(), spr = new MB();
    var ext = 1500;
    road.planeY(city.size / 2, city.size / 2, ext, ext, 0, [0.55, 0.54, 0.5], 12);
    /* ضواحي بعيدة على الأفق */
    for (var sb = 0; sb < 70; sb++) {
      var ang = (sb / 70) * Math.PI * 2 + vrnd() * 0.05;
      var rad = 380 + vrnd() * 260;
      var sx3 = city.size / 2 + Math.cos(ang) * rad, sz3 = city.size / 2 + Math.sin(ang) * rad;
      var sw3 = 14 + vrnd() * 26, sh3 = 10 + vrnd() * 30;
      fac[sb % 6].box(sx3, 0, sz3, sw3, sh3, sw3, [0.82, 0.8, 0.76], { tu: 3.4, tv: 3.4, top: [0.6, 0.6, 0.58] });
    }
    var i, j;
    for (i = 0; i < city.blocks.length; i++) {
      var bk = city.blocks[i];
      var w = bk.x1 - bk.x0, d = bk.z1 - bk.z0;
      walk.planeY((bk.x0 + bk.x1) / 2, (bk.z0 + bk.z1) / 2, w, d, 0.18, [1, 1, 1], 3.2);
      flat.box((bk.x0 + bk.x1) / 2, 0, bk.z0, w, 0.22, 0.45, [0.74, 0.72, 0.68], { skip: 'xy' });
      flat.box((bk.x0 + bk.x1) / 2, 0, bk.z1, w, 0.22, 0.45, [0.74, 0.72, 0.68], { skip: 'xy' });
      flat.box(bk.x0, 0, (bk.z0 + bk.z1) / 2, 0.45, 0.22, d, [0.74, 0.72, 0.68], { skip: 'zy' });
      flat.box(bk.x1, 0, (bk.z0 + bk.z1) / 2, 0.45, 0.22, d, [0.74, 0.72, 0.68], { skip: 'zy' });
    }
    /* ---------- حياة على الرصيف ----------
       الكاميرا واطية وبتشوف الرصيف قبل أي حاجة على السطح: صناديق وبسطات
       وأكشاك صغيرة على حرف الرصيف، في ميش التفاصيل (بيتقص على ٥٥ متر). */
    for (i = 0; i < city.blocks.length; i++) {
      var bk2 = city.blocks[i];
      var CRATE = [[0.62, 0.44, 0.26], [0.72, 0.52, 0.30], [0.44, 0.52, 0.40], [0.70, 0.32, 0.26], [0.58, 0.58, 0.56]];
      for (var cs = bk2.x0 + 3; cs < bk2.x1 - 3; cs += 7 + vrnd() * 6) {
        if (vrnd() < 0.55) continue;
        var side2 = vrnd() < 0.5 ? 1 : -1;
        var cz2 = side2 > 0 ? bk2.z0 + 1.1 : bk2.z1 - 1.1;
        var nb2 = 1 + Math.floor(vrnd() * 3);
        for (var cq = 0; cq < nb2; cq++) {
          var bw2 = 0.45 + vrnd() * 0.5, bh2 = 0.35 + vrnd() * 0.55, bd2 = 0.45 + vrnd() * 0.45;
          flat.box(cs + (vrnd() - 0.5) * 1.6, 0.24, cz2 + (vrnd() - 0.5) * 0.7, bw2, bh2, bd2,
            CRATE[Math.floor(vrnd() * CRATE.length)], {});
        }
        /* بسطة: طاولة قصيرة + مظلة صغيرة فوقها */
        if (vrnd() < 0.3) {
          var tX = cs + (vrnd() - 0.5) * 2.0;
          flat.box(tX, 0.24, cz2, 1.5, 0.72, 0.8, [0.52, 0.36, 0.22], {});
          flat.box(tX, 1.0, cz2, 2.0, 0.10, 1.2, [0.78, 0.30, 0.24], { top: [0.86, 0.36, 0.28] });
        }
      }
    }
    /* خطوط الشوارع */
    var P = city.pitch, RW = city.roadW;
    for (j = 0; j <= city.nb; j++) {
      for (i = 0; i < city.nb; i++) {
        var x0 = i * P + RW / 2 + 2, x1 = (i + 1) * P - RW / 2 - 2;
        for (var t = x0; t < x1; t += 6) {
          flat.planeY(t + 1.5, j * P, 3, 0.22, 0.10, [0.92, 0.9, 0.84], 1);
        }
        flat.planeY((x0 + x1) / 2, j * P - RW / 2 + 0.5, x1 - x0, 0.16, 0.10, [0.9, 0.88, 0.8], 1);
        flat.planeY((x0 + x1) / 2, j * P + RW / 2 - 0.5, x1 - x0, 0.16, 0.10, [0.9, 0.88, 0.8], 1);
      }
    }
    for (i = 0; i <= city.nb; i++) {
      for (j = 0; j < city.nb; j++) {
        var z0 = j * P + RW / 2 + 2, z1 = (j + 1) * P - RW / 2 - 2;
        for (var t2 = z0; t2 < z1; t2 += 6) flat.planeY(i * P, t2 + 1.5, 0.22, 3, 0.10, [0.92, 0.9, 0.84], 1);
        flat.planeY(i * P - RW / 2 + 0.5, (z0 + z1) / 2, 0.16, z1 - z0, 0.10, [0.9, 0.88, 0.8], 1);
        flat.planeY(i * P + RW / 2 - 0.5, (z0 + z1) / 2, 0.16, z1 - z0, 0.10, [0.9, 0.88, 0.8], 1);
      }
    }
    /* خطوط عبور عند التقاطعات */
    for (j = 0; j <= city.nb; j++) for (i = 0; i <= city.nb; i++) {
      var cx = i * P, cz = j * P;
      for (var s = -RW / 2 + 1.2; s < RW / 2 - 0.8; s += 1.7) {
        flat.planeY(cx + s, cz - RW / 2 - 1.2, 0.8, 2.2, 0.11, [0.95, 0.94, 0.9], 1);
        flat.planeY(cx + s, cz + RW / 2 + 1.2, 0.8, 2.2, 0.11, [0.95, 0.94, 0.9], 1);
        flat.planeY(cx - RW / 2 - 1.2, cz + s, 2.2, 0.8, 0.11, [0.95, 0.94, 0.9], 1);
        flat.planeY(cx + RW / 2 + 1.2, cz + s, 2.2, 0.8, 0.11, [0.95, 0.94, 0.9], 1);
      }
    }
    /* مطبات */
    for (i = 0; i < city.bumps.length; i++) {
      var bp = city.bumps[i];
      flat.planeY(bp.x, bp.z, bp.w, 1.5, 0.07, [0.85, 0.75, 0.2], 1);
      for (var zz = -bp.w / 2 + 0.6; zz < bp.w / 2; zz += 1.4) flat.planeY(bp.x + zz, bp.z, 0.7, 1.5, 0.08, [0.2, 0.2, 0.2], 1);
    }
    /* أسلاك كهربا بين العمارات */
    for (j = 0; j <= city.nb; j++) for (i = 0; i < city.nb; i++) {
      if (vrnd() > 0.55) continue;
      var wx0 = i * P + RW / 2 + 3, wx1 = (i + 1) * P - RW / 2 - 3;
      var wy = 8 + vrnd() * 3;
      /* أسلاك الكهربا: skip:'xyz' معناه صفر أوجه — مقصودة. سماكتها ٧ سم،
         يعني أقل من بكسل واحد على ٣٦٠ من أي مسافة بتشوفها. مش بنرسمها بدل
         ما ندفع ألف علبة مش هتترسم. */
      flat.box((wx0 + wx1) / 2, wy, j * P + (vrnd() - 0.5) * 3, wx1 - wx0, 0.07, 0.07, [0.10, 0.10, 0.12], { skip: 'xyz' });
    }
    for (i = 0; i <= city.nb; i++) for (j = 0; j < city.nb; j++) {
      if (vrnd() > 0.55) continue;
      var wz0 = j * P + RW / 2 + 3, wz1 = (j + 1) * P - RW / 2 - 3;
      var wy2 = 8 + vrnd() * 3;
      flat.box(i * P + (vrnd() - 0.5) * 3, wy2, (wz0 + wz1) / 2, 0.07, 0.07, wz1 - wz0, [0.10, 0.10, 0.12], { skip: 'xyz' });
    }
    /* المباني */
    for (i = 0; i < city.buildings.length; i++) {
      var b = city.buildings[i];
      var bw = b.x1 - b.x0, bd = b.z1 - b.z0, bcx = (b.x0 + b.x1) / 2, bcz = (b.z0 + b.z1) / 2;
      /* اللون جاي من المدينة (city.js) مش من العشوائية هنا: التوزيع بالموقع
         بيضمن إن الجارين يختلفوا في اللون والدرجة، والعشوائية كانت بتسمح
         بمبنى جنب مبنى بنفس اللون — والشارع كان بيقرا حيطة واحدة متكررة. */
      var tint = (b.tint || [0.86, 0.78, 0.64]).slice();
      fac[b.variant].box(bcx, 0.18, bcz, bw, b.h, bd, tint, { tu: 3.4, tv: 3.4, top: [0.62, 0.6, 0.56] });
      /* كرانيش السطح */
      /* تفاصيل السطح بتختلف مع الواجهة: كرنيش / سور سطحي / حرف فاتح */
      if (b.variant % 3 === 0) {
        flat.box(bcx, b.h + 0.18, bcz, bw + 0.5, 0.7, bd + 0.5, [0.72, 0.69, 0.62], { skip: 'y', bottom: true });
      } else if (b.variant % 3 === 1) {
        flat.box(bcx, b.h + 0.18, bcz, bw + 0.3, 1.15, bd + 0.3, [0.60, 0.56, 0.50], { skip: 'y', bottom: true });
        flat.box(bcx, b.h + 1.33, bcz, bw + 0.42, 0.12, bd + 0.42, [0.78, 0.75, 0.68], { skip: 'y', bottom: true });
      } else {
        flat.box(bcx, b.h + 0.62, bcz, bw + 0.62, 0.30, bd + 0.62, [0.87, 0.84, 0.77], { skip: 'y', bottom: true });
      }

      /* ---------- سور السطح: السيلويت هو اللي بيتقري من بعيد ---------- */
      var roofY = b.h + 0.18;
      var ph = 0.75 + (b.variant % 3) * 0.25;
      var pcol = [0.74, 0.71, 0.64];
      if (b.variant % 4 !== 3) {
        flat.box(bcx, roofY, b.z0 + 0.16, bw, ph, 0.32, pcol, { skip: 'xy' });
        flat.box(bcx, roofY, b.z1 - 0.16, bw, ph, 0.32, pcol, { skip: 'xy' });
        flat.box(b.x0 + 0.16, roofY, bcz, 0.32, ph, bd, pcol, { skip: 'zy' });
        flat.box(b.x1 - 0.16, roofY, bcz, 0.32, ph, bd, pcol, { skip: 'zy' });
      }
      /* بيت السلّم: علبة أعلى من السور */
      if (vrnd() < 0.55) {
        var shx = b.x0 + 1.6 + vrnd() * Math.max(0.1, bw - 3.6);
        var shz = b.z0 + 1.6 + vrnd() * Math.max(0.1, bd - 3.6);
        flat.box(shx, roofY, shz, 2.0, 1.7 + vrnd() * 0.9, 2.3, [0.70, 0.67, 0.60], { skip: 'y' });
      }
      /* خزانات مية: علبة على أربع رجلين — الشكل اللي كل سطح في القاهرة فيه */
      var tanks = b.variant % 3 === 0 ? 2 : 1;
      for (var tk = 0; tk < tanks; tk++) {
        if (vrnd() < 0.25) continue;
        var tkx2 = b.x0 + 1.4 + vrnd() * Math.max(0.1, bw - 2.8);
        var tkz2 = b.z0 + 1.4 + vrnd() * Math.max(0.1, bd - 2.8);
        var tkY = roofY + 0.55;
        flat.box(tkx2, roofY, tkz2, 0.16, 0.55, 0.16, [0.34, 0.33, 0.31], { skip: 'y' });
        flat.box(tkx2 + 0.5, roofY, tkz2, 0.16, 0.55, 0.16, [0.34, 0.33, 0.31], { skip: 'y' });
        flat.box(tkx2 + 0.25, tkY, tkz2 + 0.25, 1.35, 1.15, 1.35, [0.86, 0.84, 0.78], { top: [0.62, 0.60, 0.55] });
      }
      /* دش + ماست هوائي */
      var nDish = vrnd() < 0.45 ? 2 : 1;
      for (var di = 0; di < nDish; di++) {
        var dx2 = b.x1 - 1.2 - vrnd() * 1.9, dz2 = b.z1 - 1.2 - vrnd() * 1.9;
        flat.box(dx2, roofY, dz2, 0.12, 1.1, 0.12, [0.30, 0.30, 0.32], { skip: 'y' });
        flat.box(dx2, roofY + 1.05, dz2, 1.15, 0.10, 1.15, [0.90, 0.90, 0.88], { skip: 'y', bottom: true });
      }
      if (vrnd() < 0.5) {
        var ax2 = b.x0 + 1.2 + vrnd() * 2.0, az2 = b.z1 - 1.2 - vrnd() * 2.0;
        var ah = 1.8 + vrnd() * 2.6;
        flat.box(ax2, roofY, az2, 0.09, ah, 0.09, [0.26, 0.26, 0.28], { skip: 'y' });
        flat.box(ax2, roofY + ah * 0.6, az2, 0.9, 0.07, 0.07, [0.26, 0.26, 0.28], { skip: 'y' });
      }

      /* ---------- كتلة على كتلة: علبة أصغر فوق السطح ---------- */
      if (b.variant % 3 === 2 && bw > 9 && bd > 9) {
        var upW = bw * (0.45 + vrnd() * 0.2), upD = bd * (0.45 + vrnd() * 0.2);
        var upH = 2.6 + vrnd() * 4.4;
        var upX = b.x0 + upW / 2 + vrnd() * Math.max(0.1, bw - upW);
        var upZ = b.z0 + upD / 2 + vrnd() * Math.max(0.1, bd - upD);
        fac[b.variant].box(upX, roofY, upZ, upW, upH, upD, tint, { tu: 3.4, tv: 3.4, top: [0.62, 0.6, 0.56] });
        flat.box(upX, roofY + upH, upZ, upW + 0.35, 0.28, upD + 0.35, [0.80, 0.77, 0.70], { skip: 'y', bottom: true });
        if (vrnd() < 0.6) flat.box(upX + upW * 0.2, roofY + upH + 0.28, upZ, 1.0, 1.0, 1.0, [0.84, 0.82, 0.76]);
      }
      /* دور أرضي محلات + لافتة على الواجهات المطلة على الشارع */
      var faces = [
        { nx: 0, nz: -1, len: bw, x: bcx, z: b.z0 },
        { nx: 0, nz: 1, len: bw, x: bcx, z: b.z1 },
        { nx: -1, nz: 0, len: bd, x: b.x0, z: bcz },
        { nx: 1, nz: 0, len: bd, x: b.x1, z: bcz }
      ];
      for (var f = 0; f < faces.length; f++) {
        var fc = faces[f];
        var zmod = ((fc.z % P) + P) % P, xmod = ((fc.x % P) + P) % P;
        var nearRoad = f < 2 ? (zmod < RW / 2 + 8 || P - zmod < RW / 2 + 8) : (xmod < RW / 2 + 8 || P - xmod < RW / 2 + 8);
        if (!nearRoad) continue;
        var tx = fc.nz, tz = -fc.nx;              /* اتجاه الواجهة */
        var ox = fc.x + fc.nx * 0.08, oz = fc.z + fc.nz * 0.08;
        function vq(mb2, w, y0, y1, uvs, col) {
          var hw = w / 2;
          var A = [ox - tx * hw, y0, oz - tz * hw], B = [ox + tx * hw, y0, oz + tz * hw];
          var C = [ox + tx * hw, y1, oz + tz * hw], D = [ox - tx * hw, y1, oz - tz * hw];
          mb2.quad(A, B, C, D, fc.nx, 0, fc.nz, uvs, col);
        }
        if (b.shop) {
          vq(shop, fc.len, 0.18, 3.7, [0, 0, fc.len / 4.2, 0, fc.len / 4.2, 1, 0, 1], [1, 1, 1]);
          /* مظلة */
          var aw = Math.min(fc.len * 0.9, 10);
          var ax2 = fc.x + fc.nx * 0.9, az2 = fc.z + fc.nz * 0.9;
          var A2 = [ax2 - tx * aw / 2, 3.7, az2 - tz * aw / 2], B2 = [ax2 + tx * aw / 2, 3.7, az2 + tz * aw / 2];
          var C2 = [ax2 + tx * aw / 2, 3.4, az2 + tz * aw / 2 + fc.nz * 0], D2 = [ax2 - tx * aw / 2, 3.4, az2 - tz * aw / 2];
          var A3 = [fc.x + fc.nx * 0.08 - tx * aw / 2, 3.95, fc.z + fc.nz * 0.08 - tz * aw / 2];
          var B3 = [fc.x + fc.nx * 0.08 + tx * aw / 2, 3.95, fc.z + fc.nz * 0.08 + tz * aw / 2];
          var cw = [0.62 + vrnd() * 0.3, 0.2 + vrnd() * 0.2, 0.16];
          shop.quad(A3, B3, B2, A2, 0, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], cw);
          /* شبابيك مولّعة في الدور الأرضي والتاني + باب — من كاميرا التاكسي
             العين على المستوى ده، مش على السطح */
          (function () {
            function litQuad(offAlong, w, y0, y1, col) {
              var cxx = fc.x + tx * offAlong + fc.nx * 0.12, czz = fc.z + tz * offAlong + fc.nz * 0.12;
              var hw3 = w / 2;
              flat.quad([cxx - tx * hw3, y0, czz - tz * hw3], [cxx + tx * hw3, y0, czz + tz * hw3],
                [cxx + tx * hw3, y1, czz + tz * hw3], [cxx - tx * hw3, y1, czz - tz * hw3],
                fc.nx, 0, fc.nz, [0, 0, 1, 0, 1, 1, 0, 1], col);
            }
            var nWin = fc.len > 12 ? 3 : 2;
            for (var wI = 0; wI < nWin; wI++) {
              var off3 = (wI - (nWin - 1) / 2) * (fc.len * 0.62 / Math.max(1, nWin - 1));
              /* دور تاني: شباك مولّع أو مقفول */
              if (vrnd() < 0.62) litQuad(off3, 1.7, 4.55, 6.15, [1.85, 1.42, 0.72]);
              else litQuad(off3, 1.7, 4.55, 6.15, [0.30, 0.33, 0.36]);
              /* محل في الأرضي: فاترينة مولّعة */
              if (vrnd() < 0.75) litQuad(off3, 1.9, 1.15, 3.05, [1.55, 1.30, 0.78]);
            }
            /* باب غامق بحلق فاتح */
            var doff = (fc.len > 12 ? 0.24 : 0.18) * fc.len;
            litQuad(doff, 1.25, 0.10, 2.35, [0.10, 0.09, 0.08]);
            litQuad(doff, 1.45, 2.35, 2.52, [1.30, 1.10, 0.70]);
          })();

          /* لافتة */
          var sw = Math.min(fc.len * 0.86, 11), sh = 1.9, sy = 4.0;
          var si = Math.floor(vrnd() * 16);
          var u0 = (si % 4) / 4, v0 = 1 - (Math.floor(si / 4) + 1) / 4;
          var sx2 = fc.x + fc.nx * 0.14, sz2 = fc.z + fc.nz * 0.14;
          var hw2 = sw / 2;
          sign.quad([sx2 - tx * hw2, sy, sz2 - tz * hw2], [sx2 + tx * hw2, sy, sz2 + tz * hw2],
            [sx2 + tx * hw2, sy + sh, sz2 + tz * hw2], [sx2 - tx * hw2, sy + sh, sz2 - tz * hw2],
            fc.nx, 0, fc.nz, [u0, v0, u0 + 0.25, v0, u0 + 0.25, v0 + 0.25, u0, v0 + 0.25], [1, 1, 1]);
          /* لافتة ضخمة مدهونة على الحيطة */
          if (b.h > 15 && vrnd() < 0.62) {
            var bw2 = Math.min(fc.len * 0.78, 13), bh2 = bw2 / 2;
            var by2 = 6.2 + vrnd() * 2.0;
            var bi = Math.floor(vrnd() * 4);
            var bu0 = (bi % 2) / 2, bv0 = 1 - (Math.floor(bi / 2) + 1) / 2;
            var bx2 = fc.x + fc.nx * 0.12, bz2 = fc.z + fc.nz * 0.12;
            var bhw = bw2 / 2;
            big.quad([bx2 - tx * bhw, by2, bz2 - tz * bhw], [bx2 + tx * bhw, by2, bz2 + tz * bhw],
              [bx2 + tx * bhw, by2 + bh2, bz2 + tz * bhw], [bx2 - tx * bhw, by2 + bh2, bz2 - tz * bhw],
              fc.nx, 0, fc.nz, [bu0, bv0, bu0 + 0.5, bv0, bu0 + 0.5, bv0 + 0.5, bu0, bv0 + 0.5], [1, 1, 1]);
          }
          /* بلكونات بارزة كل دور */
          var floors = Math.min(5, Math.floor((b.h - 4) / 3.2));
          for (var fl = 0; fl < floors; fl++) {
            if (fl % 2 === 1 && fc.len < 9) continue;
            var fy = 4.4 + fl * 3.2;
            var bwo = Math.min(fc.len * 0.42, 3.4);
            var offx = (fl % 2 === 0 ? -1 : 1) * (fc.len * 0.18);
            var px3 = fc.x + fc.nx * 0.30 + tx * offx, pz3 = fc.z + fc.nz * 0.30 + tz * offx;
            flat.box(px3, fy, pz3, Math.abs(tx) * bwo + Math.abs(fc.nx) * 0.6, 0.14, Math.abs(tz) * bwo + Math.abs(fc.nz) * 0.6, [0.78, 0.76, 0.70], {});
            flat.box(px3, fy + 0.14, pz3, Math.abs(tx) * bwo + Math.abs(fc.nx) * 0.62, 0.95, Math.abs(tz) * bwo + Math.abs(fc.nz) * 0.62, [0.16, 0.16, 0.18], { skip: fc.nx !== 0 ? 'zy' : 'xy' });
          }
        }
        /* بلكونات: بلوكات صغيرة كل دور، ليها أرضية ودرابزين غامق */
        if (vrnd() < 0.75) {
          var segN = fc.len > 15 ? 3 : 2, segW = Math.min(3.2, fc.len * 0.26);
          for (var fl = 1; fl * 3.4 + 4.4 < b.h; fl++) {
            if (fl % 2 === 0) continue;
            var by = 4.4 + fl * 3.4;
            for (var sg = 0; sg < segN; sg++) {
              var off = (sg - (segN - 1) / 2) * (fc.len * 0.58 / Math.max(1, segN - 1));
              var bpx = fc.x + fc.nx * 0.38 + tx * off, bpz = fc.z + fc.nz * 0.38 + tz * off;
              flat.box(bpx, by, bpz, fc.nx !== 0 ? 0.76 : segW, 0.16, fc.nx !== 0 ? segW : 0.76, [0.80, 0.77, 0.70], { bottom: true });
              /* الدرابزين: الوش اللي بيبص على الشارع هو اللي بيتشال منه الـskip.
                 قبل كده كان skip:'xy' ثابت، فالدرابزين على الواجهات اللي بتواجه
                 بـx مكانش بيترسم خالص — الشرفة كانت بتطلع بلاطة لوحدها. */
              flat.box(fc.x + fc.nx * 0.74 + tx * off, by + 0.16, fc.z + fc.nz * 0.74 + tz * off,
                fc.nx !== 0 ? 0.1 : segW, 0.62, fc.nx !== 0 ? segW : 0.1, [0.44, 0.42, 0.39], { skip: fc.nx !== 0 ? 'zy' : 'xy' });
              /* غسيل معلّق تحت الشرفة: قماش بلون على سلك — أرخص حاجة
                 بتقول «ناس ساكنة هنا» */
              if (vrnd() < 0.35) {
                var lc3 = [[0.95, 0.42, 0.38], [0.55, 0.70, 0.86], [0.97, 0.94, 0.86], [0.86, 0.72, 0.30]][Math.floor(vrnd() * 4)];
                var lw3 = segW * (0.35 + vrnd() * 0.35);
                flat.quad([fc.x + fc.nx * 0.30 + tx * (off - lw3 / 2), by + 0.30, fc.z + fc.nz * 0.30 + tz * (off - lw3 / 2)],
                          [fc.x + fc.nx * 0.30 + tx * (off + lw3 / 2), by + 0.30, fc.z + fc.nz * 0.30 + tz * (off + lw3 / 2)],
                          [fc.x + fc.nx * 0.30 + tx * (off + lw3 / 2), by + 0.02, fc.z + fc.nz * 0.30 + tz * (off + lw3 / 2)],
                          [fc.x + fc.nx * 0.30 + tx * (off - lw3 / 2), by + 0.02, fc.z + fc.nz * 0.30 + tz * (off - lw3 / 2)],
                          fc.nx, 0, fc.nz, [0, 0, 1, 0, 1, 1, 0, 1], lc3);
              }
              /* ظل الشرفة على الحيطة: ٣ خطوات بتغمق تحت البلاطة — ده اللي
                 بيخلي الحيطة تبان مجسّمة بدل ما الشرفة تبان ستيكر */
              (function () {
                var wx0 = fc.x + fc.nx * 0.02, wz0 = fc.z + fc.nz * 0.02;
                function wq(y0, y1, w, col) {
                  var hw = w / 2;
                  flat.quad([wx0 - tx * hw + tx * off, y0, wz0 - tz * hw + tz * off],
                            [wx0 + tx * hw + tx * off, y0, wz0 + tz * hw + tz * off],
                            [wx0 + tx * hw + tx * off, y1, wz0 + tz * hw + tz * off],
                            [wx0 - tx * hw + tx * off, y1, wz0 - tz * hw + tz * off],
                            fc.nx, 0, fc.nz, [0, 0, 1, 0, 1, 1, 0, 1], col);
                }
                wq(by - 0.30, by - 0.02, segW * 1.06, [tint[0] * 0.66, tint[1] * 0.66, tint[2] * 0.66]);
                wq(by - 0.58, by - 0.30, segW * 1.02, [tint[0] * 0.80, tint[1] * 0.80, tint[2] * 0.80]);
                wq(by - 0.84, by - 0.58, segW * 0.96, [tint[0] * 0.92, tint[1] * 0.92, tint[2] * 0.92]);
                /* مكيف على الحيطة جنب الشرفة: علبة بارزة بمقاس مختلف كل مرة */
                if (vrnd() < 0.55) {
                  var acw = 0.62 + vrnd() * 0.3, ach = 0.42 + vrnd() * 0.16, acp = 0.30 + vrnd() * 0.14;
                  var acx = fc.x + fc.nx * (0.06 + acp / 2) + tx * off, acz = fc.z + fc.nz * (0.06 + acp / 2) + tz * off;
                  var acy = by + 0.9 + vrnd() * 0.7;
                  flat.box(acx, acy, acz, fc.nx !== 0 ? acp : acw, ach, fc.nx !== 0 ? acw : acp,
                    [0.84, 0.85, 0.86], { bottom: true, top: [0.70, 0.71, 0.72] });
                  /* قطرة الوسخ تحته */
                  var dy0 = acy - 0.55;
                  var hw2 = acw * 0.4;
                  flat.quad([wx0 - tx * hw2 + tx * off, dy0, wz0 - tz * hw2 + tz * off],
                            [wx0 + tx * hw2 + tx * off, dy0, wz0 + tz * hw2 + tz * off],
                            [wx0 + tx * hw2 + tx * off, acy - 0.02, wz0 + tz * hw2 + tz * off],
                            [wx0 - tx * hw2 + tx * off, acy - 0.02, wz0 - tz * hw2 + tz * off],
                            fc.nx, 0, fc.nz, [0, 0, 1, 0, 1, 1, 0, 1],
                            [tint[0] * 0.70, tint[1] * 0.68, tint[2] * 0.62]);
                }
              })();
            }
          }
        }
      }
      /* سطح: خزان ومروحة ودش */
      if (vrnd() < 0.7) {
        var tkx = b.x0 + 2 + vrnd() * (bw - 4), tkz = b.z0 + 2 + vrnd() * (bd - 4);
        flat.box(tkx, b.h + 0.9, tkz, 1.4, 1.5, 1.4, [0.82, 0.8, 0.75], { skip: 'y' });
      }
      if (vrnd() < 0.5) flat.box(b.x0 + 1.5, b.h + 0.9, b.z0 + 1.5, 0.7, 1.4, 0.7, [0.55, 0.55, 0.55], { skip: 'y' });
    }
    /* معالم عالية في الأفق: مآذن وأبراج ومداخن */
    var lr = rngLike(city.seed || 7);
    function rngLike(sd) { var s2 = sd >>> 0; return function () { s2 = (s2 * 1664525 + 1013904223) >>> 0; return s2 / 4294967296; }; }
    var LM = [[0.86, 0.82, 0.72], [0.80, 0.78, 0.74], [0.88, 0.84, 0.76]];
    for (var lm = 0; lm < 9; lm++) {
      var lx = (0.5 + lr() * (city.nb - 1)) * P, lz = (0.5 + lr() * (city.nb - 1)) * P;
      var kindL = lr();
      var colL = LM[lm % 3];
      if (kindL < 0.42) {
        /* مأذنة */
        fac[lm % 6].box(lx, 0, lz, 2.6, 30, 2.6, colL, { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
        fac[lm % 6].box(lx, 30, lz, 3.6, 1.2, 3.6, colL, { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
        fac[lm % 6].box(lx, 31.2, lz, 2.0, 5.0, 2.0, colL, { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
        fac[lm % 6].box(lx, 36.2, lz, 1.2, 4.0, 1.2, [0.55, 0.72, 0.62], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
        fac[lm % 6].box(lx, 40.2, lz, 2.2, 2.4, 2.2, [0.50, 0.68, 0.58], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      } else if (kindL < 0.72) {
        /* برج */
        var th = 34 + lr() * 26;
        fac[lm % 6].box(lx, 0, lz, 7 + lr() * 5, th, 7 + lr() * 5, colL, { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
        fac[lm % 6].box(lx, th, lz, 3, 6, 3, [0.72, 0.70, 0.66], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      } else {
        /* مدخنة */
        var ch = 30 + lr() * 20;
        fac[lm % 6].box(lx, 0, lz, 3.4, ch, 3.4, [0.70, 0.62, 0.58], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
        fac[lm % 6].box(lx, ch - 6, lz, 3.6, 2.2, 3.6, [0.80, 0.30, 0.24], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      }
    }
    /* جامع التحرير: مأذنة عالية + قبة، في آخر الشارع اللي الكاميرا بتبص فيه.
       قبل كده كان جانبي في البلوك اللي جنب نقطة البداية، فمكانش بيبان في الكادر
       خالص. المأذنة ٦٢ متر: بترتفع فوق خط السطوح فبتقرا كآخر الشارع. */
    (function () {
      /* على حرف الشارع بالظبط: الشارع ضيّق والكاميرا واطية، فأي مبنى جوّه
         البلوك بيتحجب باللي قدامه. المأذنة لازم تكون في الممر نفسه. */
      var mx = 206, mz = 436;
      /* صحن الجامع */
      fac[lm % 6].box(mx, 0, mz, 13, 11, 16, [0.92, 0.88, 0.78], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      fac[lm % 6].box(mx, 11, mz, 14.5, 1.0, 17.5, [0.84, 0.80, 0.70], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      /* أسطوانة القبة + القبة نفسها (حلقات) */
      fac[lm % 6].box(mx, 12, mz, 8, 3.0, 8, [0.86, 0.84, 0.76], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      var domeCol = [0.36, 0.58, 0.50], SEG = 14, R0 = 4.4, H0 = 5.4, y0 = 15.0;
      for (var dring = 0; dring < 4; dring++) {
        var t0 = dring / 4, t1 = (dring + 1) / 4;
        var r0 = R0 * Math.cos(t0 * Math.PI / 2), r1 = R0 * Math.cos(t1 * Math.PI / 2);
        var ya = y0 + Math.sin(t0 * Math.PI / 2) * H0, yb = y0 + Math.sin(t1 * Math.PI / 2) * H0;
        for (var dg = 0; dg < SEG; dg++) {
          var a0 = dg / SEG * Math.PI * 2, a1 = (dg + 1) / SEG * Math.PI * 2;
          var p0 = [mx + Math.cos(a0) * r0, ya, mz + Math.sin(a0) * r0];
          var p1 = [mx + Math.cos(a1) * r0, ya, mz + Math.sin(a1) * r0];
          var p2 = [mx + Math.cos(a1) * r1, yb, mz + Math.sin(a1) * r1];
          var p3 = [mx + Math.cos(a0) * r1, yb, mz + Math.sin(a0) * r1];
          var am = (a0 + a1) / 2;
          fac[lm % 6].quad(p0, p1, p2, p3, Math.cos(am), 0.35, Math.sin(am), [0, 0, 1, 0, 1, 1, 0, 1], domeCol);
        }
      }
      /* المأذنة: بدن + شرفة + بدن تاني + قبة بصلية خضرا + عمود النهاية.
         القبة على قمّتها هي اللي بتخليها مأذنة مش مدخنة. */
      var mX = 201, mZ = 430, ivory = [1.02, 0.95, 0.82], green = [0.28, 0.60, 0.46];
      fac[lm % 6].box(mX, 0, mZ, 5.4, 50, 5.4, ivory, { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      fac[lm % 6].box(mX, 50, mZ, 7.4, 1.5, 7.4, [0.90, 0.84, 0.72], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      fac[lm % 6].box(mX, 51.5, mZ, 3.8, 8.0, 3.8, ivory, { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      fac[lm % 6].box(mX, 59.5, mZ, 4.8, 1.0, 4.8, [0.90, 0.84, 0.72], { tu: 3.4, tv: 3.4, top: [0.62, 0.60, 0.56] });
      for (var mring = 0; mring < 3; mring++) {
        var mt0 = mring / 3, mt1 = (mring + 1) / 3;
        var mr0 = 3.4 * Math.cos(mt0 * Math.PI / 2.2), mr1 = 3.4 * Math.cos(mt1 * Math.PI / 2.2);
        var mya = 60.5 + Math.sin(mt0 * Math.PI / 2.2) * 5.2, myb = 60.5 + Math.sin(mt1 * Math.PI / 2.2) * 5.2;
        for (var mg = 0; mg < 12; mg++) {
          var ma0 = mg / 12 * Math.PI * 2, ma1 = (mg + 1) / 12 * Math.PI * 2;
          fac[lm % 6].quad([mX + Math.cos(ma0) * mr0, mya, mZ + Math.sin(ma0) * mr0],
                    [mX + Math.cos(ma1) * mr0, mya, mZ + Math.sin(ma1) * mr0],
                    [mX + Math.cos(ma1) * mr1, myb, mZ + Math.sin(ma1) * mr1],
                    [mX + Math.cos(ma0) * mr1, myb, mZ + Math.sin(ma0) * mr1],
                    Math.cos((ma0 + ma1) / 2), 0.4, Math.sin((ma0 + ma1) / 2), [0, 0, 1, 0, 1, 1, 0, 1], green);
        }
      }
      fac[lm % 6].box(mX, 65.4, mZ, 0.4, 3.0, 0.4, [0.86, 0.74, 0.34], { skip: 'y' });
      fac[lm % 6].box(mX, 67.2, mZ, 1.5, 0.35, 0.35, [0.86, 0.74, 0.34], { skip: 'y' });
    })();
    return {
      big: CE.meshOf(gl, big),
      fac: fac.map(function (m) { return CE.meshOf(gl, m); }),
      shop: CE.meshOf(gl, shop), sign: CE.meshOf(gl, sign), road: CE.meshOf(gl, road),
      walk: CE.meshOf(gl, walk), spr: CE.meshOf(gl, spr),
      /* الأرضية بتتقسم خلايا وبتترسم بالمسافة؛ مفيش ميش واحد كامل عشان
         مانحملش نفس الهندسة مرتين في الذاكرة */
      flat: null,
      flatChunks: (function () {
        var out = [];
        splitMesh(flat, 64).forEach(function (c) {
          var two = splitFlatByHeight(c.mb, 1.5);
          if (two.ground.v) out.push({ mesh: CE.meshOf(gl, two.ground), x0: c.x0, z0: c.z0, x1: c.x1, z1: c.z1 });
          if (two.detail.v) out.push({ mesh: null, detail: CE.meshOf(gl, two.detail), x0: c.x0, z0: c.z0, x1: c.x1, z1: c.z1 });
        });
        return out;
      })()
    };
  }
  g.CEArt = { cv: cv, noise: noise, setImg: setImg, skyTex: skyTex, sunTex: sunTex, beamTex: beamTex, facadeTex: facadeTex, shopTex: shopTex, signAtlas: signAtlas,
    roadTex: roadTex, walkTex: walkTex, shadowTex: shadowTex, SIGN_WORDS: SIGN_WORDS, bigSignTex: bigSignTex };
  g.CEArt.buildCity = buildCity;
  g.CEArt.splitMesh = splitMesh;
  g.CEArt.spriteAtlas = spriteAtlas;
})(typeof window !== 'undefined' ? window : globalThis);
/* كريزي كايرو — فيزياء العربية والتصادم (بيشتغل في المتصفح وفي نود) */
(function (g) {
  'use strict';
  function GR() { return (g.grnd || Math.random)(); }

  function World(city) {
    this.city = city;
    this.cs = 16;
    this.grid = {};
    for (var i = 0; i < city.colliders.length; i++) {
      var c = city.colliders[i];
      var gx0 = Math.floor(c.x0 / this.cs), gx1 = Math.floor(c.x1 / this.cs);
      var gz0 = Math.floor(c.z0 / this.cs), gz1 = Math.floor(c.z1 / this.cs);
      for (var gx = gx0; gx <= gx1; gx++) for (var gz = gz0; gz <= gz1; gz++) {
        var k = gx + ',' + gz;
        (this.grid[k] || (this.grid[k] = [])).push(i);
      }
    }
  }
  World.prototype.near = function (x, z, r, out) {
    out.length = 0;
    var gx0 = Math.floor((x - r) / this.cs), gx1 = Math.floor((x + r) / this.cs);
    var gz0 = Math.floor((z - r) / this.cs), gz1 = Math.floor((z + r) / this.cs);
    for (var gx = gx0; gx <= gx1; gx++) for (var gz = gz0; gz <= gz1; gz++) {
      var a = this.grid[gx + ',' + gz];
      if (!a) continue;
      for (var i = 0; i < a.length; i++) if (out.indexOf(a[i]) < 0) out.push(a[i]);
    }
    return out;
  };

  var STATS = {
    maxSpeed: 26.5, accel: 12.2, brakeDecel: 13.5, grip: 6.4, latMax: 9.2, mass: 1
  };
  var STEER_REF = 26.5;   /* سرعة مرجعية ثابتة لحساب زاوية الدركسيون */
  /* إعدادات التصادم — العربية ما تتزنقش: بتزحف على الحاجز وترجع لورا لو اتعصّرت */
  var C = {
    bounce: 1.35, damp: 0.72,      /* ارتداد الحاجز الثابت */
    slideK: 0.9, slideMax: 9,      /* الزحف على المماس */
    headYaw: 0.0,                  /* لفّة مساعدة عند الخبطة في الوش */
    trLoss: 0.45, trDamp: 0.94,    /* عربيات المرور: بنزقها وبنمشي */
    rev: 10.5, revDur: 0.45, turn: 3.4, blockT: 0.5, escSpd: 4.4,
    win: 0.6, ddMin: 1.7, shove: 1,
    /* جسم العربية: دايرة قدام ودايرة ورا على المحور (إزاحة، نصف قطر).
       مسافة ٢٫٩ متر بين المراكز + ١٫٠٢ نصف قطر = ٤٫٩٤ متر طول، وهي طول التاكسي. */
    body: [[1.45, 1.02], [-1.45, 1.02]],
    kerb: { loss: 0.62, bounce: 0.55, minSpd: 2.2 }
  };

  function createCar(x, z, yaw, up) {
    up = up || {};
    return {
      x: x, z: z, yaw: yaw, vx: 0, vz: 0, yawRate: 0, steer: 0,
      hp: 140, maxHp: 140, flip: 0, flipDir: 1, bounce: 0, shake: 0,
      up: { eng: up.eng || 0, tire: up.tire || 0, brake: up.brake || 0, armor: up.armor || 0 },
      lastImpact: 0, onWalk: false, air: 0, spin: 0, wheelTurn: 0,
      block: 0, unstick: 0, lastN: { x: 0, z: 0 }, lastDyn: 0
    };
  }
  function maxSpeedOf(car) { return STATS.maxSpeed + car.up.eng * 2.2; }
  function accelOf(car) { return STATS.accel + car.up.eng * 1.35; }
  function gripOf(car) { return STATS.grip + car.up.tire * 1.5; }

  var tmpNear = [], tmpNear2 = [];
  /* نقطة فاضية من المباني والعربيات الواقفة؟ */
  function freeAt(world, x, z, rad) {
    var near = world.near(x, z, rad + 2, tmpNear2);
    for (var i = 0; i < near.length; i++) {
      var c = world.city.colliders[near[i]];
      var cx = Math.max(c.x0, Math.min(x, c.x1)), cz = Math.max(c.z0, Math.min(z, c.z1));
      var dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz < rad * rad) return false;
    }
    /* وعربيات المرور كمان: المخرج لازم يكون فاضي من الاتنين */
    if (world.dyn) {
      for (var q = 0; q < world.dyn.length; q++) {
        var o = world.dyn[q];
        if (o.self) continue;
        var ox = x - o.x, oz = z - o.z, rr = 1.5 + o.r;
        if (ox * ox + oz * oz < rr * rr) return false;
      }
    }
    return true;
  }
  /* أوسع مخرج من المكان اللي العربية اتحشرت فيه */
  function escapeDir(world, car, out) {
    var best = -1, bx = 0, bz = 0;
    var base = Math.atan2(car.lastN.x || -Math.sin(car.yaw), car.lastN.z || -Math.cos(car.yaw));
    /* لو اللي سادّنا عربية مرور: الهروب لازم يكون على المماس —
       الرجوع في نفس الاتجاه بيرجّعنا لنفس النقطة لأن التصادم بيثبّت المسافة */
    if (car.lastDyn) base += Math.PI / 2;
    for (var k = 0; k < 16; k++) {
      var a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45;
      var dx = Math.sin(a), dz = Math.cos(a), run = 0;
      for (var d = 1.4; d <= 5.0; d += 1.2) {
        if (!freeAt(world, car.x + dx * d, car.z + dz * d, 1.55)) break;
        run = d;
      }
      if (run > best) { best = run; bx = dx; bz = dz; }
      if (best >= 4.6) break;
    }
    out.x = bx; out.z = bz; out.run = best;
    return out;
  }
  var tmpEsc = { x: 0, z: 0, run: 0 };
  /* خطوة فيزياء واحدة */
  function stepCar(car, inp, dt, world, onImpact) {
    var safe = { x: car.x, z: car.z, yaw: car.yaw, vx: car.vx, vz: car.vz, steer: car.steer, yawRate: car.yawRate };
    car.touch = 0;
    /* الموضع اللي العربية كانت فيه قبل الخطوة: عليه بنقيس اللي حصل فعلًا */
    var sx = car.x, sz = car.z;
    var f = { x: Math.sin(car.yaw), z: Math.cos(car.yaw) };
    var r = { x: Math.cos(car.yaw), z: -Math.sin(car.yaw) };
    var vLong = car.vx * f.x + car.vz * f.z;
    var vLat = car.vx * r.x + car.vz * r.z;
    var maxS = maxSpeedOf(car);
    var maxAcc = accelOf(car);

    if (car.flip > 0) {
      /* العربية اتقلبت: مفيش تحكم */
      car.flip -= dt * 0.55;
      if (car.flip < 0) car.flip = 0;
      inp = { throttle: 0, brake: 0.6, steer: 0, hand: false };
    }
    var thr = inp.throttle || 0, brk = inp.brake || 0;
    if (thr > 0) {
      var vr = Math.max(0, Math.min(1.15, vLong / maxS));
      var taper = 1 - vr * vr;
      if (taper < 0) taper = 0;
      vLong += maxAcc * thr * taper * dt;
    }
    if (brk > 0) {
      if (vLong > 0.4) vLong -= (STATS.brakeDecel + car.up.brake * 2.4) * brk * dt;
      else vLong -= 5.2 * brk * dt;
    }
    if (vLong > maxS) vLong -= (vLong - maxS) * 4 * dt;
    if (vLong < -7) vLong = -7;
    /* مقاومة الهوا والدحرجة */
    var dragA = (0.55 + 0.0017 * vLong * vLong) * (vLong > 0 ? 1 : -1);
    vLong -= dragA * dt;

    /* الدركسيون */
    var steerMax = 0.62;
    var sp = Math.abs(vLong);
    /* مرجع ثابت للدركسيون: لو قسمنا على maxS، ترقية الموتور بترفع maxS
       فبتقلل زاوية الدركسيون — الترقية تبقى ضد نفسها (نفس داء حد الوقت). */
    /* دركسيون مباشر: مفيش تقليل زاوية بالسرعة. التقليل القديم (0.42) كان بيخلي
       العربية تلف أقل كل ما تجري، واللاعب عايز يلفها في أي سرعة. باقي 0.10 بس
       عشان ما تبقاش عصبية على الآخر. */
    var steerScale = 1 - 0.10 * Math.min(1, sp / STEER_REF);
    var target = (inp.steer || 0) * steerMax * steerScale;
    car.steer += (target - car.steer) * Math.min(1, dt * 18);
    var wheelBase = 2.7;
    var yawTarget = 0;
    if (sp > 0.25) {
      yawTarget = (vLong / wheelBase) * Math.tan(car.steer) * (inp.hand ? 1.25 : 1);
      /* سقف القوة الجانبية: القسمة على السرعة كانت بتخنق اللف على السرعات
         العالية (تحت توجيه). أرضية 7 م/ث بدل 3.2 تخلي اللف حاد على 50 ك/س. */
      var latCap = STATS.latMax * (1 + car.up.tire * 0.12) * (inp.hand ? 1.22 : 1) / Math.max(7.0, Math.abs(vLong));
      if (yawTarget > latCap) yawTarget = latCap;
      if (yawTarget < -latCap) yawTarget = -latCap;
    }
    /* حد أدنى للدوران مستقل عن السرعة: العربية الثابتة أو البطيئة بتلف لو الزر
       مضغوط. موديل الدرّاجة لوحده بيدي yaw ≈ صفر عند السرعة الصغيرة، واللاعب
       بيلف أكتر ما بيحتاج بالظبط لما يكون مبطّي. */
    if (Math.abs(car.steer) > 0.06) {
      var yawFloor = (inp.hand ? 1.55 : 1.15) * Math.min(1, Math.abs(car.steer) / (steerMax * 0.85));
      var dirS = (car.steer > 0 ? 1 : -1) * (vLong < -0.25 ? -1 : 1);
      if (Math.abs(yawTarget) < yawFloor) yawTarget = dirS * yawFloor;
    }
    var grip = gripOf(car) * (inp.hand ? 0.3 : 1);
    if (Math.abs(vLat) > 2) yawTarget += -Math.sign(vLat) * Math.min(0.9, Math.abs(vLat) * 0.09);
    car.yawRate += (yawTarget - car.yawRate) * Math.min(1, dt * (inp.hand ? 9 : 14));
    car.yaw += car.yawRate * dt;

    vLat *= Math.exp(-grip * dt);

    f.x = Math.sin(car.yaw); f.z = Math.cos(car.yaw);
    r.x = Math.cos(car.yaw); r.z = -Math.sin(car.yaw);
    car.vx = f.x * vLong + r.x * vLat;
    car.vz = f.z * vLong + r.z * vLat;
    car.x += car.vx * dt;
    car.z += car.vz * dt;
    car.speed = Math.hypot(car.vx, car.vz);

    /* الرصيف: بطء ورجة، وحرف الكرنيش بيرد على اللي بيطلعه بسرعة.
       قبل كده كان بيطلع الرصيف بهدوء كأنه أسفلت، فالعربية كانت بتمشي على
       الرصيف وسط الناس من غير أي رد فعل. */
    var onWalk = !g.City.onRoad(world.city, car.x, car.z);
    if (onWalk && !car.onWalk && Math.abs(vLong) > C.kerb.minSpd) {
      car.kerbHit = Math.min(1, Math.abs(vLong) / 12);
      car.bounce = Math.min(1, car.bounce + C.kerb.bounce);
      car.shake = Math.max(car.shake, 0.45 + 0.3 * car.kerbHit);
      car.vx *= C.kerb.loss; car.vz *= C.kerb.loss;
      car.yawRate *= 0.7;
    }
    if (onWalk) { car.vx *= Math.exp(-1.9 * dt); car.vz *= Math.exp(-1.9 * dt); car.shake = Math.max(car.shake, 0.12); }
    car.onWalk = onWalk;
    if (car.kerbHit) car.kerbHit = Math.max(0, car.kerbHit - dt * 2.5);

    /* المطبات */
    for (var b = 0; b < world.city.bumps.length; b++) {
      var bp = world.city.bumps[b];
      if (Math.abs(car.x - bp.x) < bp.w / 2 && Math.abs(car.z - bp.z) < 1.4 && Math.abs(car.speed) > 4) {
        car.bounce = Math.min(1, car.bounce + 0.5);
        car.vx *= 0.985; car.vz *= 0.985;
      }
    }
    car.bounce *= Math.exp(-5 * dt);

    /* حدود العالم */
    var c = world.city;
    if (car.x < c.minX) { car.x = c.minX; car.vx = Math.abs(car.vx) * 0.25; }
    if (car.x > c.maxX) { car.x = c.maxX; car.vx = -Math.abs(car.vx) * 0.25; }
    if (car.z < c.minZ) { car.z = c.minZ; car.vz = Math.abs(car.vz) * 0.25; }
    if (car.z > c.maxZ) { car.z = c.maxZ; car.vz = -Math.abs(c.vz) * 0.25; }

    /* تصادم مع المباني والعربيات الواقفة.
       عربية طولها ٤٫٦ متر مينفعش تتقاس بدايرة واحدة في نصها: الدايرة كانت
       بتسيب المقدمة تدخل الحيطة أكتر من متر، فالعربية تبان جوه المبنى.
       بنقيس دايرتين على المحور — قدام وورا — فالصاج كله يفضل برّه. */
    var BODY = C.body;
    var near = world.near(car.x, car.z, 7, tmpNear);
    for (var bi = 0; bi < BODY.length; bi++) {
      var bOff = BODY[bi][0], rad = BODY[bi][1];
      var bpx = car.x + f.x * bOff, bpz = car.z + f.z * bOff;
      for (var i = 0; i < near.length; i++) {
        var col = c.colliders[near[i]];
        var cx = Math.max(col.x0, Math.min(bpx, col.x1));
        var cz = Math.max(col.z0, Math.min(bpz, col.z1));
        var dx = bpx - cx, dz = bpz - cz;
        var d2 = dx * dx + dz * dz;
        if (d2 > rad * rad) continue;
        var d = Math.sqrt(d2);
        var nx, nz, pen;
        if (d < 0.001) {
          /* المركز جوه الصندوق (نادرة، بعد نقلة أو ارتداد): اطلع من أقرب وش */
          var eL = bpx - col.x0, eR = col.x1 - bpx, eB = bpz - col.z0, eT = col.z1 - bpz;
          var em = Math.min(eL, eR, eB, eT);
          if (em === eL) { nx = -1; nz = 0; pen = eL + rad; }
          else if (em === eR) { nx = 1; nz = 0; pen = eR + rad; }
          else if (em === eB) { nx = 0; nz = -1; pen = eB + rad; }
          else { nx = 0; nz = 1; pen = eT + rad; }
        } else { nx = dx / d; nz = dz / d; pen = rad - d; }
        car.x += nx * pen; car.z += nz * pen;
        car.touch = 1;
        car.lastN.x = nx; car.lastN.z = nz; car.lastDyn = 0;
        var vn = car.vx * nx + car.vz * nz;
      if (vn < 0) {
        var imp = -vn;
        car.vx -= (C.bounce) * vn * nx; car.vz -= (C.bounce) * vn * nz;
        car.vx *= C.damp; car.vz *= C.damp;
        /* مش بنرتد ونقف: بنزحف على الحاجز. لو الحاجز مش في وشنا بالظبط
           بندفع العربية في اتجاه المماس، فبتعدّي بدل ما تتزنق */
        var tdot = f.x * (-nz) + f.z * nx;
        if (tdot < 0) tdot = -tdot;
        if (tdot > 0.14 && thr > 0.1) {
          var slide = Math.min(-vn * C.slideK, C.slideMax) * tdot;
          var sgn = (f.x * (-nz) + f.z * nx) >= 0 ? 1 : -1;
          car.vx += sgn * (-nz) * slide; car.vz += sgn * nx * slide;
        } else if (thr > 0.1 && C.headYaw > 0) {
          /* خبطة في الوش بالظبط: لفّ العربية شوية بدل ما تقف وتفضل تخبط */
          var hd = Math.cos(car.yaw) * nx - Math.sin(car.yaw) * nz;
          car.yaw += (hd > 0 ? 1 : -1) * C.headYaw * Math.min(1, -vn / 6) * dt * 6;
        }
        /* r95: ارتداد حقيقي. قبل كده الخبطة كانت بتصفّر السرعة وتخلّيها صفر —
           إحساس «العربية وقفت ميتة». دلوقتي بتترد لورا بقوة من الخبطة. */
        if (imp > 3.2) {
          var kick = Math.min(10, (imp - 3.2) * 0.85);
          car.vx += nx * kick; car.vz += nz * kick;
          car.recoil = Math.min(1, kick / 8);
        }
        if (imp > 1.2) {
          var dmg = Math.max(0, imp - 3) * 2.7 * (1 - car.up.armor * 0.12);
          car.hp = Math.max(0, car.hp - dmg);
          car.shake = Math.min(1.4, imp * 0.09);
          car.lastImpact = imp;
          if (imp > 16 && car.flip <= 0) { car.flip = 1; car.flipDir = (GR() < 0.5 ? 1 : -1); car.hp = Math.max(0, car.hp - 16); }
          if (onImpact) onImpact(imp, dmg);
        }
      }
    }
    }
    /* تصادم مع عربيات المرور — بنفس جسم الدايرتين بتاع المباني.
       دايرة واحدة في نص التاكسي كانت بتسيب المقدمة تدخل في العربية التانية،
       فالعربيتين بيعدّوا في بعض من الأطراف. */
    if (world.dyn) {
      for (var q = 0; q < world.dyn.length; q++) {
        var o = world.dyn[q];
        if (o.self) continue;
        var bestPen = 0, bnx = 0, bnz = 0;
        for (var bj = 0; bj < BODY.length; bj++) {
          var off2 = BODY[bj][0], rad2 = BODY[bj][1];
          var px2 = car.x + f.x * off2, pz2 = car.z + f.z * off2;
          var dx3 = px2 - o.x, dz3 = pz2 - o.z;
          var rr2 = rad2 + o.r;
          var d2b = dx3 * dx3 + dz3 * dz3;
          if (d2b > rr2 * rr2 || d2b < 1e-6) continue;
          var db = Math.sqrt(d2b);
          var pen2 = rr2 - db;
          if (pen2 > bestPen) { bestPen = pen2; bnx = dx3 / db; bnz = dz3 / db; }
        }
        if (bestPen <= 0) continue;
        var cv = Math.hypot(car.vx, car.vz) || 1;
        var ux = car.vx / cv, uz = car.vz / cv;
        /* بنزق عربية المرور هي الأول، وبعدين نطلّع التاكسي بره التقاطع */
        if (o.owner && C.shove) {
          var shove = Math.min(bestPen, 0.12);
          o.owner.px = (o.owner.px || 0) + ux * shove;
          o.owner.pz = (o.owner.pz || 0) + uz * shove;
          var mag = Math.hypot(o.owner.px, o.owner.pz);
          if (mag > 7) { o.owner.px *= 7 / mag; o.owner.pz *= 7 / mag; }
          o.x += ux * shove; o.z += uz * shove;
        }
        car.x += bnx * bestPen; car.z += bnz * bestPen;
        car.lastN.x = bnx; car.lastN.z = bnz; car.lastDyn = 1;
        var vn2 = car.vx * bnx + car.vz * bnz;
        if (vn2 < -3) car.touch = 1;
        if (vn2 < 0) {
          var imp2 = -vn2;
          car.vx -= C.trLoss * vn2 * bnx; car.vz -= C.trLoss * vn2 * bnz;
          car.vx *= C.trDamp; car.vz *= C.trDamp;
          if (imp2 > 2.5) {
            var dmg2 = Math.max(0, imp2 - 6) * 1.1 * (1 - car.up.armor * 0.12);
            car.hp = Math.max(0, car.hp - dmg2);
            car.shake = Math.min(1.1, imp2 * 0.06);
            car.lastImpact = imp2;
            if (o.owner) { o.owner.hit = 1.6; o.owner.pull = 1; }
            if (onImpact) onImpact(imp2, dmg2);
          }
        }
      }
    }
    /* لمسة الحيطة بتاكل من السرعة. من غيرها كانت العربية بتزحف على الحيطة
       بنفس سرعة الطريق (الدواسة بتعوّض كل إطار) واللاعب شايف ٤٠ على العدّاد. */
    if (car.touch) { car.vx *= 0.72; car.vz *= 0.72; }
    /* لو العربية مزنوقة (دعس ومفيش تقدّم) نرجع لورا شوية ونلف بعيد عن الحاجز */
    /* المقياس هو التقدّم في المكان مش السرعة، وبيتقاس على نافذة ٠.٣٥ ثانية
       عشان الاهتزاز الصغير بتاع التصادم ما يتلخبطش مع المشي */
    /* «مزنوقة» معناها إنها لامسة حيطة، مش إنها بطيئة.
       القياس القديم كان بيعتبر أي ٠٫٣٥ ثانية العربية فيها مشيت أقل من ١٫٧ متر
       «زنقة» — وده بيحصل وانت لسه بتطلع من الوقفة (٣ م/ث × ٠٫٣٥ = ١ متر).
       فالعربية كانت بترجع لورا وتلف لوحدها في نص الشارع الفاضي. */
    car.block = car.touch ? car.block + dt : Math.max(0, car.block - dt * 2);
    if (car.block > C.blockT && car.unstick <= 0) {
      car.unstick = C.revDur; car.block = 0;
      escapeDir(world, car, tmpEsc);
      car.esc = { x: tmpEsc.x, z: tmpEsc.z, run: tmpEsc.run };
    }
    if (car.unstick > 0) {
      car.unstick -= dt;
      var e = car.esc || { x: -f.x, z: -f.z };
      /* خروج مضمون: سرعة في اتجاه فاضي متأكدين منه، والعربية تلف ناحيته */
      car.vx = e.x * C.escSpd; car.vz = e.z * C.escSpd;
      car.yawRate *= 0.4;
      var wantYaw = Math.atan2(e.x, e.z);
      var dy = wantYaw - car.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      car.yaw += Math.max(-C.turn * dt, Math.min(C.turn * dt, dy));
      car.speed = C.escSpd;
    }
    car.shake *= Math.exp(-4.5 * dt);
    /* حماية: لو حصل أي رقم غير منطقي نرجّع العربية لحالتها قبل الخطوة */
    if (!isFinite(car.x) || !isFinite(car.z) || !isFinite(car.vx) || !isFinite(car.vz) || !isFinite(car.yaw) || !isFinite(car.steer) || !isFinite(car.yawRate)) {
      car.x = safe.x; car.z = safe.z; car.yaw = isFinite(safe.yaw) ? safe.yaw : 0;
      car.vx = 0; car.vz = 0; car.steer = 0; car.yawRate = 0; car.speed = 0;
      if (!isFinite(car.x)) { car.x = world.city.size / 2; car.z = world.city.size / 2; }
    }
    /* اللي حصل فعلًا، مش اللي كان مقصود: الإزاحة الحقيقية والحاجز */
    car.moved = Math.hypot(car.x - sx, car.z - sz);
    /* السرعة اللي العدّاد بيقراها هي اللي العربية عملتها فعلًا، مش اللي الدواسة
       طلبتها. عربية مدعوسة في حيطة كانت بتقرا ٤٠ كم/س وهي بتتحرك ٠٫٢ م/ث،
       فالعداد كان بيكذب والتحكم كان بيبان ميّت. */
    car.speed = car.moved / Math.max(dt, 0.0001);
    car.blocked = !!((inp && (inp.throttle || 0) > 0.12) && car.touch);
    return { moved: car.moved, blocked: car.blocked, car: car };
  }

  /* عربيات المرور: بتلف في شبكة الشوارع على حاراتها */
  var DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  function Traffic(city, count, R) {
    this.cars = [];
    this.city = city;
    this.R = R || GR;
    for (var i = 0; i < count; i++) {
      var t = this.spawn();
      this.cars.push(t);
    }
  }
  Traffic.prototype.spawn = function (avoid) {
    var c = this.city, R = this.R;
    var i = 0, j = 0, tries = 0;
    do {
      i = Math.floor(R() * c.nb); j = Math.floor(R() * c.nb); tries++;
    } while (avoid && tries < 24 && Math.hypot(i * c.pitch - avoid.x, j * c.pitch - avoid.z) < 70);
    var dir = Math.floor(R() * 4);
    var d = DIRS[dir];
    var ni = i + d[0], nj = j + d[1];
    if (ni < 0 || ni > c.nb || nj < 0 || nj > c.nb) { dir = (dir + 2) % 4; d = DIRS[dir]; ni = i + d[0]; nj = j + d[1]; }
    var car = {
      fi: i, fj: j, ti: ni, tj: nj, dir: dir, t: R() * 0.9, yaw: Math.atan2(d[0], d[1]),
      speed: 4.5 + R() * 3.5, max: 5.5 + R() * 4.5, kind: (function (v) { return v < 0.15 ? 'tuk' : v < 0.40 ? 'micro' : v < 0.52 ? 'truck' : 'car'; })(R()),
      col: Math.floor(R() * 6), x: 0, z: 0, r: 1.3, honk: 0
    };
    this.place(car);
    return car;
  };
  Traffic.prototype.respawnFar = function (t, player) {
    var c = this.city, R = this.R, i = 0, j = 0, tries = 0, dir = 0;
    do {
      i = Math.floor(R() * c.nb); j = Math.floor(R() * c.nb); dir = Math.floor(R() * 4); tries++;
    } while (tries < 40 && Math.hypot(i * c.pitch - player.x, j * c.pitch - player.z) < 80);
    var d = DIRS[dir], ni = i + d[0], nj = j + d[1];
    if (ni < 0 || ni > c.nb || nj < 0 || nj > c.nb) { dir = (dir + 2) % 4; d = DIRS[dir]; ni = i + d[0]; nj = j + d[1]; }
    t.fi = i; t.fj = j; t.ti = ni; t.tj = nj; t.dir = dir; t.t = R() * 0.6;
    t.yaw = Math.atan2(d[0], d[1]); t.speed = 5; t.lane = 3.0; t.pull = 0;
    this.place(t);
  };
  Traffic.prototype.place = function (t) {
    var c = this.city, lane = 3.4;
    var ax = t.fi * c.pitch, az = t.fj * c.pitch;
    var bx = t.ti * c.pitch, bz = t.tj * c.pitch;
    var dx = bx - ax, dz = bz - az;
    var l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    var rx = -dz, rz = dx; /* يمين اتجاه السير */
    lane = (t.lane || lane);
    t.x = ax + (bx - ax) * t.t + rx * lane + (t.px || 0);
    t.z = az + (bz - az) * t.t + rz * lane + (t.pz || 0);
  };
  Traffic.prototype.step = function (dt, player, lightsOn) {
    var c = this.city, lane = 3.4;
    for (var i = 0; i < this.cars.length; i++) {
      var t = this.cars[i];
      var dx = (t.ti - t.fi) * c.pitch, dz = (t.tj - t.fj) * c.pitch;
      var segLen = Math.abs(dx) + Math.abs(dz);
      t.t += (t.speed * dt) / segLen;
      var want = t.max;
      /* إشارة حمراء عند التقاطع */
      if (t.t > 0.78 && lightsOn) {
        for (var L = 0; L < c.lights.length; L++) {
          var lg = c.lights[L];
          if (Math.abs(lg.x - t.ti * c.pitch) < 2 && Math.abs(lg.z - t.tj * c.pitch) < 2) {
            var horiz = Math.abs(dx) > Math.abs(dz);
            var green = horiz ? (Math.floor(lg.phase) % 2 === 0) : (Math.floor(lg.phase) % 2 === 1);
            if (!green) want = 0;
          }
        }
      }
      /* مايخبطش اللاعب: يهدّي ويفضل في حارته (مفيش تغيير حارة) */
      var px = player.x - t.x, pz = player.z - t.z;
      var fx = Math.sin(t.yaw), fz = Math.cos(t.yaw);
      var ahead = px * fx + pz * fz;
      var lat = Math.abs(px * -fz + pz * fx);
      if (ahead > 0 && ahead < 24 && lat < 3.6) {
        want = Math.min(want, Math.max(0, (ahead - 8) * 1.4));
      }
      t.lane = 3.0;
      if (t.hit > 0) { t.hit -= dt; want = Math.min(want, 2); }
      /* مسافة أمان بين العربيات في نفس الحارة */
      for (var q = 0; q < this.cars.length; q++) {
        if (q === i) continue;
        var o = this.cars[q];
        if (o.dir !== t.dir || o.fi !== t.fi || o.fj !== t.fj) continue;
        if (o.t <= t.t) continue;
        var gap = (o.t - t.t) * segLen;
        if (gap < 9) want = Math.min(want, Math.max(0, o.speed - 0.5));
      }
      /* عربية مرور واقفة والتاكسي لازق فيها: الاتنين بيسدّوا في وش بعض للأبد،
         لأن كل واحد مستني التاني. العربية اللي واقفة دي بتتشال من المكان
         (بتروح بعيد زي ما كانت مشيت)، والتاكسي بيفضل مكانه. */
      var pdx = player.x - t.x, pdz = player.z - t.z;
      if (t.speed < 0.6 && (pdx * pdx + pdz * pdz) < 4.5 * 4.5) t.jamT = (t.jamT || 0) + dt;
      else t.jamT = 0;
      if (t.jamT > 1.5) { this.respawnFar(t, player); t.jamT = 0; continue; }
      t.speed += (want - t.speed) * Math.min(1, dt * 2.8);
      t.t = Math.min(t.t, 1.0);
      if (t.t >= 1) {
        /* اختار اتجاه جديد */
        var opts = [];
        for (var d = 0; d < 4; d++) {
          if (d === (t.dir + 2) % 4) continue;
          var ni = t.ti + DIRS[d][0], nj = t.tj + DIRS[d][1];
          if (ni < 0 || ni > c.nb || nj < 0 || nj > c.nb) continue;
          opts.push(d);
        }
        var nd = opts.length ? opts[Math.floor(this.R() * opts.length)] : (t.dir + 2) % 4;
        t.fi = t.ti; t.fj = t.tj;
        t.ti = t.fi + DIRS[nd][0]; t.tj = t.fj + DIRS[nd][1];
        t.dir = nd; t.t = 0.02; t.px = 0; t.pz = 0;
        var nyaw = Math.atan2(DIRS[nd][0], DIRS[nd][1]);
        while (nyaw - t.yaw > Math.PI) nyaw -= Math.PI * 2;
        while (nyaw - t.yaw < -Math.PI) nyaw += Math.PI * 2;
        t.yaw = nyaw;
      }
      this.place(t);
      t.r = 1.3;
      /* مفيش نقل مفاجئ: التصادم بيتحل في اللعبة */
    }
  };

  var API = { World: World, createCar: createCar, stepCar: stepCar, Traffic: Traffic, STATS: STATS, maxSpeedOf: maxSpeedOf, body: C.body, kerb: C.kerb };
  g.Car = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
/* كريزي كايرو — سواق آلي (لاختبار إن كل مشوار ممكن) */
(function (g) {
  'use strict';
  var City = g.City || (typeof require !== 'undefined' ? require('./city.js') : null);
  var LANE = 3.0, A_LAT = 5.6, A_BRK = 9.5, V_CAP = 15.5;

  function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function norm(x, z) { var l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; }

  /* مسار حارة ناعم من مسار التقاطعات: إزاحة يمين + تقويس الزوايا + إعادة توزيع */
  function lanePath(city, raw) {
    var pts = raw.slice(), off = [];
    for (var i = 0; i < pts.length; i++) {
      var d1 = i > 0 ? norm(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z) : null;
      var d2 = i < pts.length - 1 ? norm(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z) : null;
      var n1 = d1 ? { x: -d1.z, z: d1.x } : null;
      var n2 = d2 ? { x: -d2.z, z: d2.x } : null;
      var nx = (n1 ? n1.x : n2.x) + (n2 ? n2.x : n1.x);
      var nz = (n1 ? n1.z : n2.z) + (n2 ? n2.z : n1.z);
      var l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      var k = 1;
      if (d1 && d2) {
        var dot = d1.x * d2.x + d1.z * d2.z;
        k = Math.min(1.35, 1 / Math.max(0.5, (1 + dot) / 2 + 0.3));
        /* في المنحنى: نقرّب الخط من نص الشارع، بس لو جوّه المنحنى فيه عربية واقفة نفضل بره */
        if (k > 1.0) {
          k = 1.0;
          var cutX = pts[i].x + nx * LANE * 0.75, cutZ = pts[i].z + nz * LANE * 0.75;
          var cs = city.colliders || [], clear = true;
          for (var ci = 0; ci < cs.length; ci++) {
            var cc = cs[ci];
            var qx = Math.max(cc.x0, Math.min(cutX, cc.x1)), qz = Math.max(cc.z0, Math.min(cutZ, cc.z1));
            var ex = cutX - qx, ez = cutZ - qz;
            if (ex * ex + ez * ez < 5.8) { clear = false; break; }
          }
          if (clear) k = 0.75;
        }
      }
      off.push({ x: pts[i].x + nx * LANE * k, z: pts[i].z + nz * LANE * k });
    }
    var out = [off[0]];
    for (var j = 1; j < off.length - 1; j++) {
      var a = off[j - 1], b = off[j], c = off[j + 1];
      var v1 = norm(a.x - b.x, a.z - b.z), v2 = norm(c.x - b.x, c.z - b.z);
      var turn = Math.acos(Math.max(-1, Math.min(1, v1.x * v2.x + v1.z * v2.z)));
      if (turn < 0.12) { out.push(b); continue; }
      var rad = 8.5, back = Math.min(rad * Math.tan(turn / 2), Math.min(dist(a, b), dist(b, c)) * 0.42);
      var p1 = { x: b.x + v1.x * back, z: b.z + v1.z * back };
      var p2 = { x: b.x + v2.x * back, z: b.z + v2.z * back };
      out.push(p1);
      for (var s = 1; s < 5; s++) {
        var t = s / 5, it = 1 - t;
        out.push({ x: it * it * p1.x + 2 * it * t * b.x + t * t * p2.x, z: it * it * p1.z + 2 * it * t * b.z + t * t * p2.z });
      }
      out.push(p2);
    }
    out.push(off[off.length - 1]);
    var res = [out[0]];
    for (var q = 1; q < out.length; q++) {
      var A = res[res.length - 1], B = out[q], d = dist(A, B), n = Math.max(1, Math.ceil(d / 2.5));
      for (var m = 1; m <= n; m++) res.push({ x: A.x + (B.x - A.x) * m / n, z: A.z + (B.z - A.z) * m / n });
    }
    return res;
  }

  function Driver(city, world) {
    this.city = city; this.world = world; this.path = null; this.i = 1;
    this.stuck = 0; this.rev = 0; this.arrived = false; this.len = 0; this._near = [];
    this.replans = 0; this.recover = 0; this._li = 0; this.slow = 0;
  }
  Driver.prototype.setTarget = function (car, target) {
    this.target = target;
    var raw = City.path(this.city, car, target);
    this.path = lanePath(this.city, raw.pts);
    this.i = 1; this.len = raw.len; this.arrived = false; this.stuck = 0; this.rev = 0;
    return raw.len;
  };
  /* ارجع للمسار لو بعدت عنه */
  Driver.prototype.replan = function (car) {
    if (this.replans > 40) return;
    this.replans++;
    var t = this.target;
    var raw = City.path(this.city, car, t);
    this.path = lanePath(this.city, raw.pts);
    this.i = 1;
  };
  Driver.prototype.nearestIdx = function (car) {
    var best = this.i, bd = 1e9;
    var from = Math.max(1, this.i - 4), to = Math.min(this.path.length - 1, this.i + 22);
    for (var k = from; k <= to; k++) {
      var d = dist(this.path[k], car);
      if (d < bd) { bd = d; best = k; }
    }
    this.lastOff = bd;
    if (bd > 14) return -1;
    return best;
  };
  Driver.prototype.drive = function (car, dt) {
    var inp = { throttle: 0, brake: 0, steer: 0, hand: false };
    if (!this.path || this.path.length < 3) { this.arrived = true; return inp; }
    var ni = this.nearestIdx(car);
    if (ni < 0) { this.replan(car); ni = 1; }
    this.i = Math.max(this.i, ni);

    var sp = car.speed || 0;
    var last = this.path[this.path.length - 1];
    if (dist(last, car) < 6) this.arrived = true;

    /* نقطة النظر */
    var look = Math.max(7, Math.min(16, 6 + sp * 0.5));
    var j = this.i, acc = dist(this.path[j], car);
    while (j < this.path.length - 1 && acc < look) { j++; acc += dist(this.path[j - 1], this.path[j]); }
    var p = this.path[Math.min(j, this.path.length - 1)];
    var want = Math.atan2(p.x - car.x, p.z - car.z);
    var diff = wrap(want - car.yaw);
    var steer = diff * 2.0;

    /* سرعة مسموحة: انحناء المسار للأمام */
    var vAllowed = V_CAP;
    var s = 0, k = this.i;
    while (k < this.path.length - 2 && s < 55) {
      var a1 = Math.atan2(this.path[k + 1].x - this.path[k].x, this.path[k + 1].z - this.path[k].z);
      var a2 = Math.atan2(this.path[k + 2].x - this.path[k + 1].x, this.path[k + 2].z - this.path[k + 1].z);
      var turn = Math.abs(wrap(a2 - a1));
      var segLen = dist(this.path[k], this.path[k + 1]);
      var curv = segLen > 0.3 ? turn / segLen : 0;
      var vc = curv > 0.002 ? Math.sqrt(A_LAT / curv) : V_CAP;
      vc = Math.min(V_CAP, vc);
      var allow = Math.sqrt(vc * vc + 2 * A_BRK * Math.max(0, s - 4));
      if (allow < vAllowed) vAllowed = allow;
      s += segLen; k++;
    }
    /* استرجاع بعد خبطة */
    if (car.lastImpact > 2 && car.lastImpact !== this._li) { this._li = car.lastImpact; this.recover = 0.6; this.slow = 1.6; }
    if (this.slow > 0) { this.slow -= dt; vAllowed = Math.min(vAllowed, 9); }
    if (this.recover > 0) {
      this.recover -= dt;
      inp.throttle = 0; inp.brake = 1; inp.steer = 0;
      return inp;
    }
    if (this.arrived) vAllowed = 0;
    if (sp < vAllowed - 0.7) inp.throttle = 1;
    else if (sp > vAllowed + 0.8) inp.brake = Math.min(1, (sp - vAllowed) / 4);

    /* تفادي العوائق القريبة */
    var fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), rx = -fz, rz = fx;
    /* نظر السواق بيتطوّل مع السرعة: ٣–١٠ متر كانت ٠٫٢–٠٫٦٧ ثانية على ٥٤ كم/س، مش نظر */
    var reach = Math.min(18, 4 + sp * 0.85);
    for (var d2 = 3; d2 <= reach; d2 += 2.3) {
      var px = car.x + fx * d2, pz = car.z + fz * d2;
      var near = this.world ? this.world.near(px, pz, 2.6, this._near) : [];
      for (var q = 0; q < near.length; q++) {
        var c = this.city.colliders[near[q]];
        var cx = Math.max(c.x0, Math.min(px, c.x1)), cz = Math.max(c.z0, Math.min(pz, c.z1));
        var ddx = px - cx, ddz = pz - cz;
        if (ddx * ddx + ddz * ddz > 3.2) continue;
        var ox = (c.x0 + c.x1) / 2 - car.x, oz = (c.z0 + c.z1) / 2 - car.z;
        var lat = ox * rx + oz * rz, along = ox * fx + oz * fz;
        if (along < 0.5 || along > 11) continue;
        var side = lat > 0 ? -1 : 1;
        if (Math.abs(lat) < 1.0) side = (Math.sin(car.yaw * 3) > 0 ? 1 : -1);
        steer += side * (1 - d2 / 12) * 0.8;
        if (d2 < 5.5 && Math.abs(lat) < 1.9 && sp > 3) inp.brake = Math.max(inp.brake, 0.7);
      }
    }
    /* تفادي عربيات المرور */
    if (this.world && this.world.dyn) {
      for (var w2 = 0; w2 < this.world.dyn.length; w2++) {
        var o2 = this.world.dyn[w2];
        if (o2.self) continue;
        var ox2 = o2.x - car.x, oz2 = o2.z - car.z;
        var along2 = ox2 * fx + oz2 * fz, lat2 = ox2 * rx + oz2 * rz;
        if (along2 > 0 && along2 < 34 && Math.abs(lat2) < 3.0) {
          var gap = along2 - 8;
          var vSafe = Math.max(0, gap * 0.75 + (o2.speed || 0));
          if (vSafe < vAllowed) vAllowed = vSafe;
          var sgn = lat2 > 0 ? -1 : 1;
          if (Math.abs(lat2) < 1.2) sgn = (Math.sin(car.yaw * 5.3 + along2) > 0 ? 1 : -1);
          steer += sgn * Math.max(0, 1 - along2 / 22) * 0.55;
        }
      }
    }
    inp.steer = Math.max(-1, Math.min(1, steer));

    if (sp < 1.4 && !this.arrived) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 1.6);
    /* لو اتزنق في نفس المكان كذا مرة: ارجع لورا كويس وابدأ من جديد */
    this.hitCount = (this.hitCount || 0) + (car.lastImpact > 2 && car.lastImpact !== this._li2 ? 1 : 0);
    this._li2 = car.lastImpact;
    this.hitTimer = (this.hitTimer || 0) + dt;
    if (this.hitTimer > 4) { this.hitTimer = 0; this.hitCount = 0; }
    if (this.hitCount >= 3 || this.stuck > 1.1) {
      this.rev = 2.2; this.stuck = 0; this.hitCount = 0;
      this.revSteer = Math.sign(diff || 1);
      this.replan(car);
    }
    if (this.rev > 0) {
      this.rev -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = this.revSteer;
    }
    return inp;
  };

  var API = { Driver: Driver, lanePath: lanePath };
  g.Autopilot = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
/* اقتصاد اللعبة — ملف نقي (مفيش DOM، مفيش كانفس).
   اللعبة والهارنسات بيستوردوا نفس الملف، فمفيش نسخة تتأخر عن التانية.
   أي رقم بيحدد فلوس أو وقت أو مسافة مشوار مكانه هنا وبس. */
(function (g) {
  'use strict';

  var E = {
    /* البودي: الخبطة ٢٢، فـ١٤٠ معناها ٧–٨ خبطات لحد الموت مش ٥ */
    MAXHP: 140,
    /* التصليح: ج.م لكل نقطة ضرر، والضرر الفعلي هو اللي بيتحسب */
    REPAIR_PER_HP: 1.2,
    /* سقف الوقت بيقسم على سرعة مرجعية ثابتة، مش على سرعة العربية —
       لو قرا سرعة اللاعب، كل ترقية موتور بتقصّر الوقت والترقية تبقى ضد نفسها */
    REF_MPS: 26.5,
    /* r95: الوقت كان قصير. القياس: بوت اللعبة نفسه محتاج ~٢٥ ثانية لمشوار
       ١١٠ متر (٦ م/ث متوسط)، والوقت المعطى كان ١٨. المرجع بقى أبطأ (٠٫٢٩
       بدل ٠٫٤٠) والقاعدة ١٠ بدل ٨. البوابة بتفرض t600 > t300×1.8، وده بيسقف
       الـease عند ٠٫٢٨٣ — فـ٠٫٢٨ هو أعلى رقم بيعدّي البوابة (٦٠/k > ٨). */
    TIME_BASE_SEC: 10,
    EASE_BASE: 0.28, EASE_STEP: 0.006, EASE_CAP: 0.40,
    /* الفلوس */
    FARE_BASE: 25, FARE_PER_M: 0.32, BONUS_PER_SEC: 2.2,
    FIRST_BONUS: 70,        /* مرة واحدة، على أول مشوار في الوردية */
    UPG1: 120,
    /* مدى المشاوير: أول مشوار قصير مقصود، وبعده مسافات اللعبة */
    FIRST_PICKUP: { lo: 45, hi: 100, target: 70 },
    FIRST_RIDE: { lo: 80, hi: 150, target: 110 },
    LATER_PICKUP: { min: 90, max: 420 },
    LATER_RIDE: { min: 190, max: 620 },

    /* محطة في مدى ضيّق: الأقرب للطول المطلوب، وأطول اللي لقيناه لو مفيش */
    nearStop: function (city, City, from, lo, hi, target, rnd) {
      var best = null, bestD = 1e9, longest = null, longLen = -1;
      for (var i = 0; i < 120; i++) {
        var s = city.stops[Math.floor(rnd() * city.stops.length)];
        var p = City.path(city, from, s);
        if (p.len >= lo && p.len <= hi) {
          var dd = Math.abs(p.len - target);
          if (dd < bestD) { bestD = dd; best = { stop: s, len: p.len }; }
          if (dd <= 20) break;
        }
        if (p.len > longLen) { longLen = p.len; longest = { stop: s, len: p.len }; }
      }
      return best || longest;
    },
    /* أطول مشوار في المدى: أول واحد يقع جوه المدى */
    farStop: function (city, City, from, minLen, maxLen, rnd) {
      var best = null, bestScore = 0;
      for (var i = 0; i < 40; i++) {
        var s = city.stops[Math.floor(rnd() * city.stops.length)];
        var p = City.path(city, from, s);
        if (p.len >= minLen && p.len <= (maxLen || 700)) return { stop: s, len: p.len };
        if (p.len > bestScore) { bestScore = p.len; best = { stop: s, len: p.len }; }
      }
      return best;
    },
    /* الأجرة: البونص بيدخل فيها، ومكافأة أول مشوار مرة واحدة */
    fareFor: function (len, bonus, first) {
      return Math.round(E.FARE_BASE + len * E.FARE_PER_M + (bonus || 0) + (first ? E.FIRST_BONUS : 0));
    },
    /* التصليح: أول مشوار على الورشة، مش على اللاعب */
    repairFor: function (dmgTaken, trips) {
      return trips === 0 ? 0 : Math.round(Math.max(0, dmgTaken) * E.REPAIR_PER_HP);
    },
    /* سقف الوقت: بيعتمد على طول المشوار وعدد المشاوير، ومش على أي ترقية */
    timeLimitFor: function (len, trips) {
      var ease = Math.min(E.EASE_CAP, E.EASE_BASE + trips * E.EASE_STEP);
      return Math.round(len / (E.REF_MPS * ease) + E.TIME_BASE_SEC);
    },
    /* أقل أجرة مضمونة: بتعرض قبل الركوب، وطول المشوار لسه مش معروف */
    minPayFor: function (minLen, first) {
      return Math.round(E.FARE_BASE + minLen * E.FARE_PER_M + (first ? E.FIRST_BONUS : 0));
    }
  };

  g.ECON = E;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
/* موسيقى مولّدة بكود — مفيش ملف صوت، مفيش تحميل، مفيش حقوق.
   إيقاع واحد بيمشي ويتغيّر: ٤ جمل، كل جملة بتزيد أو بتنقص طبقة،
   عشان ما يبقى لحن ٨ ثواني بيكرر نفسه لحد ما يزهق.
   الواجهة: MUSIC.build(ctx, dest) → {start, stop, level, duck}. */
(function (g) {
  'use strict';

  var BPM = 96, BEAT = 60 / BPM, BAR = BEAT * 4;
  /* مقام حجاز على D: D Eb F# G A Bb C — كوكتيل القاهرة مش سلم ماجور */
  var HIJAZ = [293.66, 311.13, 369.99, 392.00, 440.00, 466.16, 523.25, 587.33];
  var ROOT = 73.42; /* D2 للباص */

  function Music(ctx, dest) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;           /* بيتفتح لما الموسيقى تبدأ */
    this.out.connect(dest);
    /* مقاس بالرندر: تحت المؤثرات بـ٩٫٩ ديسيبل، و١٢٫٤ أثناء الـduck */
    this.level = 0.30;
    this.playing = false;
    this.step = 0;
    this.next = 0;
    this.timer = null;
    this.bars = 0;
    this.noise = null;
    this._mkNoise();
  }
  Music.prototype._mkNoise = function () {
    var ctx = this.ctx, n = Math.floor(ctx.sampleRate * 0.4);
    var b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    this.noise = b;
  };
  Music.prototype._env = function (t, dur, peak) {
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.out);
    return g;
  };
  Music.prototype.kick = function (t) {
    var ctx = this.ctx, o = ctx.createOscillator(), g = this._env(t, 0.22, 0.9);
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.18);
    o.connect(g); o.start(t); o.stop(t + 0.24);
  };
  Music.prototype.shaker = function (t, gain) {
    var ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = this.noise;
    f.type = 'highpass'; f.frequency.value = 5200;
    var g = this._env(t, 0.06, gain || 0.16);
    s.connect(f); f.connect(g); s.start(t); s.stop(t + 0.08);
  };
  Music.prototype.bass = function (t, freq, dur) {
    var ctx = this.ctx, o = ctx.createOscillator(), g = this._env(t, dur, 0.5);
    o.type = 'sawtooth';
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    o.frequency.value = freq;
    o.connect(f); f.connect(g); o.start(t); o.stop(t + dur + 0.02);
  };
  Music.prototype.pluck = function (t, freq, dur, gain) {
    var ctx = this.ctx, o = ctx.createOscillator(), g = this._env(t, dur, gain || 0.13);
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, t);
    o.connect(g); o.start(t); o.stop(t + dur + 0.02);
  };
  /* الجملة بتتغيّر كل بارين: الطبقات بتزيد وتنقص، واللحن بيتنقّل */
  Music.prototype.scheduleBar = function (t, bar) {
    var i, phrase = bar % 4;
    this.kick(t);
    if (phrase !== 2) this.kick(t + BEAT * 2.5);
    for (i = 0; i < 8; i++) this.shaker(t + i * BEAT * 0.5, i % 2 ? 0.09 : 0.16);
    var bassLine = [[0, 0], [1.5, 0], [2, 3], [3.5, 5]];
    for (i = 0; i < bassLine.length; i++) this.bass(t + bassLine[i][0] * BEAT, ROOT * Math.pow(2, bassLine[i][1] / 12), BEAT * 0.9);
    if (phrase === 1 || phrase === 3) {
      var mel = phrase === 1 ? [0, 2, 3, 4] : [4, 3, 2, 0];
      for (i = 0; i < mel.length; i++) this.pluck(t + (i * 2 + 1) * BEAT * 0.5, HIJAZ[mel[i]], BEAT * 0.55, 0.12);
    }
    if (phrase === 2) {
      for (i = 0; i < 4; i++) this.pluck(t + (i * 2) * BEAT * 0.5, HIJAZ[7 - i], BEAT * 0.4, 0.1);
    }
  };
  Music.prototype._tick = function () {
    if (!this.playing) return;
    var ctx = this.ctx, ahead = 0.25;
    while (this.next < ctx.currentTime + ahead) {
      this.scheduleBar(this.next, this.bars);
      this.next += BAR;
      this.bars++;
    }
  };
  Music.prototype.start = function () {
    if (this.playing) return;
    var ctx = this.ctx;
    this.playing = true;
    this.bars = 0;
    this.next = ctx.currentTime + 0.08;
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.out.gain.exponentialRampToValueAtTime(this.level, ctx.currentTime + 0.9);
    var self = this;
    this.timer = setInterval(function () { self._tick(); }, 60);
    this._tick();
  };
  Music.prototype.stop = function () {
    if (!this.playing) return;
    this.playing = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    var ctx = this.ctx;
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setValueAtTime(this.out.gain.value, ctx.currentTime);
    this.out.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
  };
  /* ducking: المؤثر بيتقدّم، الموسيقى تتنحّى لجزء من الثانية */
  Music.prototype.duck = function (amount, ms) {
    if (!this.playing) return;
    var ctx = this.ctx, now = ctx.currentTime;
    var lv = Math.max(0.0001, this.level * (amount || 0.45));
    var hold = (ms || 300) / 1000;
    /* نزول سريع، ثبات بالمدة، ورجوع متدرّج. setTargetAtTime لوحدها بترجّع
       المستوى في ~١٠٠ms فالـduck بيبقى اسمه أكبر من أثره. */
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(Math.max(0.0001, this.out.gain.value), now);
    this.out.gain.linearRampToValueAtTime(lv, now + 0.03);
    this.out.gain.setValueAtTime(lv, now + 0.03 + hold);
    this.out.gain.linearRampToValueAtTime(this.level, now + 0.03 + hold + 0.18);
  };

  g.MUSIC = {
    build: function (ctx, dest) { return new Music(ctx, dest); },
    BPM: BPM, BEAT: BEAT
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = g.MUSIC;
})(typeof window !== 'undefined' ? window : globalThis);
/* كريزي كايرو — تلميحات الميكانيكا.
   قاعدة: كل ميكانيكا بتتعلّم مرة واحدة في المشوار، وبعد كده ما بتتكررش.
   الحالة هنا مش في game.js عشان تتفحص من غير DOM. */
(function (g) {
  'use strict';
  var HAND_SPEED = 15;   /* أول ما العربية تجري كفاية إن اللف بالهاند يفيد */
  function newRun() { return { hand: 0 }; }
  function hand(st, speed) {
    if (!st || st.hand) return false;
    if (!(speed >= HAND_SPEED)) return false;
    st.hand = 1;
    return true;
  }
  g.HINTS = { newRun: newRun, hand: hand, HAND_SPEED: HAND_SPEED };
})(typeof window !== 'undefined' ? window : globalThis);
/* كريزي كايرو — اللعبة نفسها */
(function (g) {
  'use strict';
  /* الاقتصاد في econ.js. لو الملف مشي (404، ترتيب تحميل غلط، كاش قديم)
     اللعبة مش بتشتغل ناقصة: بتقف وتقول السبب. لعبة شغالة بدوال undefined
     بتبان سليمة وتقع في نص اللعب. */
  var ECON = g.ECON || null;
  if (!ECON) {
    var why = document.getElementById('build');
    if (why) why.textContent = 'فشل تحميل econ';
    if (document.body) {
      var bx = document.createElement('div');
      bx.setAttribute('style', 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;'
        + 'background:#12100e;color:#ffd166;font:700 18px system-ui;direction:rtl;z-index:99999;text-align:center;padding:24px');
      bx.textContent = 'فشل تحميل econ.js — اللعبة مش هتشتغل ناقصة';
      document.body.appendChild(bx);
    }
    return;
  }
  var CE = g.CE, City = g.City, Car = g.Car, AP = g.Autopilot, Art = g.CEArt;
  /* الموسيقى موديول منفصل. لو مشي، اللعبة بتشتغل بس الختم بيقول كده —
     عشان «مفيش موسيقى» تبان في الشاشة مش تفضل مخبّية. */
  var MUSIC = g.MUSIC || null;
  var vrnd = g.vrnd || Math.random;
  var canvas = document.getElementById('gl');
  var R = new CE.Renderer(canvas);
  /* لو كارت الرسم فقد السياق — بيحصل على الموبايل لما اللعبة تروح في الخلفية
     أو الـGPU يسخن — الشاشة كانت بتتجمد سودا من غير أي كلمة والزرار شغال.
     بنمسك الحدث ونوري رسالة، وبنعيد التحميل بدل ما اللاعب يقعد يبص على حاجة ميتة. */
  (function () {
    if (!canvas || !canvas.addEventListener) return;
    function ctxLost() {
      if (document.getElementById('ctxerr')) return;
      var d = document.createElement('div');
      d.id = 'ctxerr';
      d.setAttribute('style', 'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;' +
        'align-items:center;justify-content:center;gap:8px;background:#12100e;color:#f6d67a;' +
        'font-family:Tajawal,system-ui,sans-serif;text-align:center;padding:24px');
      d.innerHTML = '<div style="font-size:22px;font-weight:700">الشاشة وقفت لحظة</div>' +
        '<div style="font-size:14px;opacity:.85">بنجهّز الرسم تاني…</div>';
      document.body.appendChild(d);
    }
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      ctxLost();
      setTimeout(function () { try { location.reload(); } catch (err) {} }, 1500);
    }, false);
    canvas.addEventListener('webglcontextrestored', function () {
      try { location.reload(); } catch (err) {}
    }, false);
  })();
  /* المحرك بيعلن uSky/uGround ومابيظبطهمش، فالإضاءة المحيطة كانت صفر.
     سماوية دافية + انعكاس أرضي ترابي. */
  /* ضوء المغرب: سما غامقة زرقا من فوق، وانعكاس ترابي دافي من تحت */
  if (R.u && R.u.uSky) R.gl.uniform3f(R.u.uSky, 0.44, 0.46, 0.62);
  if (R.u && R.u.uGround) R.gl.uniform3f(R.u.uGround, 0.50, 0.36, 0.27);
  var MB = CE.MB;
  var Q = new URLSearchParams(location.search);
  var SIM = Q.has('sim') ? parseInt(Q.get('sim') || '1', 10) : 0;
  var SEED = Q.has('seed') ? parseInt(Q.get('seed'), 10) : 20261219;
  /* تيار اللعب: متبذّر بالبذرة، عشان نفس البذرة تدّي نفس المشاوير بالظبط */
  var _gs = (SEED >>> 0) || 1;
  var SEEDED = Q.has('seed');
  /* mulberry32: خلط كويس، مش LCG — الـLCG بيعمل خطوط في توزيع ثنائي الأبعاد */
  function grnd() {
    _gs = (_gs + 0x6D2B79F5) | 0;
    var t = Math.imul(_gs ^ (_gs >>> 15), 1 | _gs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /* عشوائية اللعب: متبذّرة لما ?seed موجودة (عشان القياس يبقى قابل للتكرار)،
     وغير متبذّرة في اللعب العادي عشان كل مرة تبقى مختلفة */
  var GR = SEEDED ? grnd : function () { return Math.random(); };
  g.grnd = GR;

  var city = City.generate(SEED);
  /* وضع المدينة الجديدة (كيت Kenney). مقفول افتراضيًا لحد ما يتأكد. */
  var kitCity = null, kitTex = null, kitCarMesh = null, kitCarTex = null, kitRoadTex = null, kitGrimeTex = null, kitTraffic = null;
  /* كيت المدينة بيتحمّل بعد أول إطار (١٫٣ ميجا): الدالة دي بتتنادى وقت
     البوت لو الملفات موجودة، أو بعدين لما توصل. في اللعب مش بنبدّل
     المدينة تحت إيد اللاعب — بنستنى أول مشوار جديد. */
  function initKitCity() {
    if (!(g.__KIT && g.CEKitCity)) return false;
    if (S && S.mode === 'play') { g.__kitPending = true; return false; }
    try { kitCity = g.CEKitCity.build(R, null, city); }
    catch (e) { g.__kitErr = e.message; kitCity = null; }
    var kimg = new Image();
    kimg.onload = function () {
      /* لازم نثبّت قلب Y قبل الخامة: مسارات تانية في اللعبة بتقفله،
         ولما بيتقفل النوافذ بتاخد لون أبيض من الأطلس (الزجاج الأبيض). */
      R.gl.pixelStorei(R.gl.UNPACK_FLIP_Y_WEBGL, true);
      kitTex = R.texture(kimg, false, true);
    };
    kimg.onerror = function () { kitCity = null; };
    kimg.src = 'tex/kitbld.png';
    try { kitCarMesh = g.CEKitCity.carMesh(R.gl, 'taxi'); } catch (e) {}
    /* الزحمة من كيت العربيات بدل ميشات المدينة القديمة */
    try {
      kitTraffic = ['sedan', 'van', 'hatchback-sports', 'truck'].map(function (n) {
        return g.CEKitCity.carMesh(R.gl, n);
      });
    } catch (e) { kitTraffic = null; }
    var cimg = new Image();
    cimg.onload = function () {
      R.gl.pixelStorei(R.gl.UNPACK_FLIP_Y_WEBGL, true);
      kitCarTex = R.texture(cimg, false, true);
    };
    cimg.src = 'tex/kitcar2.png';
    /* الأسفلت: أطلس 2×2 فيه أربع نسخ من نفس البلاطة (قلب/دوران) فالخدوش
       مش بتتراصّ في شبكة، وفوقه طبقة غبار وبقع على مقياس ٦٠ متر. */
    var rimg = new Image();
    rimg.onload = function () { R.gl.pixelStorei(R.gl.UNPACK_FLIP_Y_WEBGL, true); kitRoadTex = R.texture(rimg, true, true); };
    rimg.src = 'tex/road2.jpg';
    var gimg = new Image();
    gimg.onload = function () { R.gl.pixelStorei(R.gl.UNPACK_FLIP_Y_WEBGL, true); kitGrimeTex = R.texture(gimg, false, true); };
    gimg.src = 'tex/grime.png';
    return true;
  }
  initKitCity();
  var REF_MPS = ECON.REF_MPS;      /* مرجع حد الوقت — ثابت، مش من العربية */
  var REPAIR_PER_HP = ECON.REPAIR_PER_HP;  /* ج.م لكل نقطة ضرر */
  /* البودي ١٤٠ مش ١٠٠: الخبطة ٢٢، فـ١٠٠ كان معناها ٥ خبطات ونهاية اللعبة.
     البودي الأكبر بيوسّع الهامش من غير ما يلمس التصليح (نفس الضرر × ١٫٢)
     ولا الأجرة — تغيير واحد بيعمل حاجة واحدة. */
  var MAXHP = ECON.MAXHP;
  var world = new Car.World(city);
  world.dyn = [];
  var traffic = new Car.Traffic(city, 60, GR);

  /* الزحمة بتزيد مع عدد المشاوير. كل العربيات بتتعمل عند الإقلاع،
     واللي بيشتغل منها هو الأول بس — فكل اللوب اللي بيقرا traffic.cars بيتأثر لوحده. */
  var trafficAll = null;
  function trafficActive(n) {
    if (!trafficAll) trafficAll = traffic.cars.slice();
    var k = Math.max(20, Math.min(trafficAll.length, Math.round(n)));
    traffic.cars = trafficAll.slice(0, k);
  }
  /* خلّي فيه عربيات قريبة من اللاعب: ننقل أبعد عربية لمكان ورا الكاميرا */
  var DIRS2 = [[0, 1], [1, 0], [0, -1], [-1, 0]], seedT = 0;
  function seedTrafficNear(car, dt) {
    seedT += dt; if (seedT < 1.2) return; seedT = 0;
    var near = 1e9, far = null, farD = -1;
    for (var i = 0; i < traffic.cars.length; i++) {
      var t = traffic.cars[i], d = Math.hypot(t.x - car.x, t.z - car.z);
      if (d < near) near = d;
      if (d > farD) { farD = d; far = t; }
    }
    if (near < 75 || !far) return;
    var dirSign = GR() < 0.55 ? 1 : -1, bd = dirSign > 0 ? 130 : 100;
    var bx = car.x + Math.sin(car.yaw) * bd * dirSign, bz = car.z + Math.cos(car.yaw) * bd * dirSign;
    var gi = Math.max(0, Math.min(city.nb, Math.round(bx / city.pitch)));
    var gj = Math.max(0, Math.min(city.nb, Math.round(bz / city.pitch)));
    var d2 = Math.floor(GR() * 4), ni = gi + DIRS2[d2][0], nj = gj + DIRS2[d2][1];
    if (ni < 0 || ni > city.nb || nj < 0 || nj > city.nb) return;
    far.fi = gi; far.fj = gj; far.ti = ni; far.tj = nj; far.dir = d2; far.t = 0.4;
    far.yaw = Math.atan2(ni - gi, nj - gj); far.pull = 0; far.speed = 5; far.lane = 3.0;
    traffic.place(far);
  }

  /* ---------- خامات ---------- */
  /* تبديل قائمة تكستشرات: كل واحدة بتتعمل الأول، ولو نجحت بس بنمسح القديمة.
     اللي بيفشل بيفضل على القديمة بتاعته — مفيش مسح قبل الإنشاء، وده اللي
     كان بيخلي الواجهة تبقى سودة على تليفون مافيهوش ذاكرة كفاية. */
  function swapList(olds, makers, del) {
    var list = olds.slice(), fails = [];
    for (var i = 0; i < makers.length; i++) {
      var fresh = null;
      try { fresh = makers[i](); } catch (e) { fails.push(i); continue; }
      if (!fresh) { fails.push(i); continue; }
      if (list[i]) { try { del(list[i]); } catch (e) {} }
      list[i] = fresh;
    }
    return { list: list, fails: fails };
  }
  g.__swapList = swapList;
  function safeTex(name, make) {
    try { var t0 = make(); if (t0) return t0; TEX_FAILS.push(name + ':null'); } catch (e) { TEX_FAILS.push(name); noteErr(e); }
    return null;
  }
  var TEX_FAILS = [], TEX_SWAPS = 0;
  var tex = {
    fac: [0, 1, 2, 3, 4, 5].map(function (i) { return R.texture(Art.facadeTex(i), true); }),
    shop: R.texture(Art.shopTex(), true),
    sign: R.texture(Art.signAtlas(), false),
    road: R.texture(Art.roadTex(), true),
    walk: R.texture(Art.walkTex(), true),
    spr: R.texture(Art.spriteAtlas(), false),
    shadow: safeTex('shadow', function () { return R.texture(Art.shadowTex(), false); }),
    big: R.texture(Art.bigSignTex(), false),
    sky: R.texture(Art.skyTex(), false, true),
    sun: R.texture(Art.sunTex(), false, true),
    beam: R.texture(Art.beamTex(), false, true)
  };
  var cityMesh = Art.buildCity(R.gl, R, city);

  /* ---------- أشكال العربيات ---------- */
  function addBoxRot(mb, x, y, z, w, h, d, yaw, col, o) {
    o = o || {};
    var c = Math.cos(yaw), s = Math.sin(yaw);
    function T(px, pz) { return [x + px * c + pz * s, z - px * s + pz * c]; }
    var hw = w / 2, hd = d / 2;
    var p = [T(-hw, -hd), T(hw, -hd), T(hw, hd), T(-hw, hd)];
    var y0 = y, y1 = y + h;
    mb.quad([p[0][0], y0, p[0][1]], [p[1][0], y0, p[1][1]], [p[1][0], y1, p[1][1]], [p[0][0], y1, p[0][1]], -s, 0, -c, [0, 0, 1, 0, 1, 1, 0, 1], col);
    mb.quad([p[2][0], y0, p[2][1]], [p[3][0], y0, p[3][1]], [p[3][0], y1, p[3][1]], [p[2][0], y1, p[2][1]], s, 0, c, [0, 0, 1, 0, 1, 1, 0, 1], col);
    mb.quad([p[3][0], y0, p[3][1]], [p[0][0], y0, p[0][1]], [p[0][0], y1, p[0][1]], [p[3][0], y1, p[3][1]], -c, 0, s, [0, 0, 1, 0, 1, 1, 0, 1], col);
    mb.quad([p[1][0], y0, p[1][1]], [p[2][0], y0, p[2][1]], [p[2][0], y1, p[2][1]], [p[1][0], y1, p[1][1]], c, 0, -s, [0, 0, 1, 0, 1, 1, 0, 1], col);
    if (o.top !== false) mb.quad([p[3][0], y1, p[3][1]], [p[2][0], y1, p[2][1]], [p[1][0], y1, p[1][1]], [p[0][0], y1, p[0][1]], 0, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], o.top || col);
  }
  var CAR_COLORS = [[0.15, 0.33, 0.40], [0.85, 0.85, 0.88], [0.16, 0.3, 0.55], [0.7, 0.16, 0.14], [0.2, 0.45, 0.3], [0.35, 0.35, 0.38], [0.9, 0.9, 0.92], [0.55, 0.2, 0.5]];
  function carMB(kind, ci) {
    var mb = new MB(), col = CAR_COLORS[ci % CAR_COLORS.length];
    var glass = [0.16, 0.20, 0.26], glass2 = [0.24, 0.31, 0.40], glassD = [0.055, 0.07, 0.095], dark = [0.1, 0.1, 0.11], tyre = [0.045, 0.045, 0.055], hub = [0.46, 0.47, 0.50], light = [1, 0.95, 0.7], red = [0.85, 0.12, 0.1], chrome0 = [0.72, 0.73, 0.76];
    if (kind === 'tuk') {
      var tukCol = [[0.2, 0.55, 0.35], [0.75, 0.2, 0.18], [0.50, 0.30, 0.16], [0.25, 0.35, 0.65]][ci % 4];
      addBoxRot(mb, 0, 0.16, 0, 1.1, 0.30, 2.0, 0, [0.18, 0.18, 0.2]);
      addBoxRot(mb, 0, 0.44, -0.35, 1.05, 0.62, 1.3, 0, tukCol);
      addBoxRot(mb, 0, 0.44, 0.72, 1.0, 0.5, 0.5, 0, tukCol);
      addBoxRot(mb, 0, 1.05, -0.35, 1.0, 0.42, 1.2, 0, glass, { top: tukCol });
      addBoxRot(mb, 0, 1.5, -0.35, 1.1, 0.08, 1.35, 0, [0.15, 0.15, 0.17]);
      addBoxRot(mb, 0, 0.86, 0.95, 0.95, 0.5, 0.06, 0, [0.55, 0.75, 0.85]);
      addBoxRot(mb, 0.34, 0.6, 0.98, 0.22, 0.16, 0.08, 0, light);
      addBoxRot(mb, -0.34, 0.6, 0.98, 0.22, 0.16, 0.08, 0, light);
      addBoxRot(mb, 0.34, 0.6, -0.95, 0.2, 0.16, 0.08, 0, red);
      addBoxRot(mb, -0.34, 0.6, -0.95, 0.2, 0.16, 0.08, 0, red);
      addWheel(mb, 0, 0.92, 0.27, 1); addWheel(mb, 0.56, -0.62, 0.29, 1); addWheel(mb, -0.56, -0.62, 0.29, -1);
      addBoxRot(mb, 0, 0.52, -0.62, 0.92, 0.10, 0.42, 0, [0.24, 0.16, 0.12]);
      addBoxRot(mb, 0, 0.62, -0.86, 0.92, 0.42, 0.10, 0, [0.24, 0.16, 0.12]);
      addEll(mb, 0, 1.24, 0.42, 0.13, 0.15, 0.13, [0.58, 0.42, 0.30], 8, 6);
      addEll(mb, 0, 1.33, 0.40, 0.135, 0.09, 0.135, [0.10, 0.09, 0.09], 8, 5);
      addPrism(mb, 0.72, 1.12, 0.21, 0.15, 0.17, 0.12, 0.42, [0.82, 0.80, 0.72], {});
      addLimb(mb, -0.20, 1.06, 0.46, -0.30, 0.88, 0.78, 0.05, 0.04, [0.58, 0.42, 0.30]);
      addLimb(mb, 0.20, 1.06, 0.46, 0.30, 0.88, 0.78, 0.05, 0.04, [0.58, 0.42, 0.30]);
      addBoxRot(mb, 0, 0.86, 0.82, 0.66, 0.05, 0.06, 0, dark);
      addBoxRot(mb, 0.60, 0.92, 0.86, 0.16, 0.10, 0.05, 0, dark);
      addBoxRot(mb, -0.60, 0.92, 0.86, 0.16, 0.10, 0.05, 0, dark);
    } else if (kind === 'micro') {
      /* نفس لغة شكل التاكسي: كبينة أضيق من البدن، إزاز أغمق من البدن، عجل غامق بطاسة فاتحة */
      var mcol = [[0.90, 0.89, 0.86], [0.22, 0.42, 0.66], [0.78, 0.33, 0.22]][ci % 3];
      var mroof = [mcol[0] * 0.84, mcol[1] * 0.84, mcol[2] * 0.84];
      addBoxRot(mb, 0, 0.78, 0, 2.02, 0.96, 5.2, 0, mcol, { top: mroof });
      addBoxRot(mb, 0, 1.52, -0.05, 1.44, 0.62, 4.2, 0, glassD);
      addBoxRot(mb, 0, 1.90, -0.05, 1.52, 0.16, 4.34, 0, mroof, { top: [0.70, 0.70, 0.72] });
      addBoxRot(mb, 0, 1.50, 2.20, 1.40, 0.58, 0.12, 0, glassD);
      addBoxRot(mb, 0, 1.50, -2.20, 1.40, 0.58, 0.12, 0, glassD);
      addBoxRot(mb, 0, 0.34, 2.62, 1.98, 0.34, 0.14, 0, dark);
      addBoxRot(mb, 0, 0.34, -2.62, 1.98, 0.34, 0.14, 0, dark);
      addBoxRot(mb, 0.72, 0.64, 2.63, 0.46, 0.26, 0.12, 0, light); addBoxRot(mb, -0.72, 0.64, 2.63, 0.46, 0.26, 0.12, 0, light);
      addBoxRot(mb, 0.72, 0.64, -2.63, 0.46, 0.26, 0.12, 0, red); addBoxRot(mb, -0.72, 0.64, -2.63, 0.46, 0.26, 0.12, 0, red);
      for (var w = 0; w < 4; w++) addWheel(mb, w % 2 ? 0.94 : -0.94, w < 2 ? 1.72 : -1.72, 0.35, w % 2 ? 1 : -1);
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
      addBoxRot(mb, 0, 0.42, 2.70, 0.56, 0.17, 0.04, 0, [0.94, 0.94, 0.90]);
    } else if (kind === 'truck') {
      var tcol = [[0.72, 0.24, 0.18], [0.18, 0.40, 0.60], [0.46, 0.27, 0.16], [0.26, 0.48, 0.34]][ci % 4];
      addBoxRot(mb, 0, 0.4, 1.55, 2.05, 1.42, 2.1, 0, tcol);
      addBoxRot(mb, 0, 1.06, 1.42, 1.85, 0.6, 0.9, 0, glass, { top: tcol });
      addBoxRot(mb, 0, 0.34, 2.56, 2.0, 0.46, 0.12, 0, [0.2, 0.2, 0.22]);
      addBoxRot(mb, 0, 0.55, -1.5, 2.15, 1.95, 3.5, 0, [0.9, 0.88, 0.83], { top: [0.74, 0.72, 0.68] });
      addBoxRot(mb, 0, 1.52, -1.5, 2.17, 0.22, 3.5, 0, tcol);
      addBoxRot(mb, 0, 0.66, -3.27, 1.95, 1.55, 0.06, 0, [0.80, 0.78, 0.74]);
      addBoxRot(mb, 0, 0.66, -3.31, 0.09, 1.55, 0.06, 0, [0.42, 0.42, 0.44]);
      addBoxRot(mb, 0, 0.26, -3.2, 1.9, 0.2, 0.14, 0, [0.2, 0.2, 0.22]);
      addBoxRot(mb, 0.74, 0.42, -3.3, 0.3, 0.18, 0.06, 0, red); addBoxRot(mb, -0.74, 0.42, -3.3, 0.3, 0.18, 0.06, 0, red);
      for (var w2 = 0; w2 < 4; w2++) addWheel(mb, w2 % 2 ? 1.0 : -1.0, w2 < 2 ? 1.6 : -2.2, 0.38, w2 % 2 ? 1 : -1);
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
      addBoxRot(mb, 0, 0.40, -3.36, 0.58, 0.18, 0.04, 0, [0.94, 0.94, 0.90]);
    } else {
      addPrism(mb, 0.30, 1.04, 0.90, 2.14, 0.93, 2.16, 0, col, { top: col });
      addPrism(mb, 1.02, 1.64, 0.80, 1.24, 0.66, 0.88, -0.12, glass, { top: col, front: glass2, back: glass2 });
      addBoxRot(mb, 0, 1.64, -0.1, 1.30, 0.06, 1.95, 0, col);
      addBoxRot(mb, 0.62, 0.34, 2.12, 0.42, 0.2, 0.1, 0, light); addBoxRot(mb, -0.62, 0.34, 2.12, 0.42, 0.2, 0.1, 0, light);
      addBoxRot(mb, 0.62, 0.34, -2.12, 0.42, 0.2, 0.1, 0, red); addBoxRot(mb, -0.62, 0.34, -2.12, 0.42, 0.2, 0.1, 0, red);
      addBoxRot(mb, 0, 0.16, 2.18, 1.9, 0.18, 0.24, 0, [0.2, 0.2, 0.22]);
      addBoxRot(mb, 0, 0.16, -2.18, 1.9, 0.18, 0.24, 0, [0.2, 0.2, 0.22]);
      for (var w3 = 0; w3 < 4; w3++) addWheel(mb, w3 % 2 ? 0.88 : -0.88, w3 < 2 ? 1.35 : -1.35, 0.34, w3 % 2 ? 1 : -1);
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
      addLimb(mb, 0.62, 0.16, -2.05, 0.62, 0.16, -2.34, 0.045, 0.045, chrome0);
    }
    return CE.meshOf(R.gl, mb);
  }
  var meshes = { car: [], micro: [carMB('micro', 0), carMB('micro', 1), carMB('micro', 2)], truck: [carMB('truck', 0), carMB('truck', 1), carMB('truck', 2)], tuk: [carMB('tuk', 0), carMB('tuk', 1), carMB('tuk', 2), carMB('tuk', 3)], taxi: null };
  function meshOfKind(t) {
    if (t.kind === 'tuk') return meshes.tuk[t.col % meshes.tuk.length];
    if (t.kind === 'micro') return meshes.micro[t.col % meshes.micro.length];
    if (t.kind === 'truck') return meshes.truck[t.col % meshes.truck.length];
    return meshes.car[t.col % meshes.car.length];
  }
  for (var ci = 0; ci < CAR_COLORS.length; ci++) meshes.car.push(carMB('car', ci));
  /* التاكسي */
  function quadOut(mb, a, b, c, d, nx, ny, nz, col) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * nx + cy * ny + cz * nz < 0) { var tb = b; b = d; d = tb; }
    mb.quad(a, b, c, d, nx, ny, nz, [0, 0, 1, 0, 1, 1, 0, 1], col);
  }
  /* جسم مخروطي (قاعدة أوسع من القمة) — للكبينة المايلة */
  function addPrism(mb, y0, y1, hw0, hd0, hw1, hd1, cz, col, o) {
    o = o || {};
    var B = [[-hw0, y0, cz - hd0], [hw0, y0, cz - hd0], [hw0, y0, cz + hd0], [-hw0, y0, cz + hd0]];
    var T = [[-hw1, y1, cz - hd1], [hw1, y1, cz - hd1], [hw1, y1, cz + hd1], [-hw1, y1, cz + hd1]];
    quadOut(mb, B[0], B[1], T[1], T[0], 0, 0, -1, o.back || col);
    quadOut(mb, B[1], B[2], T[2], T[1], 1, 0, 0, o.side || col);
    quadOut(mb, B[2], B[3], T[3], T[2], 0, 0, 1, o.front || col);
    quadOut(mb, B[3], B[0], T[0], T[3], -1, 0, 0, o.side || col);
    if (o.top !== false) quadOut(mb, T[3], T[2], T[1], T[0], 0, 1, 0, o.top || col);
  }

  /* عجلة أسطوانية: tread بحلقات + وشّين. العجلة المربعة كانت أكبر حاجة
     بتخلي العربية تقرا صندوق — العجلة المدورة هي أول إشارة "عربية". */
  function triOut(mb, a, b, c, nx, ny, nz, col) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * nx + cy * ny + cz * nz < 0) { var tb = b; b = c; c = tb; }
    mb.tri(a, b, c, nx, ny, nz, col);
  }
  function addCyl(mb, x, y, z, r, halfW, col, hubCol, sides) {
    var n = sides || 16;
    for (var i = 0; i < n; i++) {
      var a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI, am = (a0 + a1) / 2;
      var y0 = y + Math.cos(a0) * r, z0 = z + Math.sin(a0) * r;
      var y1 = y + Math.cos(a1) * r, z1 = z + Math.sin(a1) * r;
      quadOut(mb, [x - halfW, y0, z0], [x + halfW, y0, z0], [x + halfW, y1, z1], [x - halfW, y1, z1],
        0, Math.cos(am), Math.sin(am), col);
    }
    for (var s = -1; s <= 1; s += 2) {
      var cx = x + s * halfW, C = [cx, y, z];
      for (var j = 0; j < n; j++) {
        var b0 = j / n * 2 * Math.PI, b1 = (j + 1) / n * 2 * Math.PI;
        var A = [cx, y + Math.cos(b0) * r * 0.99, z + Math.sin(b0) * r * 0.99];
        var B = [cx, y + Math.cos(b1) * r * 0.99, z + Math.sin(b1) * r * 0.99];
        triOut(mb, C, A, B, s, 0, 0, hubCol || col);
      }
    }
  }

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
    var seg = 6, base = mb.v, i, e;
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
    addEll(mb, x0, y0, z0, r0, r0, r0, col, 5, 3);
    addEll(mb, x1, y1, z1, r1, r1, r1, col, 5, 3);
  }
  /* عجلة مفصلة: إطار + جنط + صرة + مسامير */
  function addWheel(mb, x, z, r, side) {
    addCyl(mb, x, r, z, r, r * 0.36, [0.05, 0.05, 0.06], [0.16, 0.16, 0.18], 14);
    addCyl(mb, x + side * r * 0.02, r, z, r * 0.58, r * 0.40, [0.52, 0.53, 0.56], [0.66, 0.67, 0.70], 12);
    addCyl(mb, x + side * r * 0.05, r, z, r * 0.20, r * 0.44, [0.30, 0.30, 0.33], [0.72, 0.73, 0.76], 8);
  }
  function buildTaxi() {
    var mb = new MB(), gmb = new MB();
    var yellow = [0.99, 0.78, 0.08], yellowD = [0.90, 0.68, 0.06], black = [0.08, 0.08, 0.10],
        white = [0.96, 0.96, 0.93], glass = [0.30, 0.36, 0.46], glass2 = [0.44, 0.52, 0.62],
        tyre = [0.05, 0.05, 0.06], hub = [0.44, 0.45, 0.48], chrome = [0.82, 0.83, 0.85],
        lamp = [1, 0.96, 0.76], red = [0.86, 0.10, 0.08], amber = [0.95, 0.55, 0.08];
    function wheel(z, side) {
      var x = side * 1.00;
      /* تجويف الرفرف غامق ورا العجلة عشان العجلة تبان جوّه قوس */
      addBoxRot(mb, x - side * 0.10, 0.02, z, 0.26, 0.78, 0.86, 0, [0.05, 0.05, 0.055]);
      addCyl(mb, x, 0.37, z, 0.37, 0.135, tyre, hub, 18);
      /* صرة العجلة: دايرة فاتحة أصغر على الوش */
      addCyl(mb, x + side * 0.005, 0.37, z, 0.19, 0.145, hub, [0.62, 0.63, 0.66], 14);
    }
    wheel(1.40, 1); wheel(1.40, -1); wheel(-1.42, 1); wheel(-1.42, -1);
    /* بدن + رفارف */
    /* الوش الخلفي بياخد أصفر مضروب في ٢.٥+: الشمس جايّة من قدام، والشبكة بتحسب
       ambient بس للوش اللي ورا (حوالي 0.22) فالتاكسي كان بيبان مقطوع من ورا.
       اللون فوق ١ مقصود — ده مش أبيض، ده أصفر عايش في الضل. */
    addPrism(mb, 0.40, 0.94, 0.90, 2.14, 0.93, 2.16, 0, yellow, { top: yellow, back: [2.55, 2.18, 0.62] });
    addBoxRot(mb, 0, 0.60, 1.42, 1.99, 0.30, 0.98, 0, yellowD, { top: yellow });
    addBoxRot(mb, 0, 0.60, -1.42, 1.99, 0.30, 0.98, 0, yellowD, { top: yellow });
    /* كبوت وشنطة */
    addBoxRot(mb, 0, 0.94, 1.62, 1.80, 0.06, 1.02, 0, yellow);
    addBoxRot(mb, 0, 0.94, -1.80, 1.80, 0.07, 0.66, 0, yellow);
    /* كابينة مايلة: الإزاز بقى طبقة شفافة لوحده، وجوّه صالون وسواق */
    addPrism(gmb, 0.94, 1.68, 0.85, 1.48, 0.70, 1.00, -0.22,
      [0.62, 0.74, 0.86], { top: false, front: [0.78, 0.88, 0.98], back: [0.70, 0.82, 0.92] });
    (function interior() {
      var seat = [0.24, 0.42, 0.46], seatD = [0.17, 0.32, 0.36], dash = [0.18, 0.18, 0.20];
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
    })();
    addBoxRot(mb, 0, 1.68, -0.22, 1.42, 0.08, 2.02, 0, yellow);
    /* قوايم (أعمدة) على أركان الكابينة */
    addBoxRot(mb, 0.82, 0.94, 1.18, 0.10, 0.62, 0.12, 0, yellow);
    addBoxRot(mb, -0.82, 0.94, 1.18, 0.10, 0.62, 0.12, 0, yellow);
    addBoxRot(mb, 0.82, 0.94, -1.60, 0.10, 0.62, 0.12, 0, yellow);
    addBoxRot(mb, -0.82, 0.94, -1.60, 0.10, 0.62, 0.12, 0, yellow);
    /* أبواب: خط فاصل */
    addBoxRot(mb, 0.935, 0.46, 0.30, 0.02, 0.46, 0.04, 0, black);
    addBoxRot(mb, -0.935, 0.46, 0.30, 0.02, 0.46, 0.04, 0, black);
    addBoxRot(mb, 0.935, 0.46, -1.00, 0.02, 0.46, 0.04, 0, black);
    addBoxRot(mb, -0.935, 0.46, -1.00, 0.02, 0.46, 0.04, 0, black);
    /* شريط أبيض/أسود */
    addBoxRot(mb, 0, 0.56, 0, 1.945, 0.10, 4.20, 0, black);
    addBoxRot(mb, 0, 0.67, 0, 1.955, 0.06, 4.20, 0, white);
    addBoxRot(mb, 0, 0.74, 0, 1.945, 0.10, 4.20, 0, black);
    /* وش: شبكة وفوانيس وإشارات وإكصدام */
    addBoxRot(mb, 0, 0.72, 2.15, 1.06, 0.26, 0.08, 0, black);
    addBoxRot(mb, 0, 0.70, 2.15, 1.10, 0.03, 0.10, 0, chrome);
    addBoxRot(mb, 0.64, 0.76, 2.15, 0.44, 0.20, 0.09, 0, lamp);
    addBoxRot(mb, -0.64, 0.76, 2.15, 0.44, 0.20, 0.09, 0, lamp);
    addBoxRot(mb, 0.80, 0.56, 2.14, 0.20, 0.12, 0.08, 0, amber);
    addBoxRot(mb, -0.80, 0.56, 2.14, 0.20, 0.12, 0.08, 0, amber);
    addBoxRot(mb, 0, 0.40, 2.16, 1.90, 0.16, 0.20, 0, chrome);
    addBoxRot(mb, 0, 0.52, 2.15, 0.52, 0.14, 0.06, 0, white);
    /* ورى: الفالانس ب يوصل البانل بالاكصدام، والقاع متقفل، والاكصدام عنده
       شريط كاوتش فوقه — عشان البدن والاكصدام يقروا كتلة واحدة مش حاجتين. */
    addBoxRot(mb, 0, 0.30, -2.04, 1.94, 0.14, 0.28, 0, [2.30, 1.95, 0.50], { top: false });
    addBoxRot(mb, 0, 0.78, -2.15, 0.92, 0.26, 0.08, 0, black);
    addBoxRot(mb, 0.62, 0.80, -2.16, 0.48, 0.24, 0.10, 0, [4.2, 0.55, 0.42], { top: false });
    addBoxRot(mb, -0.62, 0.80, -2.16, 0.48, 0.24, 0.10, 0, [4.2, 0.55, 0.42], { top: false });
    addBoxRot(mb, 0, 0.44, -2.15, 1.94, 0.06, 0.20, 0, [0.22, 0.22, 0.24], { top: false });
    /* (شريط كروم عريض كان تحت الإكصدام وكان أفتح حاجة في الكادر — اتشال) */
    addBoxRot(mb, 0, 0.52, -2.15, 0.54, 0.15, 0.06, 0, [3.6, 3.5, 3.2], { top: false });
    /* قاع العربية: من غير الصندوق ده بتشوف الطريق من تحت الاكصدام */
    addBoxRot(mb, 0, 0.04, -0.05, 1.76, 0.34, 3.90, 0, [0.055, 0.055, 0.062], { top: false });
    /* ---------- الخلف: ده اللي اللاعب بيشوفه ١٠٠٪ من الوقت ---------- */
    /* إزاز خلفي مايل للأمام من خط السطح، مش حيطة واقفة */
    addPrism(gmb, 1.02, 1.56, 0.80, 0.30, 0.68, 0.18, -1.30, [0.62, 0.74, 0.86], { top: false, front: [0.78, 0.88, 0.98], back: [0.70, 0.82, 0.92] });
    addBoxRot(mb, 0, 1.56, -1.24, 1.44, 0.10, 0.30, 0, yellow, { top: yellow });
    /* غطا الشنطة: مستوى لوحده تحت الإزاز، وفاصل غامق على الحرف */
    addBoxRot(mb, 0, 0.94, -1.80, 1.86, 0.05, 0.72, 0, yellowD, { top: yellow });
    addBoxRot(mb, 0, 0.965, -1.44, 1.80, 0.02, 0.05, 0, [0.30, 0.26, 0.10]);
    /* نمرة مصر: أبيض بحروف غامقة */
    /* النمرة: الوش أبيض بيفضل أبيض حتى في الضل — قيم فوق ١ بتتغلب على
       الإضاءة (نفس حيلة الفوانيس). الحروف غامقة جدًا عشان التباين. */
    /* تجويف النمرة: إطار غامق حواليها، فوش الشنطة بقى مستويين مش لوح واحد */
    addBoxRot(mb, 0, 0.66, -2.185, 0.66, 0.26, 0.02, 0, [0.55, 0.44, 0.18]);
    addBoxRot(mb, 0, 0.66, -2.19, 0.54, 0.17, 0.02, 0, [2.60, 2.60, 2.50], { top: [2.2, 2.2, 2.1] });
    /* خط ظل تحت الشنطة: بيفصل الوش العلوي عن السفلي */
    addBoxRot(mb, 0, 0.52, -2.19, 1.62, 0.035, 0.02, 0, [0.42, 0.34, 0.12]);
    addBoxRot(mb, -0.15, 0.66, -2.205, 0.07, 0.11, 0.02, 0, [0.10, 0.10, 0.14]);
    addBoxRot(mb, 0.02, 0.66, -2.205, 0.07, 0.11, 0.02, 0, [0.10, 0.10, 0.14]);
    addBoxRot(mb, 0.17, 0.66, -2.205, 0.07, 0.11, 0.02, 0, [0.10, 0.10, 0.14]);
    /* إكصدام خلفي بارز بلون مختلف */
    /* الإكصدام: جوه عرض البدن شوية، وغامق — مش لوح فاتح على عرض العربية */
    addBoxRot(mb, 0, 0.33, -2.20, 1.80, 0.22, 0.14, 0, [0.13, 0.13, 0.15], { top: [0.20, 0.20, 0.22] });
    addBoxRot(mb, 0, 0.44, -2.215, 1.70, 0.015, 0.10, 0, [0.30, 0.30, 0.32]);
    /* فوانيس بيلفّوا على الحرف: وش خلفي + قطعة على الجنب */
    [1, -1].forEach(function (s) {
      addBoxRot(mb, s * 0.66, 0.86, -2.18, 0.46, 0.22, 0.06, 0, [0.92, 0.14, 0.10]);
      addBoxRot(mb, s * 0.93, 0.86, -2.02, 0.05, 0.20, 0.26, 0, [0.86, 0.12, 0.09]);
      addBoxRot(mb, s * 0.66, 0.74, -2.19, 0.30, 0.06, 0.05, 0, [0.99, 0.55, 0.10]);
    });
    /* لافتة التاكسي على السطح: أعلى حاجة، وبتتقري من ورا */
    addBoxRot(mb, 0, 1.86, -0.30, 0.66, 0.30, 0.30, 0, [1.05, 0.90, 0.24], { top: [1.05, 0.98, 0.50] });
    addBoxRot(mb, 0, 1.94, -0.30, 0.68, 0.05, 0.32, 0, [0.20, 0.16, 0.10]);
    addBoxRot(mb, 0, 1.82, -0.44, 0.56, 0.20, 0.03, 0, [1.0, 0.98, 0.80]);
    /* مرايات */
    addBoxRot(mb, 0.99, 1.02, 0.92, 0.22, 0.14, 0.10, 0, black);
    addBoxRot(mb, -0.99, 1.02, 0.92, 0.22, 0.14, 0.10, 0, black);
    addBoxRot(mb, 0, 1.76, -0.22, 0.56, 0.22, 0.24, 0, [0.70, 0.69, 0.65], { top: [0.66, 0.65, 0.61] });
    addBoxRot(mb, 0, 1.76, -0.22, 0.60, 0.03, 0.26, 0, [0.30, 0.30, 0.32]);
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
    return CE.meshOf(R.gl, mb);
  }
  meshes.taxi = buildTaxi();

  /* ---------- عناصر ثابتة (نخل، باعة، عربيات واقفة) في شكل واحد ---------- */
  (function () {
    var mb = new MB(), SP = 128 / 512;
    function cellUV(i) {
      var cx = i % 4, cy = Math.floor(i / 4);
      return [cx * SP, 1 - (cy + 1) * SP, (cx + 1) * SP, 1 - cy * SP];
    }
    function crossQuad(x, z, w, h, i, yaw, y0) {
      var uv = cellUV(i), Y = y0 || 0;
      var uvs = [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]];
      var a = [x - w / 2, Y, z], b = [x + w / 2, Y, z], c = [x + w / 2, Y + h, z], d = [x - w / 2, Y + h, z];
      mb.quad(a, b, c, d, 0, 0, 1, uvs, [1, 1, 1]);
      mb.quad([x, Y, z + w / 2], [x, Y, z - w / 2], [x, Y + h, z - w / 2], [x, Y + h, z + w / 2], 1, 0, 0, uvs, [1, 1, 1]);
    }
    for (var i = 0; i < city.props.length; i++) {
      var p = city.props[i];
      if (p.t === 'palm') crossQuad(p.x, p.z, 5.4 * (p.s || 1), 9 * (p.s || 1), 0);
      else if (p.t === 'vendor') crossQuad(p.x, p.z, 4.2, 3.0, 1);
      else if (p.t === 'kiosk') crossQuad(p.x, p.z, 3.4, 3.0, 2);
      else if (p.t === 'bin') crossQuad(p.x, p.z, 1.4, 1.2, 3);
      else if (p.t === 'monument') {
        addBoxRot(mb, p.x, 0, p.z, 7, 1.2, 7, 0, [0.78, 0.74, 0.66], { top: [0.7, 0.66, 0.6] });
        addBoxRot(mb, p.x, 1.2, p.z, 2.2, 13, 2.2, 0, [0.85, 0.8, 0.7], { top: [0.75, 0.7, 0.62] });
        addBoxRot(mb, p.x, 14.2, p.z, 1.2, 2.4, 1.2, 0, [0.9, 0.85, 0.72]);
      }
    }
    /* مشاة على الأرصفة */
    for (var b = 0; b < city.blocks.length; b++) {
      var bk = city.blocks[b];
      if (bk.plaza) continue;
      var n = 6 + Math.floor(GR() * 7);
      for (var k = 0; k < n; k++) {
        var side = Math.floor(GR() * 4), px, pz;
        if (side === 0) { px = bk.x0 + GR() * (bk.x1 - bk.x0); pz = bk.z0 + 3.5 + GR() * 1.1; }
        else if (side === 1) { px = bk.x0 + GR() * (bk.x1 - bk.x0); pz = bk.z1 - 3.5 - GR() * 1.1; }
        else if (side === 2) { px = bk.x0 + 3.5 + GR() * 1.1; pz = bk.z0 + GR() * (bk.z1 - bk.z0); }
        else { px = bk.x1 - 3.5 - GR() * 1.1; pz = bk.z0 + GR() * (bk.z1 - bk.z0); }
        crossQuad(px, pz, 1.7, 2.0, 4 + Math.floor(GR() * 4), 0, 0.18);
      }
    }
    /* عربيات واقفة */
    for (var pc = 0; pc < city.parked.length; pc++) {
      var pk = city.parked[pc];
      var c = CAR_COLORS[pk.col % CAR_COLORS.length];
      addBoxRot(mb, pk.x, 0.32, pk.z, 1.8, 0.72, 4.2, pk.yaw, c);
      addBoxRot(mb, pk.x, 1.02, pk.z, 1.66, 0.6, 2.2, pk.yaw, [0.16, 0.2, 0.26]);
      for (var wq = 0; wq < 4; wq++) {
        var lx = wq % 2 ? 0.86 : -0.86, lz = wq < 2 ? 1.32 : -1.32;
        var cs = Math.cos(pk.yaw), sn = Math.sin(pk.yaw);
        addBoxRot(mb, pk.x + lx * cs + lz * sn, 0, pk.z - lx * sn + lz * cs, 0.22, 0.58, 0.58, pk.yaw, [0.1, 0.1, 0.11]);
      }
    }
    /* إشارات مرور */
    for (var li = 0; li < city.lights.length; li++) {
      var lg = city.lights[li];
      var corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (var cc = 0; cc < 4; cc++) {
        var lx2 = lg.x + corners[cc][0] * (city.roadW / 2 + 1.2), lz2 = lg.z + corners[cc][1] * (city.roadW / 2 + 1.2);
        addBoxRot(mb, lx2, 0, lz2, 0.22, 5.4, 0.22, 0, [0.3, 0.3, 0.32]);
        addBoxRot(mb, lx2, 4.4, lz2, 0.5, 1.2, 0.5, 0, [0.16, 0.16, 0.18]);
      }
    }
    g.__staticMesh = CE.meshOf(R.gl, mb);
  })();
  var staticMesh = g.__staticMesh;

  /* ---------- حالة اللعبة ---------- */
  var M = CE.M;
  /* دوال الفريم المشتركة من المحرك: مصفوفات معاد استخدامها ومخزن نسخ */
  var tmpM = M.tmp, instMats = M.instMats;
  var I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  var S = {
    mode: 'menu', money: 0, trips: 0, best: 0, phase: 'idle', target: null, minPay: 0,
    timeLeft: 0, timeLimit: 0, car: null, dist: 0, combo: 0, lastPayout: 0, runTrips: 0, runMoney: 0,
    up: { eng: 0, tire: 0, brake: 0, armor: 0 }, muted: false, started: false
  };
  try { S.best = parseInt(localStorage.getItem('cc_best') || '0', 10) || 0; } catch (e) { }

  var el = {
    hud: document.getElementById('hud'), money: document.getElementById('money'), timer: document.getElementById('timer'),
    kmh: document.getElementById('kmh'), dmg: document.getElementById('dmgbar'), hpfill: document.getElementById('hpfill'), trips: document.getElementById('trips'),
    obj: document.getElementById('objective'), arrow: document.getElementById('arrow'), mini: document.getElementById('minimap'),
    stop: document.getElementById('stopsign'),
    toast: document.getElementById('toast'), start: document.getElementById('scr-start'), over: document.getElementById('scr-over'),
    pause: document.getElementById('scr-pause'), upg: document.getElementById('upgrades'), mp: document.getElementById('money-pause'),
    bestS: document.getElementById('best-start-line'), bestO: document.getElementById('best-over-line'), overStats: document.getElementById('over-stats'),
    build: document.getElementById('build'),
    perf: document.getElementById('perf'), perfHot: document.getElementById('perfhot')
  };
  /* ---------- لوحة الأداء على الشاشة ----------
     الأرقام كانت موجودة في العدّادات بس محمد مش بيكتب URL على تليفونه،
     فاللوحة بتفتح بتلات دقّات على الركن أو بـ?perf=1. بتعرض:
     fps (وسيط آخر ٤ ثواني) · ms/frame · draw calls · مثلثات.
     قراءة الأرقام من R.stats وPROF، مفيش أي حساب زيادة في اللوب. */
  var PERF_ON = Q.has('perf');
  function perfSet(on) {
    PERF_ON = on;
    if (el.perf) el.perf.className = on ? '' : 'hidden';
  }
  perfSet(PERF_ON);
  (function () {
    if (!el.perfHot) return;
    var taps = 0, tapT = 0;
    el.perfHot.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var now = Date.now();
      taps = (now - tapT < 900) ? taps + 1 : 1;
      tapT = now;
      if (taps >= 3) { taps = 0; perfSet(!PERF_ON); }
    }, false);
  })();
  function perfPaint() {
    if (!PERF_ON || !el.perf) return;
    el.perf.textContent = fpsMed + ' fps · ' + (PROF.ms || 0) + ' ms\n' +
      (PROF.draws || 0) + ' draws · ' + Math.round(PROF.tris || 0) + ' tris';
  }
  g.__perf = { on: function () { return PERF_ON; }, set: perfSet, paint: perfPaint };
  var mini = el.mini.getContext('2d');

  /* أي تكستشر بيفشل بيرجع null بدل ما يرمي ويكسر اللي بعده، وبيتسجل بالاسم */
  /* عدد مرات فشل رفع تكستشر: بيتقرا من لوحة التلات دقّات. صفر هو الطبيعي. */
  function swapOne(name, make) {
    var fresh = null;
    try { fresh = make(); } catch (e) { TEX_FAILS.push(name); noteErr(e); return false; }
    if (!fresh) { TEX_FAILS.push(name + ':null'); return false; }
    var old = name === 'road' ? tex.road : name === 'walk' ? tex.walk : tex.fac[+name.slice(3)];
    try { if (old) R.gl.deleteTexture(old); } catch (e) {}
    if (name === 'road') tex.road = fresh;
    else if (name === 'walk') tex.walk = fresh;
    else tex.fac[+name.slice(3)] = fresh;
    TEX_SWAPS++;
    return true;
  }
  g.__texStats = function () { return { swaps: TEX_SWAPS, fails: TEX_FAILS.slice() }; };
  /* تكستشرات CC0 حقيقية (AmbientCG، منسوخة في الريبو): بتحمّل بعد أول فريم
     وبتتبدّل في مكانها. ?lite=1 بيسيب التكسشر المرسوم بالإيد. */
  (function () {
    if (Q.has('lite') || !Art.setImg) return;
    var FILES = { asphalt: 'tex/asphalt.jpg', paving: 'tex/paving.jpg', plaster: 'tex/plaster.jpg' };
    var keys = Object.keys(FILES), left = keys.length, done = 0, fired = false;
    function finish() {
      if (fired || ++done < left) return;
      fired = true;
      /* تبديل واحد واحد: بنعمل الجديدة الأول، ولو نجحت بس بنمسح القديمة.
         قبل كده كان بيعمل ٨ تكستشرات جديدة كلها وبعدين يمسح القديمة كلها،
         ولو واحدة فشلت (ذاكرة على تليفون ضعيف) كان بيمسح القديمة اللي شغالة
         والباقي بيترسم أسود — ودي كانت واجهة سودة على A16. */
      var olds = [tex.road, tex.walk].concat(tex.fac);
      var makers = [
        function () { return R.texture(Art.roadTex(), true); },
        function () { return R.texture(Art.walkTex(), true); }
      ];
      for (var i = 0; i < 6; i++) (function (n) {
        makers.push(function () { return R.texture(Art.facadeTex(n), true); });
      })(i);
      var res = swapList(olds, makers, function (tt) { R.gl.deleteTexture(tt); });
      tex.road = res.list[0]; tex.walk = res.list[1];
      for (var f2 = 0; f2 < 6; f2++) tex.fac[f2] = res.list[2 + f2];
      for (var q2 = 0; q2 < res.fails.length; q2++) TEX_FAILS.push(['road', 'walk', 'fac0', 'fac1', 'fac2', 'fac3', 'fac4', 'fac5'][res.fails[q2]]);
      TEX_SWAPS += res.list.length - res.fails.length;
    }
    keys.forEach(function (k) {
      var im = new Image();
      im.onload = function () { try { Art.setImg(k, im); } catch (e) { noteErr(e); } finish(); };
      im.onerror = finish;
      im.src = FILES[k];
    });
  })();

  /* ختم البيلد: أداة تطوير، مش حاجة اللاعب يشوفها.
     مخفي افتراضيًا؛ بيظهر مع ?debug=1 أو بتلات دقّات على الركن الأعلى يمين. */
  (function () {
    if (!el.build) return;
    function show(v) { el.build.style.display = v ? 'block' : 'none'; }
    var on = Q.has('debug');
    show(on);
    if (on) return;
    var taps = 0, t0 = 0;
    document.addEventListener('pointerdown', function (e) {
      if (!(e.clientX > window.innerWidth - 80 && e.clientY < 80)) return;
      var now = Date.now();
      if (now - t0 > 800) taps = 0;
      t0 = now;
      if (++taps >= 3) { taps = 0; show(el.build.style.display !== 'block'); }
    }, true);
  })();

  function toast(title, sub, ms) {
    el.toast.querySelector('b').textContent = title;
    el.toast.querySelector('i').textContent = sub || '';
    el.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 1800);
  }

  /* ---------- صوت (WebAudio، من غير ملفات) ---------- */
  var AU = { ctx: null, on: true, ready: false };
  function audioInit() {
    if (AU.ready || AU.failed) return;
    try { audioBuild(); } catch (e) { AU.ready = false; AU.failed = true; AU.on = false; noteErr(e); }
  }
  function audioBuild() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { AU.failed = true; return; }
    var ctx = new AC();
    AU.ctx = ctx;
    /* 0.7 مش 0.5: المقاسات على الرندر طلعت الميكس كله هادي -22dB تحت السقف. */
    AU.master = ctx.createGain(); AU.master.gain.value = MASTER_GAIN; AU.master.connect(ctx.destination);
    if (MUSIC) { try { AU.music = MUSIC.build(ctx, AU.master); } catch (e) { AU.music = null; noteErr(e); } }
    /* موتور */
    AU.o1 = ctx.createOscillator(); AU.o1.type = 'sawtooth';
    AU.o2 = ctx.createOscillator(); AU.o2.type = 'square';
    AU.filt = ctx.createBiquadFilter(); AU.filt.type = 'lowpass'; AU.filt.frequency.value = 900;
    AU.eng = ctx.createGain(); AU.eng.gain.value = 0;
    AU.o1.connect(AU.filt); AU.o2.connect(AU.filt); AU.filt.connect(AU.eng); AU.eng.connect(AU.master);
    AU.o1.start(); AU.o2.start();
    /* ضوضاء الكاوتش */
    var buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = GR() * 2 - 1;
    AU.noiseBuf = buf;
    var ns = ctx.createBufferSource(); ns.buffer = buf; ns.loop = true;
    AU.skidF = ctx.createBiquadFilter(); AU.skidF.type = 'bandpass'; AU.skidF.frequency.value = 2400; AU.skidF.Q.value = 1.2;
    AU.skidG = ctx.createGain(); AU.skidG.gain.value = 0;
    ns.connect(AU.skidF); AU.skidF.connect(AU.skidG); AU.skidG.connect(AU.master); ns.start();
    AU.ready = true;
  }
  function duckMusic() { if (AU.music) { try { AU.music.duck(0.45, 300); } catch (e) { noteErr(e); } } }
  function beep(freq, dur, type, vol) {
    if (!AU.ready || !AU.on) return;
    duckMusic();
    try { beep2(freq, dur, type, vol); } catch (e) { AU.on = false; noteErr(e); }
  }
  /* المؤثرات ×5: كانت 0.16 وبتبان بعيدة تحت الموسيقى في الرندر. */
  var SFX_GAIN = 5, MASTER_GAIN = 0.7;
  function beep2(freq, dur, type, vol) {
    var ctx = AU.ctx, o = ctx.createOscillator(), g2 = ctx.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g2.gain.setValueAtTime(Math.min(1, (vol || 0.18) * SFX_GAIN), ctx.currentTime);
    g2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g2); g2.connect(AU.master); o.start(); o.stop(ctx.currentTime + dur);
  }
  function horn() { beep(420, 0.28, 'square', 0.2); setTimeout(function () { beep(330, 0.3, 'square', 0.18); }, 60); }
  function crash(vol) {
    if (!AU.ready || !AU.on) return;
    duckMusic();
    try { crash2(vol); } catch (e) { AU.on = false; noteErr(e); }
  }
  function crash2(vol) {
    var ctx = AU.ctx, src = ctx.createBufferSource(); src.buffer = AU.noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    var g2 = ctx.createGain(); g2.gain.setValueAtTime(Math.min(1, (vol || 0.3) * SFX_GAIN), ctx.currentTime);
    g2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    src.connect(f); f.connect(g2); g2.connect(AU.master); src.start(); src.stop(ctx.currentTime + 0.4);
  }
  function cash() { try { [880, 1180, 1480].forEach(function (f, i) { setTimeout(function () { beep(f, 0.16, 'triangle', 0.16); }, i * 90); }); } catch (e) { noteErr(e); } }
  function engineUpdate(car) {
    if (!AU.ready || !AU.on) return;
    try { engineUpdate2(car); } catch (e) { AU.on = false; noteErr(e); }
  }
  function engineUpdate2(car) {
    var sp = Math.min(1, (car.speed || 0) / 26);
    var rpm = 60 + sp * 210 + (car.flip > 0 ? 40 : 0);
    AU.o1.frequency.value = rpm; AU.o2.frequency.value = rpm * 0.5;
    AU.filt.frequency.value = 500 + sp * 1600;
    AU.eng.gain.value = 0.035 + sp * 0.075;
    var slip = Math.min(1, Math.abs(car.vLat || 0) / 8 + (car.onWalk ? 0.35 : 0));
    AU.skidG.gain.value = slip * 0.05;
  }

  /* ---------- إدخال ---------- */
  /* تلميحات الميكانيكا (بتتفحص من بره عن طريق HINTS) */
  var HINTS = g.HINTS || { newRun: function () { return {}; }, hand: function () { return false; } };
  var input = { throttle: 0, brake: 0, steer: 0, hand: false };
  var keys = {};
  /* دمج الإدخال: بيبدأ من حالة اللمس (اللي بتتصفّر عند رفع الصباع) وبعدين
     المفاتيح بتحط قيمها. البدء من الصفر كل فريم هو اللي بيمنع أي زرار يلزق.
     دالة نقية عشان تختبر من غير DOM. */
  function mergeInput(t, k, out) {
    out.steer = t.steer; out.throttle = t.throttle; out.brake = t.brake; out.hand = t.hand;
    if (k['arrowleft'] || k['a']) out.steer = 1;
    else if (k['arrowright'] || k['d']) out.steer = -1;
    if (k['arrowup'] || k['w']) out.throttle = 1;
    if (k['arrowdown'] || k['s']) out.brake = 1;
    if (k[' ']) out.hand = true;
    return out;
  }
  g.__mergeInput = mergeInput;
  document.addEventListener('keydown', function (e) {
    keys[e.key.toLowerCase()] = true;
    if (e.key === 'Escape') togglePause();
    if (e.key === ' ') horn();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(e.key.toLowerCase()) >= 0) e.preventDefault();
  });
  document.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  /* إدخال اللمس منفصل عن إدخال المفاتيح. قبل كده كانوا بيكتبوا في نفس الكائن،
     والمفاتيح مابتصفّرش، فكان أي زرار بيلزق: دوسة فرامل واحدة كانت بتخلي
     العربية ترجع لورا مهما دوست بنزين — «كل الزراير بترجعني ورا». */
  var touchIn = { throttle: 0, brake: 0, steer: 0, hand: false };
  /* r95: دوسة سريعة كانت بتفتح وتقفل في نفس الفريم، والفيزيك بيقرا الإدخال مرة
     كل فريم — يعني دوسة = صفر حركة، واللاعب يستنتج إن الزرار ميت. أقل مدة
     تشغيل ٩٠ مللي (٥ فريمات) بتخلي الدوسة تتحس. */
  /* r95: الفيزيك بيقرا الإدخال مرة كل فريم، ودوسة سريعة كانت بتفتح وتقفل قبل ما
     فريم يعدي — يعني صفر فريم بنزين، واللاعب يستنتج إن الزرار ميت. الحل بالفرمات
     مش بالمللي: أي رفعة إيد بتسيب القيمة شغالة فريمين على الأقل. */
  var relFrames = { throttle: 0, brake: 0, steer: 0, hand: 0 };
  var relVal = { throttle: 0, brake: 0, steer: 0, hand: 0 };
  function touchBind(id, prop, val) {
    var n = document.getElementById(id);
    if (!n) return;
    function on(e) { e.preventDefault(); relFrames[prop] = 0; touchIn[prop] = val; n.classList.add('on'); }
    function off(e) {
      if (e) e.preventDefault();
      n.classList.remove('on');
      touchIn[prop] = 0; relVal[prop] = val; relFrames[prop] = 2;
    }
    n.addEventListener('touchstart', on, { passive: false });
    n.addEventListener('touchend', off, { passive: false });
    n.addEventListener('touchcancel', off, { passive: false });
    n.addEventListener('mousedown', on); n.addEventListener('mouseup', off); n.addEventListener('mouseleave', off);
  }
  /* steer موجب = yaw بيزيد = العربية بتروح ناحية +x، و+x هو شمال الشاشة
     (محور اليمين بتاع الكاميرا = (-cos yaw, sin yaw)). فالزر اللي على الشمال
     بيدي steer موجب، واللي على اليمين سالب. الاتنين اتقلبوا في r60. */
  touchBind('k-left', 'steer', 1); touchBind('k-right', 'steer', -1);
  touchBind('k-gas', 'throttle', 1); touchBind('k-brake', 'brake', 1);
  (function () {
    var n = document.getElementById('k-hb');
    function on(e) { e.preventDefault(); touchIn.hand = true; n.classList.add('on'); }
    function off(e) { e.preventDefault(); touchIn.hand = false; n.classList.remove('on'); }
    n.addEventListener('touchstart', on, { passive: false }); n.addEventListener('touchend', off, { passive: false });
    n.addEventListener('mousedown', on); n.addEventListener('mouseup', off);
  })();
  /* قناة إدخال مكتوبة: السكربت بيحط أرقام، واللعبة بتقراها كل فريم زي أي إدخال.
     throttle 0..1، steer -1..1، brake 0..1. مش باب خلفي: مفيش قفز مراحل،
     ولا حاجة بتحصل غير اللي المفتاح بيعملها. active=false معناها المفتاح شغال عادي. */
  var SCRIPT_IN = { active: false, throttle: 0, steer: 0, brake: 0 };
  g.__input = SCRIPT_IN;
  function clamp01(v) { v = +v || 0; return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function readInput() {
    var k = keys;
    /* بنقرا g.__input كل فريم، مش مرجع محفوظ: السكربت ممكن يحط كائن جديد خالص */
    var SI = g.__input || SCRIPT_IN;
    if (SI && SI.active) {
      input.steer = Math.max(-1, Math.min(1, +SI.steer || 0));
      input.throttle = clamp01(SI.throttle);
      input.brake = clamp01(SI.brake);
      input.hand = !!SI.hand;
      return input;
    }
    var out = mergeInput(touchIn, k, input);
    /* الفريمين اللي بيفضلوا بعد رفعة الإيد */
    for (var p2 in relFrames) {
      if (relFrames[p2] > 0) { relFrames[p2]--; if (!out[p2]) out[p2] = relVal[p2]; }
    }
    return out;
  }

  /* ---------- مشاوير ---------- */
  function farStop(from, minLen, maxLen) {
    return ECON.farStop(city, City, from, minLen, maxLen, GR);
  }
  /* اختيار محطة في مدى ضيّق — التنفيذ في econ.js عشان الهارنس يستخدم نفسه */
  function nearStop(from, lo, hi, target) {
    return ECON.nearStop(city, City, from, lo, hi, target, GR);
  }
  /* ---------- الراكب: حد واقف على الرصيف، بيمشي ناحية العربية ويركب ---------- */
  function makePassenger(stop) {
    var kx = stop.x, kz = stop.z;
    if (stop.road === 'h') {
      var zc = stop.street * city.pitch, sd = (stop.z - zc) >= 0 ? 1 : -1;
      kz = zc + sd * (city.roadW / 2 + 1.9);
    } else {
      var xc = stop.street * city.pitch, sd2 = (stop.x - xc) >= 0 ? 1 : -1;
      kx = xc + sd2 * (city.roadW / 2 + 1.9);
    }
    return { hx: kx, hz: kz, x: kx, z: kz, v: Math.floor(GR() * 4),
      ph: GR() * 6.3, st: 'wait', t: 0 };
  }
  function stepPass(dt) {
    var p = S.pass;
    if (!p || !S.car) return;
    var car = S.car;
    var d = Math.hypot(car.x - p.x, car.z - p.z);
    if (p.st === 'wait') {
      p.ph += dt * 2.2;
      if (d < 30) p.st = 'walk';
    } else if (p.st === 'walk') {
      p.ph += dt * 7;
      /* باب العربية على جنب السواق */
      var rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
      var tx = car.x + rx * 2.2, tz = car.z + rz * 2.2;
      var dx = tx - p.x, dz = tz - p.z, dl = Math.hypot(dx, dz);
      if (d > 34) { p.st = 'wait'; p.x = p.hx; p.z = p.hz; }
      else if (dl > 0.4) {
        var mv = Math.min(3.6 * dt, dl);
        p.x += dx / dl * mv; p.z += dz / dl * mv;
      }
    } else if (p.st === 'in') {
      p.t += dt;
      p.x += (car.x - p.x) * Math.min(1, dt * 9);
      p.z += (car.z - p.z) * Math.min(1, dt * 9);
      if (p.t > 0.42) S.pass = null;
    }
  }
  function newTrip(first) {
    var from = { x: S.car.x, z: S.car.z };
    /* أول مشوار في الجلسة قصير مقصود: اللاعب لازم ياخد أول أجرة وهو لسه
       في أول نص دقيقة، مش بعد دقيقة كاملة سواقة من غير أي مكافأة.
       المشاوير اللي بعده زي ما هي. */
    var FP = ECON.FIRST_PICKUP, LP = ECON.LATER_PICKUP;
    var pick = first ? nearStop(from, FP.lo, FP.hi, FP.target) : farStop(from, LP.min, LP.max);
    S.target = { x: pick.stop.x, z: pick.stop.z, kind: 'pickup', len: pick.len };
    /* أقل أجرة مضمونة للمشوار الجاي: ٢٥ + أقصر مسافة ممكنة × ٠٫٣٢ (+ مكافأة أول مشوار).
       الرقم مش تقدير للأجرة الحقيقية — دي أرضية مضمونة، والبونص بيزيد فوقها. */
    S.minPay = ECON.minPayFor(first ? ECON.FIRST_RIDE.lo : ECON.LATER_RIDE.min, first);
    S.phase = 'pickup';
    /* r95: الساعة بتشتغل من لحظة اللمّ كمان — قبل كده كانت مخفية واللاعب مش شايف
       فاضله كام وهو بيدوّر على الراكب. نفس الساعة، نفس العنصر. */
    S.timeLimit = ECON.timeLimitFor(pick.len, S.trips);
    S.timeLeft = S.timeLimit;
    S.pass = makePassenger(pick.stop);
    el.obj.textContent = 'روح للراكب · ' + Math.round(pick.len) + ' م · من ' + num(S.minPay) + ' ج';
  }
  /* ---------- كارت نتيجة الرحلة ---------- */
  var tripT = null;
  function tripCard(big, mid, sub2, bad) {
    var c = document.getElementById('tripcard');
    if (!c) return;
    c.className = bad ? 'bad' : '';
    c.innerHTML = '<div class="big">' + big + '</div><div class="mid">' + mid + '</div>' +
      (sub2 ? '<div class="sub2">' + sub2 + '</div>' : '');
    void c.offsetWidth;
    c.classList.add('show');
    if (Q.has('card')) return;
    if (tripT) clearTimeout(tripT);
    tripT = setTimeout(function () { c.classList.remove('show'); }, 2100);
  }
  function boardPassenger() {
    if (S.pass) S.pass.st = 'in';
    /* نفس الفكرة: أول هدف في الجلسة أقرب، عشان أول رحلة تخلص بسرعة */
    var firstRide = S.trips === 0;
    var FR = ECON.FIRST_RIDE, LR = ECON.LATER_RIDE;
    var pick = firstRide ? nearStop({ x: S.car.x, z: S.car.z }, FR.lo, FR.hi, FR.target)
                         : farStop({ x: S.car.x, z: S.car.z }, LR.min, LR.max);
    S.target = { x: pick.stop.x, z: pick.stop.z, kind: 'dropoff', len: pick.len };
    S.minPay = ECON.minPayFor(pick.len, firstRide);
    S.phase = 'dropoff';
    /* حد الوقت ممنوع يقرا أي حاجة اللاعب بيطوّرها. لو قرا سرعة العربية،
       كل جنيه في الموتور بيقصّر الوقت اللي معاك — الترقية تبقى ضد نفسها.
       المرجع سرعة ثابتة في الكود، والصعوبة بتيجي من عدد المشاوير بس. */
    S.timeLimit = ECON.timeLimitFor(pick.len, S.trips);
    S.timeLeft = S.timeLimit;
    S.hints = HINTS.newRun();
    el.obj.textContent = 'وصّل الراكب · ' + Math.round(pick.len) + ' م · من ' + num(S.minPay) + ' ج';
    toast('الراكب ركب', 'وصّله قبل ما الوقت يخلص', 1500);
    try { beep(660, 0.12, 'sine', 0.18); setTimeout(function () { beep(880, 0.16, 'sine', 0.16); }, 120); } catch (e) { noteErr(e); }
  }
  function completeTrip() {
    S.pass = null;
    var bonus = Math.round(S.timeLeft * 2.2);
    /* أول مشوار في الوردية بيدفع زيادة لمرة واحدة: اللاعب لازم يقدر يشتري
       أول ترقية في أول نص دقيقة، وإلا أول دقيقة كلها مفيش فيها سبب يكمل.
       الزيادة على الأجرة نفسها، مش على الصافي — عشان التصليح يفضل ظاهر. */
    var firstBonus = S.trips === 0 ? ECON.FIRST_BONUS : 0;
    var pay = ECON.fareFor(S.target.len, bonus, S.trips === 0);
    /* التصليح: الخبطة بتاكل من الأجرة بالرقم مش بالحياة.
       الضرر اللي في المشوار بيتصلّح وبيتخصم من الفلوس، والعربية بترجع كاملة. */
    var dmgTaken = Math.max(0, MAXHP - (S.car ? S.car.hp : MAXHP));
    /* أول مشوار في الوردية: الورشة بتصلّحه ببلاش. الضرر في المشوار التعليمي
       مينفعش يمنع أول ترقية — الأجرة وحدها لازم تكفي ١٢٠ من غير ما تلمس
       السعر ولا التصليح في أي مشوار بعده. */
    var repair = ECON.repairFor(dmgTaken, S.trips);
    var net = Math.max(0, pay - repair);
    S.money += net; S.trips++; S.runTrips++;
    if (S.car) S.car.hp = MAXHP;
    if (S.money > S.best) { S.best = S.money; try { localStorage.setItem('cc_best', String(S.best)); } catch (e) { } }
    var took = Math.round(S.timeLimit - S.timeLeft);
    /* الأجرة بتظهر كاملة، والتصليح سطر لوحده. «صافي ٠» بيمسح الاتنين،
       فاللاعب بيسوق مشوار كامل ويشوف صفر من غير ما يعرف إنه كسب وخسر. */
    tripCard(num('+' + pay) + ' ج', 'مشوار ناجح · ' + num(took) + ' ثانية',
      'مكافأة وقت ' + num('+' + bonus) + ' · ' + num(Math.round(S.target.len)) + ' متر' +
      (firstBonus ? ' · أول مشوار ' + num('+' + firstBonus) : '') +
      (repair > 0 ? '<div class="sub3">−' + num(repair) + ' ج تصليح</div>' : ''), false);
    trafficActive(60 + S.trips * 2);
    newTrip();
    cash();
  }
  /* الراكب زهق ومشي — مفيش فلوس بتضيع، بس الوقت راح */
  function passengerGaveUp() {
    S.pass = null;
    toast('الراكب زهق', 'مشي — فيه واحد تاني مستنيك', 1400);
    newTrip(false);
  }
  function failTrip() {
    S.pass = null;
    /* r95: العالم بيتجمّد. قبل كده المشوار اللي بعده كان بيبدأ فورًا وساعته
       بتنزل واللاعب لسه بيقرا «الوقت خلص» — بيخسر مشوارين على غلطة واحدة. */
    S.mode = 'stuck';
    if (S.car) { S.car.vx = 0; S.car.vz = 0; S.car.speed = 0; S.car.yawRate = 0; }
    S.stuckT = 0;
    tripCard('الوقت خلص', 'الراكب نزل زعلان',
      'فاضل ' + Math.max(0, Math.round(Math.hypot(S.target.x - S.car.x, S.target.z - S.car.z))) + ' متر · دوس في أي حتة تكمّل', true);
    S.timeLeft = 0;
    beep(220, 0.3, 'sawtooth', 0.16);
  }
  /* دوسة واحدة بترجّع اللعب، والمشوار الجديد ما يبدأش غير عليها */
  function resumeFromStuck() {
    if (S.mode !== 'stuck') return;
    S.mode = 'play';
    S.stuckT = 0;
    newTrip(false);
  }
  window.addEventListener('pointerdown', function () { resumeFromStuck(); }, true);
  window.addEventListener('keydown', function (e) {
    if (S.mode === 'stuck' && (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowUp')) resumeFromStuck();
  }, true);

  /* ---------- رسم ---------- */
  var cam = { x: 0, y: 8, z: -10, lx: 0, ly: 1, lz: 0, fov: 62, shakeX: 0, shakeY: 0 };
  /* سقف دقة الرسم: تليفون 360x800 بـDPR=2 كان بيرسم 720x1600 بكسل لكل إطار.
     1.35 بيدّي نفس الشكل تقريبًا بنص كلفة البكسلات. ?dpr= بيتخطى السقف للاختبار */
  /* r95: السقف بقى دقة الشاشة الحقيقية (بحد أقصى ٢)، والأرضية ١ — قبل كده
     الأرضية كانت ٠٫٧٥، فالكانفس على تليفون ٣٦٠×٨٠٠ كان ٢٧٠×٦٠٠ بيتشد لـ٣٦٠×٨٠٠. */
  var dprCap = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  var dpr = Q.has('dpr') ? Math.max(1, Math.min(2, parseFloat(Q.get('dpr')) || dprCap))
                         : dprCap;
  /* dpr متكيّف: الإطار محدود بالـfill (٥١ms ثابت + ٠٫١٦٨ms لكل ١٠٠٠ بكسل في القياس)،
     فأول حاجة تتظبط لو الإطار بطيء هي الدقة — قبل أي تأثير يتشال.
     نزول درجة لما الإطار يعدّي ٢٢ms، وطلوع لما ينزل تحت ١٣ms، وقرار كل ٢٫٥ ثانية. */
  var DPR_STEPS = [1.0, 1.25, 1.5, 2.0].filter(function (v) { return v <= dprCap + 0.001; });
  if (DPR_STEPS.length < 1) DPR_STEPS = [1.0];
  var dprIdx = DPR_STEPS.length - 1;
  (function () { for (var i = 0; i < DPR_STEPS.length; i++) if (dpr <= DPR_STEPS[i] + 0.001) { dprIdx = i; break; } })();
  var ftEMA = 16.7, adaptT = 0;
  function applyDpr() { dpr = DPR_STEPS[dprIdx]; resize(); }
  function adaptFrame(raw) {
    if (Q.has('dpr')) return;                 /* ?dpr= معناه قياس ثابت: متلمسش */
    if (document.hidden || S.mode !== 'play') { adaptT = 0; return; }
    ftEMA = ftEMA * 0.88 + Math.min(250, raw * 1000) * 0.12;
    adaptT += raw;
    if (adaptT < 2.5) return;
    adaptT = 0;
    if (ftEMA > 22 && dprIdx > 0) { dprIdx--; applyDpr(); }
    else if (ftEMA < 13 && dprIdx < DPR_STEPS.length - 1) { dprIdx++; applyDpr(); }
  }
  function resize() {
    var w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
    canvas.width = w; canvas.height = h;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    R.gl.viewport(0, 0, w, h);
  }
  window.addEventListener('resize', resize);
  resize();

  function drawQuadWorld(mesh, x, y, z, size, uvCell, blend) { }

  var beaconMB = (function () {
    var mb = new MB();
    mb.quad([-1, 0, 0], [1, 0, 0], [1, 1, 0], [-1, 1, 0], 0, 0, 1, [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
    return CE.meshOf(R.gl, mb);
  })();
  var shadowMB = (function () {
    var mb = new MB();
    mb.quad([-1.1, 0, -2.3], [1.1, 0, -2.3], [1.1, 0, 2.3], [-1.1, 0, 2.3], 0, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], [0, 0, 0]);
    return CE.meshOf(R.gl, mb);
  })();

  /* يافطات نيون مضيئة على واجهات وسط البلد */
  var neonSigns = (function () {
    var out = [], cols = [[1.0, 0.24, 0.65], [0.16, 0.83, 1.0], [1.0, 0.82, 0.25], [0.55, 1.0, 0.45]];
    var cx0 = city.size / 2, cz0 = city.size / 2;
    var bs = city.buildings.slice(0).sort(function (p1, p2) {
      return Math.hypot(p1.x0 - cx0, p1.z0 - cz0) - Math.hypot(p2.x0 - cx0, p2.z0 - cz0);
    });
    for (var i = 0; i < bs.length && out.length < 20; i++) {
      var b = bs[i];
      var w = Math.min(12, (b.x1 - b.x0) * 0.72), h = 2.6 + GR() * 1.6;
      var y = 5.5 + GR() * 4.0;
      var face = Math.floor(GR() * 4);
      var mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2;
      if (face === 0) out.push({ x: mx, y: y, z: b.z0 - 0.12, yaw: Math.PI, w: w, h: h, c: cols[out.length % 4] });
      else if (face === 1) out.push({ x: mx, y: y, z: b.z1 + 0.12, yaw: 0, w: w, h: h, c: cols[out.length % 4] });
      else if (face === 2) out.push({ x: b.x0 - 0.12, y: y, z: mz, yaw: -Math.PI / 2, w: w, h: h, c: cols[out.length % 4] });
      else out.push({ x: b.x1 + 0.12, y: y, z: mz, yaw: Math.PI / 2, w: w, h: h, c: cols[out.length % 4] });
    }
    return out;
  })();
  /* يافطات النيون: ٢٠ كواد بلون مختلف = ٢٠ نداء رسم. دمجناهم في ميش واحد
     بألوان على الرؤوس — نفس البكسلات بالظبط، نداء واحد. */
  var neonMB = (function () {
    var mb = new MB();
    function px(m, x, y) { return [m[0] * x + m[4] * y + m[12], m[1] * x + m[5] * y + m[13], m[2] * x + m[6] * y + m[14]]; }
    for (var i = 0; i < neonSigns.length; i++) {
      var ng = neonSigns[i];
      var m = M.model(ng.x, ng.y, ng.z, ng.yaw, 0, 0, ng.w * 0.5, ng.h * 0.5, 1);
      var col = [ng.c[0] * 1.9, ng.c[1] * 1.9, ng.c[2] * 1.9];
      mb.quad(px(m, -1, -1), px(m, 1, -1), px(m, 1, 1), px(m, -1, 1), 0, 0, 1,
        [0, 0, 1, 0, 1, 1, 0, 1], col);
    }
    return CE.meshOf(R.gl, mb);
  })();
  /* ---------- عربيات واقفة على الكرب ----------
     الكاميرا واطية، فده اللي بيشوفه اللاعب فعلًا: صف عربيات على جنب الشارع.
     ميش بسيط (٥ علب) وبيترسم instanced: نداء لكل لون. */
  function parkedCarMB() {
    var mb = new MB();
    var body = [1, 1, 1], dark = [0.13, 0.13, 0.15], glass = [0.22, 0.26, 0.32], tyre = [0.06, 0.06, 0.07];
    addPrism(mb, 0.30, 0.98, 0.88, 2.04, 0.90, 2.06, 0, body, { top: [1, 1, 1] });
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
      addWheel(mb, sx * 0.86, sz * 1.40, 0.33, sx);
    return CE.meshOf(R.gl, mb);
  }
  var parkedMB = null;
  var PARKED = (function () {
    var out = [], r = 99991;
    function rr() { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; }
    var P = city.pitch, RW = city.roadW;
    /* العربية بتقف على الحرف نفسه (على الرصيف شوية) مش في حارة السير،
       ومفيش حاجة بتقف على تقاطع أو معبر. */
    var OFF = RW / 2 + 1.25, CLEAR = 13;
    function nearJunction(t) { var k = Math.round(t / P); return Math.abs(t - k * P) < CLEAR; }
    for (var k = 0; k <= city.nb; k++) {
      var rc = k * P;
      if (rc < 8 || rc > city.size - 8) continue;
      for (var t = 16; t < city.size - 16; t += 7.5 + rr() * 5) {
        if (rr() < 0.22 || nearJunction(t)) continue;
        var side = rr() < 0.5 ? 1 : -1;
        out.push({ x: rc + side * OFF, z: t, yaw: side > 0 ? 0 : Math.PI, c: Math.floor(rr() * 4) });
      }
    }
    for (var k2 = 0; k2 <= city.nb; k2++) {
      var rc2 = k2 * P;
      if (rc2 < 8 || rc2 > city.size - 8) continue;
      for (var t2 = 16; t2 < city.size - 16; t2 += 7.5 + rr() * 5) {
        if (rr() < 0.22 || nearJunction(t2)) continue;
        var side2 = rr() < 0.5 ? 1 : -1;
        out.push({ x: t2, z: rc2 + side2 * OFF, yaw: Math.PI / 2 * (side2 > 0 ? 1 : -1), c: Math.floor(rr() * 4) });
      }
    }
    return out;
  })();
  /* ألوان كريمي/أبيض/أحمر/أزرق — أي حاجة أغمق من كده في ضوء المغرب بتقرا
     خردة مش عربية. */
  var PARKED_TINTS = [[1.10, 1.02, 0.86], [0.98, 0.98, 0.96], [0.92, 0.34, 0.28], [0.58, 0.68, 0.86]];
  function drawParked() {
    if (!parkedMB) parkedMB = parkedCarMB();
    var arr = [[], [], [], []];
    for (var i = 0; i < PARKED.length; i++) {
      var p = PARKED[i];
      var dx = p.x - cam.x, dz = p.z - cam.z;
      if (dx * dx + dz * dz > 78 * 78) continue;
      var m = M.modelIn(M.tmp(), p.x, 0, p.z, p.yaw, 0, 0, 1, 1, 1);
      var a = arr[p.c];
      for (var q = 0; q < 16; q++) a.push(m[q]);
    }
    for (var c2 = 0; c2 < 4; c2++) {
      if (!arr[c2].length) continue;
      R.drawInstanced(parkedMB, instMats(arr[c2], arr[c2].length / 16), arr[c2].length / 16, { tint: PARKED_TINTS[c2] });
    }
  }
  var groundMB = (function () {
    var mb = new MB();
    mb.quad([-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1], 0, 1, 0,
      [0, 0, 110, 0, 110, 110, 0, 110], [0.72, 0.68, 0.60]);
    return CE.meshOf(R.gl, mb);
  })();
  var roadMB = (function () {
    var mb = new MB();
    mb.quad([-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1], 0, 1, 0,
      [0, 0, 48, 0, 48, 48, 0, 48], [0.62, 0.60, 0.54]);
    return CE.meshOf(R.gl, mb);
  })();
  var grimeMB = (function () {
    var mb = new MB();
    mb.quad([-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1], 0, 1, 0,
      [0, 0, 12, 0, 12, 12, 0, 12], [1, 1, 1]);
    return CE.meshOf(R.gl, mb);
  })();
  var skyMB = (function () {
    var mb = new MB();
    mb.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], 0, 0, 1, [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
    return CE.meshOf(R.gl, mb);
  })();
  /* ---------- ناس ماشية على الرصيف ---------- */
  var personMB = (function () {
    var out = [];
    for (var v = 0; v < 4; v++) {
      var mb = new MB();
      var x0 = ((4 + v) % 4) * 128, y0 = 128;
      var u0 = x0 / 512, u1 = (x0 + 128) / 512, v1 = 1 - y0 / 512, v0 = 1 - (y0 + 128) / 512;
      mb.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], 0, 0, 1, [u0, v0, u1, v0, u1, v1, u0, v1], [1, 1, 1]);
      out.push(CE.meshOf(R.gl, mb));
    }
    return out;
  })();
  /* ---------- الناس كمجاميع 3D مش لوحات ورق ---------- */
  /* ---------- الناس: شخصيات مفصلية بإهليلجيات وأطلس ألوان مرسوم ---------- */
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
      addPrism(mb, 0.24, 0.98, 0.245, 0.175, 0.185, 0.135, 0, dress ? bot : top, {});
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
    addEll(mb, 0, 1.60, 0.01, 0.125, 0.15, 0.13, skin, 8, 5);
    addEll(mb, 0, 1.575, 0.135, 0.032, 0.05, 0.035, skin, 6, 4);
    addBoxRot(mb, -0.048, 1.625, 0.125, 0.028, 0.02, 0.02, 0, [0.08,0.07,0.07]);
    addBoxRot(mb, 0.048, 1.625, 0.125, 0.028, 0.02, 0.02, 0, [0.08,0.07,0.07]);
    if (v === 1) { /* حجاب */
      addEll(mb, 0, 1.65, -0.04, 0.14, 0.145, 0.145, [0.92,0.88,0.80], 8, 5);
      addPrism(mb, 1.30, 1.56, 0.20, 0.16, 0.145, 0.13, -0.02, [0.92,0.88,0.80], {});
      addEll(mb, 0, 1.595, 0.06, 0.11, 0.135, 0.11, skin, 8, 5);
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
  }
  var people = (function () {
    var arr = [], rw = city.roadW, P2 = city.pitch;
    for (var i = 0; i < 420; i++) {
      var horiz = GR() < 0.5;
      var k = Math.floor(GR() * (city.nb + 1));
      var side = GR() < 0.5 ? 1 : -1;
      arr.push({
        h: horiz, k: k, off: side * (rw / 2 + 1.7 + GR() * 1.3),
        t: GR() * city.size, sp: 1.0 + GR() * 1.0,
        dir: GR() < 0.5 ? 1 : -1, v: Math.floor(GR() * 4), ph: GR() * 6.3
      });
    }
    return arr;
  })();
  function stepPeople(dt) {
    /* ممنوع أي حد يدخل التقاطع: أول ما يوصل حد التقاطع يلف ويرجع على الرصيف */
    var stop = city.roadW * 0.5 + 1.6;
    for (var i = 0; i < people.length; i++) {
      var p = people[i];
      p.t += p.sp * p.dir * dt;
      var k = Math.round(p.t / city.pitch), nt = k * city.pitch;
      if (k >= 0 && k <= city.nb && Math.abs(p.t - nt) < stop) {
        p.t = nt + (p.t < nt ? -stop : stop);
        p.dir = (p.t < nt ? -1 : 1);
      }
      if (p.t > city.size) { p.t = city.size; p.dir = -1; }
      if (p.t < 0) { p.t = 0; p.dir = 1; }
      p.ph += dt * 7;
    }
  }
  function drawPeople() {
    var mats = [[], [], [], [], [], [], [], []], shadowMats = [], sn = 0;
    var bufS = shadowBuf();
    for (var i = 0; i < people.length; i++) {
      var p = people[i];
      var x = p.h ? p.t : p.k * city.pitch + p.off;
      var z = p.h ? p.k * city.pitch + p.off : p.t;
      var dx = x - cam.x, dz = z - cam.z;
      if (dx * dx + dz * dz > 98 * 98) continue;
      if (dx * dx + dz * dz < 13 * 13) continue;
      var cdx = x - S.car.x, cdz = z - S.car.z;
      if (cdx * cdx + cdz * cdz < 7 * 7) continue;
      var bob = Math.abs(Math.sin(p.ph)) * 0.05;
      var yaw = p.h ? (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (p.dir > 0 ? 0 : Math.PI);
      var mm = M.modelIn(tmpM(), x, bob, z, yaw, 0, 0, 1, 1, 1);
      var bk9 = p.v * 2 + (Math.sin(p.ph) > 0 ? 1 : 0);
      for (var k = 0; k < 16; k++) mats[bk9].push(mm[k]);
      if (dx * dx + dz * dz < 45 * 45 && (sn + 1) * 16 <= bufS.length) {
        var sm = M.modelIn(tmpM(), x, 0.045, z, 0, 0, 0, 1.15, 1, 1.15);
        for (var s2 = 0; s2 < 16; s2++) bufS[sn * 16 + s2] = sm[s2];
        sn++;
      }
    }
    for (var v = 0; v < 8; v++) {
      if (mats[v].length) R.drawInstanced(person3D[v], instMats(mats[v], mats[v].length / 16), mats[v].length / 16, {});
    }
    if (sn) R.drawInstanced(shadowMB, bufS.subarray(0, sn * 16), sn, { tex: tex.shadow, blend: true, alpha: 0.55 });
  }
  /* دايرة على الأرض تحت الراكب — مش مربع، عشان تقرا كعلامة مش كبقعة */
  var passPadMB = (function () {
    var mb = new MB(), N = 18;
    for (var i = 0; i < N; i++) {
      var a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
      var x0 = Math.cos(a0), z0 = Math.sin(a0), x1 = Math.cos(a1), z1 = Math.sin(a1);
      var base = mb.v;
      mb.vtx(0, 0, 0, 0, 1, 0, .5, .5, [1, 1, 1]);
      mb.vtx(x0, 0, z0, 0, 1, 0, .5, .5, [1, 1, 1]);
      mb.vtx(x1, 0, z1, 0, 1, 0, .5, .5, [1, 1, 1]);
      mb.i.push(base, base + 1, base + 2, base, base + 2, base + 1);
    }
    return CE.meshOf(R.gl, mb);
  })();
  function drawPass() {
    var p = S.pass;
    if (!p) return;
    var dx = p.x - cam.x, dz = p.z - cam.z;
    if (dx * dx + dz * dz > 150 * 150) return;
    /* لوحة ذهبية على الأرض تحت الراكب: تعرف من بعيد مين راكبك */
    var pulse = 1 + Math.sin(p.ph * 1.1) * 0.1;
    var rr = 0.82 * pulse;
    R.draw(passPadMB, M.modelIn(M.tmp(), p.x, 0.26, p.z, 0, 0, 0, rr, 1, rr),
      { tint: [1.0, 0.80, 0.24], emissive: 0.05, alpha: 0.62 });
    var pYaw = S.car ? Math.atan2(S.car.x - p.x, S.car.z - p.z)
                     : Math.atan2(cam.x - p.x, cam.z - p.z);
    var bob2 = Math.abs(Math.sin(p.ph)) * 0.05;
    var pMesh = (p.st === 'walk') ? person3D[(p.v % 4) * 2 + (Math.sin(p.ph) > 0 ? 1 : 0)]
                                  : pass3D[p.v % 4];
    R.draw(pMesh, M.model(p.x, bob2, p.z, pYaw, 0, 0, 1.05, 1.05, 1.05), {});
    R.draw(shadowMB, M.model(p.x, 0.045, p.z, 0, 0, 0, 1.2, 1, 1.2), { tex: tex.shadow, blend: true, alpha: 0.6 });
  }
  /* ميش أبيض على شكل عربية للظل. لو استخدمنا ميش العربية نفسه، ألوانه
     (أصفر/أسود) بتتضرب في التنت وتطلع ظل أصفر على الأسفلت. */
  var shadowCarMB = (function () {
    var mb = new MB();
    mb.box(0, 0.06, 0, 1.94, 0.78, 4.5, [1, 1, 1]);
    mb.box(0, 0.84, -0.15, 1.62, 0.52, 2.25, [1, 1, 1]);
    return CE.meshOf(R.gl, mb);
  })();
  var sunMB = (function () {
    var mb = new MB();
    mb.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], 0, 0, 1, [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
    return CE.meshOf(R.gl, mb);
  })();
  /* ظل حقيقي بالهندسة: نفس الميش بيتسحب تاني بمصفوفة بتفرده على الأرض في
     اتجاه الشمس (p' = p − L·(p.y/L.y)). تكلفته سحب زيادة للميش الموجود،
     من غير FBO ومن غير shadow map — وبيتحرك مع الشمس صح. */
  var FLAT = (function () {
    var L = [0.42, 0.86, 0.29], k = 1 / L[1];
    return new Float32Array([
      1, 0, 0, 0,
      -L[0] * k, 0, -L[2] * k, 0,
      0, 0, 1, 0,
      0, 0.02, 0, 1
    ]);
  })();
  /* الأرضية بالخلايا: بنرسم اللي جوه ١٥٠ متر من الكاميرا بس.
     قبل كده كان ميش واحد فيه ١٣١ ألف مثلث بيتقدم كله كل فريم. */
  var FLAT_CULL = 150;
  /* قرار الرسم دالة نقية عشان يتختبر: بترجع فهارس الخلايا اللي هتترسم */
  function cullChunks(ch, cx, cz, radius) {
    var keep = [];
    if (!ch) return keep;
    for (var i = 0; i < ch.length; i++) {
      var c = ch[i];
      var dx = Math.max(c.x0 - cx, 0, cx - c.x1);
      var dz = Math.max(c.z0 - cz, 0, cz - c.z1);
      if (dx * dx + dz * dz <= radius * radius) keep.push(i);
    }
    return keep;
  }
  g.__cullChunks = cullChunks;
  /* تفاصيل الواجهات بترسم على ٥٥ متر — نفس مسافة تفاصيل وضع الكيت (52م).
     الرصف والعلامات فضلوا على ١٥٠ متر زي ما هما. */
  var DETAIL_CULL = 55;
  function drawFlat() {
    var ch = cityMesh.flatChunks;
    if (!ch) { if (cityMesh.flat) R.draw(cityMesh.flat, I, {}); return; }
    var far = cullChunks(ch, cam.x, cam.z, FLAT_CULL);
    var near = cullChunks(ch, cam.x, cam.z, DETAIL_CULL);
    var isNear = {};
    for (var n = 0; n < near.length; n++) isNear[near[n]] = 1;
    for (var i = 0; i < far.length; i++) {
      var c = ch[far[i]];
      if (c.mesh) R.draw(c.mesh, I, {});
    }
    for (var d = 0; d < near.length; d++) {
      var cd = ch[near[d]];
      if (cd.detail && cd.mesh === null) R.draw(cd.detail, I, {});
    }
  }
  /* ظل المباني: سيلويت مطبوك مرة واحدة عند التحميل.
     الشمس ثابتة والمدينة ثابتة، فظل كل مبنى هو مضلّع على الأرض: قاعدة المبنى
     متحدة مع قاعدته المزاحة بطول الظل. المضلّع المحدّب (hull) بيتحسب مرة،
     والدنيا كلها بتترسم في نداء واحد ببدائل مثلثات بدل ما نعيد رسم كل مبانٍ
     المدينة كل فريم (كان ٧٤ إلى ٩٧ نداء في الفريم). */
  var shadowStaticMesh = null, _shId = null;
  function buildShadowSilhouette() {
    /* نفس اتجاه الشمس الجديد (0.79,0.48,0.37): طول الظل = x/y و z/y */
    var ax = 0.79 / 0.48, az = 0.37 / 0.48;
    var mb = new MB();
    var blds = city.buildings || [];
    for (var i = 0; i < blds.length; i++) {
      var b = blds[i];
      if (!b || b.h < 2) continue;
      var ox = b.h * ax, oz = b.h * az;
      /* ٨ نقاط: قاعدة + قاعدة مزاحة */
      var pts = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1],
                 [b.x0 + ox, b.z0 + oz], [b.x1 + ox, b.z0 + oz], [b.x1 + ox, b.z1 + oz], [b.x0 + ox, b.z1 + oz]];
      /* هال محدّب (Andrew monotone chain) */
      pts.sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; });
      function cross(o2, a2, b2) { return (a2[0] - o2[0]) * (b2[1] - o2[1]) - (a2[1] - o2[1]) * (b2[0] - o2[0]); }
      var lower = [], upper = [], k;
      for (k = 0; k < pts.length; k++) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[k]) <= 0) lower.pop();
        lower.push(pts[k]);
      }
      for (k = pts.length - 1; k >= 0; k--) {
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[k]) <= 0) upper.pop();
        upper.push(pts[k]);
      }
      var hull = lower.slice(0, -1).concat(upper.slice(0, -1));
      if (hull.length < 3) continue;
      /* مثلثات على الأرض (y = 0.03) */
      for (k = 1; k < hull.length - 1; k++) {
        var base = mb.v;
        mb.vtx(hull[0][0], 0.03, hull[0][1], 0, 1, 0, 0, 0, [1, 1, 1]);
        mb.vtx(hull[k][0], 0.03, hull[k][1], 0, 1, 0, 0, 0, [1, 1, 1]);
        mb.vtx(hull[k + 1][0], 0.03, hull[k + 1][1], 0, 1, 0, 0, 0, [1, 1, 1]);
        mb.i.push(base, base + 1, base + 2);
      }
    }
    if (!mb.v) return null;
    return CE.meshOf(R.gl, mb);
  }
  function drawSunShadows() {
    /* ظل المغرب: أغمق وأبرد من الأسفلت — الظل في الشمس الواطية هو اللي
       بيقول إن فيه شمس أصلًا. */
    var sh = { unlit: true, tint: [0.30, 0.32, 0.52], blend: true, alpha: 0.46, nofog: false };
    function sd(mesh, model) { R.draw(mesh, M.mulIn(tmpM(), FLAT, model), sh); }
    var I = _shId || (_shId = M.model(0, 0, 0, 0, 0, 0, 1, 1, 1));
    /* ظل المباني: ميش واحد مطبوك. لو فشل البناء، بنرجع للطريقة القديمة. */
    if (!Q.has('nobshadow')) {
      if (!shadowStaticMesh) { try { shadowStaticMesh = buildShadowSilhouette(); } catch (e) { noteErr(e); shadowStaticMesh = null; } }
      if (shadowStaticMesh) {
        R.draw(shadowStaticMesh, I, sh);
        /* ظل التاكسي بنفس مصفوفة الشمس بتاعة المباني والعربيات. كان بيترسم
           في الوضع القديم بس، وفي وضع الكيت كان عندنا بقعة مستديرة لوحدها —
           فالتاكسي كان شكله ملزوق على الشارع مش واقف فيه. */
        if (S.car) sd(shadowCarMB, M.modelIn(tmpM(), S.car.x, 0, S.car.z, S.car.yaw, 0, 0, 1, 1, 1));
        return drawTrafficShadows(sh);
      }
    }
    if (!kitCity) {
      for (var f = 0; f < cityMesh.fac.length; f++) sd(cityMesh.fac[f], I);
      sd(cityMesh.shop, I); sd(cityMesh.sign, I); sd(cityMesh.big, I);
      sd(staticMesh, I);
    }
    drawTrafficShadows(sh);
  }
  /* مخزن مصفوفات ثابت للظلال — الفريم مابيعملش مصفوفة جديدة */
  var _shBuf = null;
  function shadowBuf() {
    if (!_shBuf) _shBuf = new Float32Array(16 * 96);
    return _shBuf;
  }
  function drawTrafficShadows(sh) {
    /* ظل عربيات المرور: ميش أبيض واحد لكل العربيات القريبة، نداء واحد. */
    var buf = shadowBuf(), n = 0;
    var mA = tmpM(), mB = tmpM();
    for (var i = 0; i < traffic.cars.length; i++) {
      var t = traffic.cars[i];
      if (Math.hypot(t.x - cam.x, t.z - cam.z) > 55) continue;
      if ((n + 1) * 16 > buf.length) break;
      var m0 = M.mulIn(mA, FLAT, M.modelIn(mB, t.x, 0, t.z, t.yaw, 0, 0, 1, 1, 1));
      for (var q0 = 0; q0 < 16; q0++) buf[n * 16 + q0] = m0[q0];
      n++;
    }
    if (!n) return;
    if (R.drawInstanced && !Q.has('noinst')) R.drawInstanced(shadowCarMB, buf.subarray(0, n * 16), n, sh);
    else for (var k = 0; k < n; k++) R.draw(shadowCarMB, buf.subarray(k * 16, k * 16 + 16), sh);
  }
  var _sunM = null, _skyM = null;
  function drawSun() {
    var fw = [cam.lx - cam.x, cam.ly - cam.y, cam.lz - cam.z];
    var fl = Math.hypot(fw[0], fw[1], fw[2]) || 1;
    fw = [fw[0] / fl, fw[1] / fl, fw[2] / fl];
    var rxx = -fw[2], rzz = fw[0], rl = Math.hypot(rxx, rzz) || 1;
    rxx /= rl; rzz /= rl;
    var d = 300, h = 46, s = 46;
    var m = _sunM || (_sunM = new Float32Array(16));
    m[0] = rxx * s; m[1] = 0; m[2] = rzz * s; m[3] = 0;
    m.set([
      rxx * s, 0, rzz * s, 0,
      0, s, 0, 0,
      fw[0], fw[1], fw[2], 0,
      cam.x + fw[0] * d + rxx * 96, cam.y + h, cam.z + fw[2] * d + rzz * 96, 1]);
    R.draw(sunMB, m, { tex: tex.sun, nofog: true, depthOff: true, blend: true, cut: 0.01, unlit: true, tint: [1.05, 0.72, 0.40] });
  }
  function drawSky() {
    var fwd = [cam.lx - cam.x, cam.ly - cam.y, cam.lz - cam.z];
    var fl = Math.hypot(fwd[0], fwd[1], fwd[2]) || 1;
    fwd = [fwd[0] / fl, fwd[1] / fl, fwd[2] / fl];
    var rx = -fwd[2], rz = fwd[0], rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    var ux = -rz * fwd[1], uy = rz * fwd[0] * 0 + (rx * fwd[2] - rz * fwd[0]) * 0, uz = rx * fwd[1];
    /* up = right × fwd */
    var upx = 0 * fwd[2] - rz * fwd[1], upy = rz * fwd[0] - rx * fwd[2], upz = rx * fwd[1] - 0 * fwd[0];
    var m = _skyM || (_skyM = new Float32Array(16));
    m.set([
      rx * 520, 0, rz * 520, 0,
      upx * 320, upy * 320, upz * 320, 0,
      fwd[0], fwd[1], fwd[2], 0,
      cam.x + fwd[0] * 320, cam.y + fwd[1] * 320, cam.z + fwd[2] * 320, 1]);
    R.draw(skyMB, m, { tex: tex.sky, nofog: true, depthOff: true, unlit: true, tint: [1, 1, 1] });
  }
  var _bmM = null, _bm2M = null;
  function render(dt) {
    stepPeople(dt);
    stepPass(dt);
    var car = S.car || { x: 0, z: 0, yaw: 0, speed: 0, flip: 0, shake: 0, vLat: 0, roll: 0, pitch: 0 };
    var sp = car.speed || 0;
    var back = 12.4 + sp * 0.12, high = 6.3 + sp * 0.06;
    /* لو الكاميرا جوّه عمارة: قرّبها من العربية */
    var nb = [];
    for (var bt = back; bt > 5.4; bt -= 0.8) {
      var px2 = car.x - Math.sin(car.yaw) * bt, pz2 = car.z - Math.cos(car.yaw) * bt;
      var hit = false, nearC = world.near(px2, pz2, 2.4, nb);
      for (var q2 = 0; q2 < nearC.length; q2++) {
        var cc2 = city.colliders[nearC[q2]];
        if (px2 > cc2.x0 - 1.2 && px2 < cc2.x1 + 1.2 && pz2 > cc2.z0 - 1.2 && pz2 < cc2.z1 + 1.2) { hit = true; break; }
      }
      if (!hit) { back = bt; break; }
      back = bt;
    }
    var tx = car.x - Math.sin(car.yaw) * back, tz = car.z - Math.cos(car.yaw) * back;
    if (Q.has('cockpit')) {
      tx = car.x + Math.sin(car.yaw) * 0.35; tz = car.z + Math.cos(car.yaw) * 0.35; high = 1.42; cam.fov = 78;
      cam.x = tx; cam.z = tz; cam.y = high; cam.lx = car.x + Math.sin(car.yaw) * 40; cam.lz = car.z + Math.cos(car.yaw) * 40; cam.ly = 1.25;
    } else if (Q.has('side')) {
      tx = car.x + Math.cos(car.yaw) * 9.0; tz = car.z - Math.sin(car.yaw) * 9.0; high = 3.1; cam.fov = 92;
      cam.x = tx; cam.z = tz; cam.y = high; cam.lx = car.x; cam.lz = car.z; cam.ly = 0.9;
    }
    var k = Math.min(1, dt * 6.5);
    cam.x += (tx - cam.x) * k; cam.z += (tz - cam.z) * k;
    /* الكاميرا بتتقرّب بسلاسة، فوسط اللفة بتعدّي جوه العمارة لحظة وتشوف
       الحيطة من جوه. بعد التقرّب بنسحبها على الخط بينها وبين العربية لحد
       أول نقطة برّه أي مبنى. */
    (function () {
      var step = 1.0;
      for (var g2 = 0; g2 < 14; g2++) {
        var cxs = cam.x, czs = cam.z, inside = false;
        var nc2 = world.near(cxs, czs, 3, []);
        for (var i2 = 0; i2 < nc2.length; i2++) {
          var b2 = city.colliders[nc2[i2]];
          if (cxs > b2.x0 - 0.9 && cxs < b2.x1 + 0.9 && czs > b2.z0 - 0.9 && czs < b2.z1 + 0.9) { inside = true; break; }
        }
        if (!inside) break;
        var vx2 = car.x - cam.x, vz2 = car.z - cam.z, vl2 = Math.hypot(vx2, vz2) || 1;
        cam.x += vx2 / vl2 * step; cam.z += vz2 / vl2 * step;
      }
    })();
    cam.y += ((high + (car.flip > 0 ? 1.6 : 0)) - cam.y) * k;
    var sh = car.shake || 0;
    cam.shakeX = (vrnd() - 0.5) * sh * 1.5; cam.shakeY = (vrnd() - 0.5) * sh * 1.2;
    var lx = car.x + Math.sin(car.yaw) * 12, lz = car.z + Math.cos(car.yaw) * 12;

    cam.lx += (lx - cam.lx) * Math.min(1, dt * 8); cam.lz += (lz - cam.lz) * Math.min(1, dt * 8);
    if (Q.has('side')) { cam.lx = car.x; cam.lz = car.z; cam.ly = 0.85; }
    cam.ly = 0.95;
    var proj = M.persp(cam.fov * Math.PI / 180, canvas.width / canvas.height, 0.5, 460);
    var view = M.lookAt(cam.x + cam.shakeX, cam.y + cam.shakeY, cam.z, cam.lx, cam.ly, cam.lz, 0, 1, 0);
    /* ضباب المغرب: دافي ومغمق بدل الرمادي الفاتح */
    R.setFog(0.62, 0.50, 0.46, Q.has('nofog') ? 0.00001 : 0.0008);
    R.setCamera(proj, view, [cam.x + cam.shakeX, cam.y + cam.shakeY, cam.z]);
    R.begin();
    drawSky();
    /* الأسفلت الأول وبعده الأرض: الاتنين كواد ٧٠٠ متر فوق بعض، والترتيب القديم
       كان بيخلي الأرض تكتب ٧٠٠ متر بكسل وبعدين الأسفلت يكتب فوقها — تغطية مضاعفة
       على كل الشاشة. بالعكس، الـdepth test بيرمي الأرض اللي تحت الأسفلت.
       وطبقة الغبار (كواد ٧٠٠ متر بلند) اتشالت: طبقة كاملة على الشاشة من غير
       مقابل بصري يستاهل. */
    var groundM = M.modelIn(M.tmp(), cam.x, -0.06, cam.z, 0, 0, 0, 700, 1, 700);
    /* مفاتيح للمقارنة في نفس الجلسة: ?grime=1 بيرجّع طبقة الغبار،
       ?oldorder=1 بيرجّع الأرض قبل الأسفلت. القياس قبل/بعد لازم يبقى في نفس
       الجلسة على نفس الجهاز — البول بيدّي أجهزة مختلفة تحت نفس الاسم. */
    var optGrime = Q.has('grime'), optOld = Q.has('oldorder');
    if (kitCity && kitTex) {
      if (optOld) R.draw(groundMB, groundM, Q.has('gtest') ? { tint: [1, 0, 0] } : { tex: tex.walk, tint: [0.84, 0.78, 0.66] });
      R.draw(roadMB, M.modelIn(M.tmp(), cam.x, 0, cam.z, 0, 0, 0, 700, 1, 700),
        { tex: kitRoadTex || tex.road, tint: kitRoadTex ? [1.16, 1.12, 1.06] : [1.34, 1.27, 1.18] });
      if (!optOld) R.draw(groundMB, groundM, Q.has('gtest') ? { tint: [1, 0, 0] } : { tex: tex.walk, tint: [0.84, 0.78, 0.66] });
      if (optGrime && kitGrimeTex) R.draw(grimeMB, M.modelIn(M.tmp(), cam.x, 0.02, cam.z, 0, 0, 0, 700, 1, 700),
        { tex: kitGrimeTex, blend: true, alpha: 0.22 });
      /* مدى الرسم: ٩٥ متر بدل ١٥٠. الفريم كان بيشيل ٥٣٧ ألف مثلث في ٣٠٠ درا،
         وده كتير على تليفون. اللي برّه ٩٥ متر مش باين في الضباب أصلًا. */
      var kd = Q.has('kd') ? (parseFloat(Q.get('kd')) || 95) : 95;
      var kd2 = Q.has('kd2') ? (parseFloat(Q.get('kd2')) || 52) : 52;
      for (var kc = 0; kc < (Q.has('nocells') ? 0 : kitCity.cells.length); kc++) {
        var ce = kitCity.cells[kc];
        var ddx = ce.cx - cam.x, ddz = ce.cz - cam.z;
        var kq = ddx * ddx + ddz * ddz;
        if (kq > (kd + ce.r) * (kd + ce.r)) continue;
        if (ce.mesh) R.draw(ce.mesh, I, { tex: kitTex });
        /* ظل الخلية المطبوك: شغّال بمفتاح بس (?bake=1). القياس بيّن إنه
           بيغلي مش بيرخّص — كل مثلث في المبنى بيتنسخ مسطّح على الأرض، فالظل
           بيدفع تمن ٤٨ خلية تغطية مضاعفة على الأسفلت. الطريقة الصح: خط
           المحيط (silhouette) مش الجسم كله. */
        if (ce.meshS && Q.has('bake')) R.draw(ce.meshS, I, { unlit: true, tint: [0.30, 0.28, 0.26], blend: true, alpha: 0.40 });
        /* الطبقة التانية (تفاصيل بلا تكستشر) للقريب بس */
        if (ce.mesh2 && kq < (kd2 + ce.r) * (kd2 + ce.r)) R.draw(ce.mesh2, I, { tint: [1.14, 1.11, 1.05] });
      }
    } else {
    R.draw(groundMB, groundM, Q.has('gtest') ? { tint: [1, 0, 0] } : { tex: tex.walk, tint: [0.84, 0.78, 0.66] });
    /* الأسفلت اللي فيه شمس: دافي (أمبر). الظل فوقه أزرق-بنفسجي، والتباين
       بين الاتنين هو اللي بيقول مغرب — مش تغميق الظل لوحده. */
    R.draw(cityMesh.road, I, { tex: tex.road, tint: [1.18, 1.09, 0.96] });
    R.draw(cityMesh.walk, I, { tex: tex.walk });
    drawFlat();
    for (var f = 0; f < cityMesh.fac.length; f++) R.draw(cityMesh.fac[f], I, { tex: tex.fac[f] });
    R.draw(cityMesh.shop, I, { tex: tex.shop });
    R.draw(cityMesh.sign, I, { tex: tex.sign });
    R.draw(cityMesh.big, I, { tex: tex.big, emissive: 0.20 });
    }
    drawParked();
    /* r95: مستطيلات النيون المسطّحة اتشالت — كانت مستطيل ماجنتا/أصفر فاضي على
       الحيطة، مش يافطة. لوحات المحلات الحقيقية على الواجهات هي اللي بتتكلم. */
    /* في عالم الكيت النخل بقى موديل 3D في kitcity — السبرايت المسطّح ده
       كان بيبان كقصاصة ورق على الرصيف، فمش بنرسمه في وضع الكيت. */
    if (!kitCity) R.draw(staticMesh, I, { tex: tex.spr, cut: 0.45 });
    if (!Q.has('noshadow')) { var pS = PROF.on ? performance.now() : 0; try { drawSunShadows(); } catch (e) { noteErr(e); } if (PROF.on) { PROF.acc.shadow += performance.now() - pS; PROF.shadowDraws += (R.stats ? R.stats.draws : 0); } }
    if (!Q.has('nopeople')) drawPeople();
    drawPass();

    /* معاينة عربيات المرور (?showveh=1) */
    if (Q.has('showveh') && car) {
      var sfx = Math.sin(car.yaw), sfz = Math.cos(car.yaw), spx = Math.cos(car.yaw), spz = -Math.sin(car.yaw);
      var demo = [[meshes.micro[1], 1.0, -3.6], [meshes.micro[0], 1.0, 3.6], [meshes.truck[0], 14, -3.4], [meshes.car[1], 14, 3.4]];
      for (var dd = 0; dd < demo.length; dd++) {
        var dmx = car.x + sfx * demo[dd][1] + spx * demo[dd][2], dmz = car.z + sfz * demo[dd][1] + spz * demo[dd][2];
        R.draw(demo[dd][0], M.model(dmx, 0, dmz, car.yaw + Math.PI, 0, 0, 1, 1, 1), {});
        R.draw(shadowMB, M.model(dmx, 0.03, dmz, car.yaw + Math.PI, 0, 0, 1, 1, 1), { tex: tex.shadow, blend: true, alpha: 0.55 });
      }
    }
    /* عربيات المرور */
    /* الزحمة والظلال: instanced — نداء واحد لكل (ميش + لون)، ونداء واحد لكل
       الظلال، بدل نداءين لكل عربية. الدرا هو الأرضية على ANGLE. */
    var instOK = R.drawInstanced && !Q.has('noinst');
    var buckets = {}, shadowN = 0;
    var shBuf = shadowBuf();
    for (var i = 0; i < traffic.cars.length; i++) {
      var t = traffic.cars[i];
      var tdist = Math.hypot(t.x - cam.x, t.z - cam.z);
      if (tdist > 95) continue;
      if (instOK) {
        var kind = kitTraffic && kitCarTex ? ('k' + (i % kitTraffic.length) + (i % 3)) : ('m' + (i % 4));
        var bk = buckets[kind];
        if (!bk) {
          var km = kitTraffic && kitCarTex ? kitTraffic[i % kitTraffic.length] : meshOfKind(t);
          var kt = [0.98, 0.96, 0.94];
          if (i % 3 === 1) kt = [0.86, 0.90, 0.96];
          if (i % 3 === 2) kt = [0.94, 0.92, 0.86];
          bk = buckets[kind] = { mesh: km, buf: new Float32Array(16 * 64), n: 0,
            o: (kitTraffic && kitCarTex) ? { tex: kitCarTex, tint: kt } : {},
            s: (kitTraffic && kitCarTex) ? 1.55 : 1, yawOff: (kitTraffic && kitCarTex) ? Math.PI : 0 };
        }
        if ((bk.n + 1) * 16 > bk.buf.length) { var nb = new Float32Array(bk.buf.length * 2); nb.set(bk.buf); bk.buf = nb; }
        var mm = M.modelIn(M.tmp(), t.x, 0, t.z, t.yaw + bk.yawOff, 0, 0, bk.s, bk.s, bk.s);
        for (var mi = 0; mi < 16; mi++) bk.buf[bk.n * 16 + mi] = mm[mi];
        bk.n++;
        if (tdist < 45) {
          var sm = M.modelIn(M.tmp(), t.x, 0.03, t.z, t.yaw, 0, 0, 1, 1, 1);
          for (var si = 0; si < 16; si++) shBuf[shadowN * 16 + si] = sm[si];
          shadowN++;
        }
      } else {
        var mesh0 = meshOfKind(t);
        if (kitTraffic && kitCarTex) {
          var km0 = kitTraffic[i % kitTraffic.length];
          var kt0 = [0.98, 0.96, 0.94];
          if (i % 3 === 1) kt0 = [0.86, 0.90, 0.96];
          if (i % 3 === 2) kt0 = [0.94, 0.92, 0.86];
          R.draw(km0, M.model(t.x, 0, t.z, t.yaw + Math.PI, 0, 0, 1.55, 1.55, 1.55), { tex: kitCarTex, tint: kt0 });
        } else R.draw(mesh0, M.model(t.x, 0, t.z, t.yaw, 0, 0, 1, 1, 1), {});
        if (tdist < 45) R.draw(shadowMB, M.model(t.x, 0.03, t.z, t.yaw, 0, 0, 1, 1, 1), { tex: tex.shadow, blend: true, alpha: 0.9 });
      }
    }
    if (instOK) {
      for (var bkey in buckets) {
        var b0 = buckets[bkey];
        if (b0.n) R.drawInstanced(b0.mesh, b0.buf.subarray(0, b0.n * 16), b0.n, b0.o);
      }
      if (shadowN) R.drawInstanced(shadowMB, shBuf.subarray(0, shadowN * 16), shadowN, { tex: tex.shadow, blend: true, alpha: 0.9 });
    }
    /* التاكسي */
    var roll = (car.roll || 0), pitch = (car.pitch || 0);
    if (car.flip > 0) { roll += (1 - car.flip) * Math.PI * (car.flipDir || 1); }
    var carY = car.bounce ? Math.sin(car.bounce * 22) * 0.12 : 0;
    if (!Q.has('cockpit')) {
      /* تاكسي اليد مش موديل الكيت: الكيت كان علبة صفرا، وده عنده إزاز مايل
         وعجل حقيقية ولوحة أرقام وشريط الشطرنج. الكيت فضل للزحمة بس. */
      R.draw(meshes.taxi, M.modelIn(M.tmp(), car.x, carY, car.z, car.yaw, pitch, roll, 1, 1, 1), {});
      if (taxiGlassMesh) R.draw(taxiGlassMesh, M.modelIn(M.tmp(), car.x, carY, car.z, car.yaw, pitch, roll, 1, 1, 1),
        { blend: true, alpha: 0.30 });
    }
    R.draw(shadowMB, M.modelIn(M.tmp(), car.x, 0.04, car.z, car.yaw, 0, 0, 1, 1, 1), { tex: tex.shadow, blend: true, alpha: 0.45 });

    /* علامة الهدف */
    if (S.target && S.mode === 'play') {
      var bob = Math.sin(performance.now() / 260) * 0.35;
      var bfx = cam.lx - cam.x, bfz = cam.lz - cam.z;
      var bfl = Math.hypot(bfx, bfz) || 1; bfx /= bfl; bfz /= bfl;
      var brx = -bfz, brz = bfx;
      /* الراكب نفسه هو العلامة في مرحلة اللمّ: عمود رفيع وشفاف بدل عمود ٩ متر يغطيه */
      var pick = S.target.kind === 'pickup';
      /* العمود بيبدأ فوق راس الراكب مش على الأرض: مش بيغطيه وبيبان من بعيد */
      var bh = pick ? 12.0 : 9.0;
      var by = pick ? 1.9 : 0.05;
      /* في مرحلة اللمّ العمود بيقف على الراكب نفسه، مش على نقطة الأسفلت */
      var bx = (pick && S.pass) ? S.pass.x : S.target.x;
      var bz = (pick && S.pass) ? S.pass.z : S.target.z;
      /* عرض النواة بيتكبر مع المسافة: العرض بيفضل مقروء، مش الألفا */
      var bdist = Math.hypot(car.x - bx, car.z - bz);
      var bw = Math.max(pick ? 0.12 : 0.18, (pick ? 0.0053 : 0.0065) * bdist);
      /* قريب من الراكب: الدايرة الذهبية كفاية. العمود بيظهر من بعيد بس،
         وإلا بيملأ الشاشة غبار ذهبي */
      var pdist = (pick && S.pass) ? Math.hypot(S.pass.x - car.x, S.pass.z - car.z) : 99;
      var bm = _bmM || (_bmM = new Float32Array(16));
      bm.set([
        brx * bw, 0, brz * bw, 0,
        0, bh, 0, 0,
        -bfx, 0, -bfz, 0,
        bx, by + bob, bz, 1]);
      if (pdist > 13 && !Q.has('nobeam')) {
        /* العمود من غير تكستشر: تكستشر الشعاع بيطلع ألفا شبه صفر، فبيختفي
           مع البليند. بدله ٣ طبقات بلون ذهبي شفاف = عمود ناعم مضمون */
        var lay = Q.has('beamprobe') ? [[1.0, 1.0]] : [[1.0, 0.95], [4.5, 0.40], [10.0, 0.16]];
        for (var li = 0; li < lay.length; li++) {
          var bm2 = _bm2M || (_bm2M = new Float32Array(16));
          bm2.set(bm);
          bm2[0] *= lay[li][0]; bm2[2] *= lay[li][0];
          if (Q.has('beamprobe')) R.draw(beaconMB, bm2, { depthOff: true, tint: [1.0, 0.35, 0.9] });
          else R.draw(beaconMB, bm2, { blend: true, depthOff: true, alpha: lay[li][1], tint: [1.0, 0.85, 0.45], emissive: 0.45 });
        }
      }
    }
  }

  /* ---------- مينيماب ---------- */
  var miniT = 0;
  function drawMini() {
    var w = el.mini.width, h = el.mini.height;
    /* مقياس محلي: المينيماب بيعرض دايرة حوالين العربية، مش المدينة كلها —
       كده لما نلف الخريطة تفضل مليانة ومفيش رُكن فاضي */
    var RAD = 160, sc = w / (2 * RAD);
    var P = city.pitch;
    var cwx = S.car ? S.car.x : city.size / 2, cwz = S.car ? S.car.z : city.size / 2;
    var pvx = w / 2, pvy = h / 2;
    function pt(x, z) { return [pvx + (x - cwx) * sc, pvy + (z - cwz) * sc]; }
    mini.clearRect(0, 0, w, h);
    mini.fillStyle = '#1b2027'; mini.fillRect(0, 0, w, h);
    mini.save();
    mini.beginPath(); mini.rect(1, 1, w - 2, h - 2); mini.clip();
    if (S.car) {
      /* player-up: قلب محور z (عشان +z يبقى فوق) ثم لف بحيث اتجاه العربية فوق */
      /* الترتيب مهم: canvas بيطبّق آخر تحويل الأول، فالقلب لازم يجي بعد اللف
         (translate · rotate · scale) عشان اتجاه العربية يطلع لفوق بالظبط */
      mini.translate(pvx, pvy); mini.rotate(-S.car.yaw); mini.scale(-1, -1); mini.translate(-pvx, -pvy);
    }
    /* بلوكات المدينة جوّه نفس التحويل، عشان تلف مع الشوارع */
    var bw = (P - city.roadW) * sc, mgn = bw + 24;
    /* الشارع اللي العربية ماشية فيه: بيتقري الأسطع */
    var stx = Math.round(cwx / P), stz = Math.round(cwz / P);
    var onV = Math.abs(cwx - stx * P) < city.roadW * 0.7, onH = Math.abs(cwz - stz * P) < city.roadW * 0.7;
    for (var j = 0; j < city.nb; j++) for (var i = 0; i < city.nb; i++) {
      var q = pt(i * P + city.roadW * 0.5, j * P + city.roadW * 0.5);
      if (q[0] < -mgn || q[0] > w + mgn || q[1] < -mgn || q[1] > h + mgn) continue;
      var tone = 14 + ((i * 7 + j * 13) % 6) * 5;
      mini.fillStyle = 'rgb(' + (tone + 10) + ',' + tone + ',' + Math.max(8, tone - 8) + ')';
      mini.fillRect(q[0], q[1], bw, bw);
      mini.strokeStyle = 'rgba(0,0,0,0.55)'; mini.lineWidth = 1;
      mini.strokeRect(q[0], q[1], bw, bw);
    }
    /* شوارع: الرئيسية أعرض من الحواري */
    for (var s = 0; s <= city.nb; s++) {
      var main = (s % 2 === 0);
      var lw = Math.max(2, city.roadW * sc * (main ? 1.75 : 0.55));
      mini.lineCap = 'butt';
      var pl = pt(s * P, 0);
      /* ٣ مستويات: حواري غامقة، شوارع رئيسية أفتح، وشارعك انت الأسطع */
      var mv = (onV && s === stx), mh = (onH && s === stz);
      mini.strokeStyle = mv ? '#cfdaea' : (main ? '#79859a' : '#49515c');
      mini.lineWidth = mv ? lw * 1.3 : lw;
      mini.beginPath(); mini.moveTo(pl[0], -w); mini.lineTo(pl[0], h + w); mini.stroke();
      mini.strokeStyle = mh ? '#cfdaea' : (main ? '#79859a' : '#49515c');
      mini.lineWidth = mh ? lw * 1.3 : lw;
      mini.beginPath(); mini.moveTo(-w, pl[1]); mini.lineTo(w + w, pl[1]); mini.stroke();
    }
    /* خط السكة: الشارع اللي انت فيه → الشارع اللي فيه الهدف → الهدف */
    if (S.target && S.car) {
      var dXc = Math.abs(cwx - Math.round(cwx / P) * P), dZc = Math.abs(cwz - Math.round(cwz / P) * P);
      var onZst = dXc <= dZc;
      var tzS = Math.round(S.target.z / P) * P, txS = Math.round(S.target.x / P) * P;
      var rp = onZst ? [pt(cwx, cwz), pt(cwx, tzS), pt(txS, tzS), pt(S.target.x, S.target.z)]
                     : [pt(cwx, cwz), pt(txS, cwz), pt(txS, tzS), pt(S.target.x, S.target.z)];
      mini.lineCap = 'round'; mini.lineJoin = 'round';
      mini.beginPath(); mini.moveTo(rp[0][0], rp[0][1]);
      for (var r1 = 1; r1 < rp.length; r1++) mini.lineTo(rp[r1][0], rp[r1][1]);
      mini.strokeStyle = 'rgba(16,11,3,0.6)'; mini.lineWidth = 8.5; mini.stroke();
      mini.strokeStyle = S.target.kind === 'pickup' ? 'rgba(255,209,102,0.98)' : 'rgba(140,233,154,0.98)';
      mini.lineWidth = 4.6; mini.stroke();
    }
    mini.restore();
    /* نفس تحويل الـ canvas بالظبط: translate(p) · scale(1,-1) · rotate(-yaw) · translate(-p) */
    function rotP(q) {
      if (!S.car) return q;
      var dx = q[0] - pvx, dz = q[1] - pvy, c = Math.cos(S.car.yaw), s2 = Math.sin(S.car.yaw);
      return [pvx - dx * c - dz * s2, pvy + dx * s2 - dz * c];
    }
    function clampP(p, m) {
      m = m || 11;
      return [Math.max(m, Math.min(w - m, p[0])), Math.max(m, Math.min(h - m, p[1]))];
    }
    var offMap = false;
    if (S.target) {
      var pu = rotP(pt(S.target.x, S.target.z));
      offMap = (pu[0] < 6 || pu[0] > w - 6 || pu[1] < 6 || pu[1] > h - 6);
      if (offMap) {
        /* الهدف برّه الخريطة: سهم على الحد بيقول الخريطة طالعة من أنهي ناحية */
        var ang = Math.atan2(pu[1] - pvy, pu[0] - pvx), rr = Math.min(w, h) * 0.5 - 12;
        mini.save();
        mini.translate(pvx + Math.cos(ang) * rr, pvy + Math.sin(ang) * rr); mini.rotate(ang);
        mini.fillStyle = S.target.kind === 'pickup' ? '#ffd166' : '#8ce99a';
        mini.beginPath(); mini.moveTo(12, 0); mini.lineTo(-6, 8); mini.lineTo(-6, -8); mini.closePath(); mini.fill();
        mini.strokeStyle = 'rgba(0,0,0,0.85)'; mini.lineWidth = 2; mini.stroke();
        mini.restore();
      }
      var p = clampP(pu, offMap ? 27 : 11);
      mini.fillStyle = S.target.kind === 'pickup' ? '#ffd166' : '#8ce99a';
      mini.beginPath(); mini.arc(p[0], p[1], 7, 0, 7); mini.fill();
      mini.strokeStyle = '#000'; mini.lineWidth = 2.5; mini.beginPath(); mini.arc(p[0], p[1], 9.5, 0, 7); mini.stroke();
      mini.strokeStyle = '#fff'; mini.lineWidth = 1.6; mini.beginPath(); mini.arc(p[0], p[1], 9.5, 0, 7); mini.stroke();
      /* مسافة الهدف اتشالت من الخريطة: نفس الرقم موجود في البيل اللي فوق
         (13px بخط الـDOM)، والنسخة اللي على الكانفس كانت بتطلع «م» بشكل «؟»
         لأنها ~10px، وكانت بتفرق متر عن البيل (الراكب بيتحرك). الخريطة للاتجاه بس. */
    }
    if (S.car) {
      mini.save(); mini.translate(pvx, pvy); mini.rotate(0);
      /* قرص غامق تحت العلامة: الشوارع الرئيسية فاتحة جدًا (207,218,234) فالأبيض
         لوحده يبان جزء من الأسفلت. الفصل بالقيمة مش باللون. */
      mini.fillStyle = 'rgba(9,13,19,0.92)';
      mini.beginPath(); mini.arc(0, 0, 11.5, 0, 7); mini.fill();
      mini.strokeStyle = 'rgba(255,255,255,0.28)'; mini.lineWidth = 1.4;
      mini.beginPath(); mini.arc(0, 0, 11.5, 0, 7); mini.stroke();
      /* العلامة نفسها: أبيض — «أنت» — مش ذهبي اللمّ ولا أخضر التوصيل */
      mini.fillStyle = '#eef5ff'; mini.beginPath(); mini.moveTo(0, -8.5); mini.lineTo(5.6, 6.2); mini.lineTo(0, 3.4); mini.lineTo(-5.6, 6.2); mini.closePath(); mini.fill();
      mini.strokeStyle = '#0b1016'; mini.lineWidth = 1.8; mini.stroke();
      mini.restore();
    }
  }


  /* رقم في جملة عربية: الإشارة (‎+‎) والنسبة (٪) علامات محايدة، والـRTL بيحطها
     على الجهة اللي تمليها الجملة حواليها — فمكانها بيتحدد بالصدفة.
     بنعزل الرقم في اتجاه LTR بمحرف LRM قبله وبعده، فالشكل يبقى من الكود مش من الحظ. */
  var LRM = '\u200E';
  function num(v) { return LRM + v + LRM; }
  /* ---------- HUD ---------- */

  var hudLast = { money: null, kmh: null, trips: null, hp: null };
  var jamTold = false;   /* r95: حكاية الزنقة بتتقال مرة في كل مرة تتزنق */
  function updateHud() {
    var car = S.car;
    /* الفلوس والمشاوير والعداد مش بيتغيروا كل فريم، وضرب innerHTML كل فريم
       بيعمل parse + layout على تليفون. بنكتب بس لما الرقم يتغيّر. */
    var mv = Math.round(S.money);
    if (hudLast.money !== mv) { hudLast.money = mv; el.money.innerHTML = num(mv) + ' <small>ج</small>'; }
    /* العداد بيقول صفر لما العربية مش بتتحرك فعلًا — رقم بيقول ١٢ وعربية واقفة كدبة */
    var kv = Math.round((car.stuck ? 0 : (car.speed || 0)) * 3.6);
    if (hudLast.kmh !== kv) { hudLast.kmh = kv; el.kmh.textContent = num(kv); }
    if (hudLast.trips !== S.trips) { hudLast.trips = S.trips; el.trips.textContent = num(S.trips); }
    /* صحة العربية في مكانها: جنب العدّاد تحت، بتسمية «بودي»، وبتحمر تحت ٣٠٪.
       البار القديم كان تحت الفلوس من غير تسمية فكان بيقرأ كإنه بتاعها. */
    var pct = Math.max(0, car.hp) / MAXHP * 100;
    if (el.hpfill && hudLast.hp !== Math.round(pct)) { hudLast.hp = Math.round(pct); el.hpfill.style.width = pct + '%'; el.hpfill.className = pct < 30 ? 'low' : ''; }
    /* r95: إشارة «قف» — شرط التسليم سرعة أقل من ٦٫٥ م/ث، وكان اللاعب بيوصل
       على ٥٠ كم/س ويعدّي العلامة والوقت بيخلص من غير ما حد يقوله يقف. */
    if (el.stop) {
      var dn = 1e9;
      if (S.phase === 'dropoff' && S.target) dn = Math.hypot(S.target.x - car.x, S.target.z - car.z);
      else if (S.phase === 'pickup' && S.pass) dn = Math.hypot(S.pass.x - car.x, S.pass.z - car.z);
      var needStop = S.mode === 'play' && dn < 26 && (car.speed || 0) > 6.5;
      if (hudLast.stop !== needStop) { hudLast.stop = needStop; el.stop.classList.toggle('on', needStop); }
    }
    if (S.phase === 'dropoff' || S.phase === 'pickup') {
      el.timer.innerHTML = '<i>باقي</i> ' + num(Math.max(0, Math.ceil(S.timeLeft))) + ' <i>ث</i>';
      el.timer.classList.add('on');
      el.timer.classList.toggle('warn', S.timeLeft < 8);
      if (S.target) {
        var left = Math.max(0, Math.round(Math.hypot(S.target.x - car.x, S.target.z - car.z)));
        /* النص بيقول نفس شرط الكود بالظبط: أقل من ٧ متر وأقل من ٦.٥ م/ث */
        el.obj.textContent = left < 7 ? 'قف هنا' : 'وصّل الراكب · ' + num(left) + ' م · من ' + num(S.minPay) + ' ج';
      }
    } else { el.timer.classList.remove('on'); el.timer.classList.remove('warn'); }
    /* مسافة الراكب بتتحدّث كل فريم: الراكب بيمشي ناحية العربية، والرقم
       القديم كان بيتحسب مرة واحدة وقت ما المشوار يبدأ ويفضل ثابت */
    if (S.phase === 'pickup' && S.target) {
      var px2 = S.pass ? S.pass.x : S.target.x, pz2 = S.pass ? S.pass.z : S.target.z;
      var dp2 = Math.max(0, Math.round(Math.hypot(px2 - car.x, pz2 - car.z)));
      /* نفس شرط الالتقاط: أقل من ٧ متر وأقل من ٦.٥ م/ث — النص يقول اللي الكود بيعمله */
      el.obj.textContent = dp2 < 7 ? 'قف عند الراكب' : 'روح للراكب · ' + num(dp2) + ' م · من ' + num(S.minPay) + ' ج';
    }
    /* سهم الهدف */
    if (S.target) {
      var dx = S.target.x - car.x, dz = S.target.z - car.z;
      var ang = Math.atan2(dx, dz) - car.yaw;
      var rel = Math.atan2(Math.sin(ang), Math.cos(ang));
      var W2 = window.innerWidth, H2 = window.innerHeight;
      var cx = W2 / 2, cy = H2 * 0.62;
      /* العربية على الشاشة واخدة مستطيل في النص تحت — السهم ممنوع يدخله */
      var rx1 = cx - 92, rx2 = cx + 92, ry1 = H2 * 0.56, ry2 = H2 * 0.84;
      var xlo = 48, xhi = W2 - 48, ylo = 118, yhi = H2 - 200;
      var devs = [0, 20, -20, 40, -40, 60, -60, 80, -80, 100, -100];
      var ax2 = cx, ay2 = cy - 200, found = false;
      for (var di = 0; di < devs.length && !found; di++) {
        var th = rel + devs[di] * Math.PI / 180;
        /* المحور الأفقي معكوس في شاشة اللعبة: +x شمال. السهم لازم يتبع الشاشة
           مش الرياضة، وإلا بيقول للاعب يروح الناحية التانية. */
        var ux = -Math.sin(th), uy = -Math.cos(th), t = 1e9;
        if (ux > 0.001) t = Math.min(t, (xhi - cx) / ux); else if (ux < -0.001) t = Math.min(t, (xlo - cx) / ux);
        if (uy > 0.001) t = Math.min(t, (yhi - cy) / uy); else if (uy < -0.001) t = Math.min(t, (ylo - cy) / uy);
        if (!(t > 120 && t < 1e8)) continue;
        var px = cx + ux * t, py = cy + uy * t;
        if (px > rx1 && px < rx2 && py > ry1 && py < ry2) continue;
        /* عدّاد السرعة قاعد تحت يمين — السهم كان بيرسم فوقه */
        if (px > W2 - 78 && py > H2 - 300) continue;
        ax2 = px; ay2 = py; found = true;
      }
      if (!found) {
        /* مفيش مكان على الحرف: اقعد على أقصى حد في اتجاه الهدف، ولو ده واقع على العربية
           زحزحه لبرّه المستطيل على الجنب الأقرب — عمره ما يرجع على سقف العربية */
        var ux2 = Math.sin(rel), uy2 = -Math.cos(rel), t2 = 1e9;
        if (ux2 > 0.001) t2 = Math.min(t2, (xhi - cx) / ux2); else if (ux2 < -0.001) t2 = Math.min(t2, (xlo - cx) / ux2);
        if (uy2 > 0.001) t2 = Math.min(t2, (yhi - cy) / uy2); else if (uy2 < -0.001) t2 = Math.min(t2, (ylo - cy) / uy2);
        if (!(t2 > 0 && t2 < 1e8)) t2 = 140;
        var fx = cx + ux2 * t2, fy = cy + uy2 * t2;
        if (fx > rx1 && fx < rx2 && fy > ry1 && fy < ry2) {
          fx = (Math.abs(fx - rx1) < Math.abs(rx2 - fx)) ? rx1 - 26 : rx2 + 26;
          fx = Math.max(xlo, Math.min(xhi, fx));
        }
        ax2 = fx; ay2 = fy;
      }
      el.arrow.style.left = ax2 + 'px';
      el.arrow.style.top = ay2 + 'px';
      el.arrow.style.transform = 'rotate(' + (rel * 180 / Math.PI) + 'deg)';
      el.arrow.style.opacity = '0.92';
    } else el.arrow.style.opacity = '0';
  }

  /* ---------- الجراج ---------- */
  var UPG = [
    { k: 'eng', n: 'موتور', d: 'سرعة وقوة أعلى' },
    { k: 'tire', n: 'كاوتش', d: 'ثبات وانزلاق أقل' },
    { k: 'brake', n: 'فرامل', d: 'تقف أسرع' },
    { k: 'armor', n: 'بودي', d: 'خبط أقل يوجع' }
  ];
  function upgCost(lv) { return Math.round(120 * Math.pow(1.55, lv)); }
  function renderUpgrades() {
    var html = '';
    for (var i = 0; i < UPG.length; i++) {
      var u = UPG[i], lv = S.up[u.k], cost = upgCost(lv);
      /* الزر مش بيتقفل: زر مقفول من غير كلام بيبان زر مكسور. بيفضل شغال
         وبيقول للاعب ناقصه كام. */
      var poor = S.money < cost;
      html += '<div class="row"><div><div class="nm">' + u.n + ' <span class="lv">Lv ' + num(lv + 1) + '</span></div>' +
        '<div class="ds">' + u.d + '</div></div>' +
        '<button class="btn small' + (poor || lv >= 6 ? ' locked' : '') + '" data-up="' + u.k + '" data-cost="' + cost + '">' + (lv >= 6 ? 'ماكس' : num(cost) + ' ج') + '</button></div>';
    }
    el.upg.innerHTML = html;
    el.mp.textContent = num(Math.round(S.money)) + ' ج';
    Array.prototype.forEach.call(el.upg.querySelectorAll('button'), function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-up'), lv = S.up[k], cost = upgCost(lv);
        if (S.money >= cost && lv < 6) {
          S.money -= cost; S.up[k] = lv + 1;
          if (S.car) S.car.up[k] = S.up[k];
          renderUpgrades(); updateHud();
          beep(880, 0.1, 'sine', 0.15);
        } else if (lv >= 6) {
          toast('ماكس', 'الترقية دي خلصت', 1500);
        } else {
          /* الرد لازم يبان ويسمع، وإلا الزر يبقى ميّت في نظر اللاعب */
          var need = Math.ceil(cost - S.money);
          toast('مش معاك', 'ناقصك ' + num(need) + ' ج · معاك ' + num(Math.round(S.money)) + ' ج', 1800);
          b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
          beep(180, 0.12, 'square', 0.12);
        }
      };
    });
  }

  /* ---------- تشغيل/إيقاف ---------- */
  function startGame() {
    var mid = Math.floor(city.nb / 2);
    var st = { x: mid * city.pitch + city.roadW / 4, z: (mid + 0.5) * city.pitch };
    S.car = Car.createCar(st.x, st.z, 0, S.up);
    S.money = 0; S.trips = 0; S.runTrips = 0; S.dist = 0;
    if (g.__kitPending && g.CEKitCity) { g.__kitPending = false; initKitCity(); }
    var mbg = document.getElementById('menubg'); if (mbg) mbg.classList.add('hidden');
    S.mode = 'play'; S.started = true; kerbTold = false;
    cam.x = S.car.x; cam.z = S.car.z; cam.y = 6;
    el.start.classList.add('hidden'); el.over.classList.add('hidden'); el.pause.classList.add('hidden');
    el.hud.classList.remove('hidden');
    trafficActive(60);
    newTrip(true);
    audioInit();
    try { if (AU.ctx && AU.ctx.state === 'suspended') AU.ctx.resume(); } catch (e) { noteErr(e); }
    if (AU.music) { try { AU.music.start(); } catch (e) { noteErr(e); } }
    updateHud();
  }
  function togglePause() {
    if (S.mode === 'play') { openGarage(); }
    else if (S.mode === 'pause') { S.mode = 'play'; el.pause.classList.add('hidden'); el.hud.classList.remove('hidden'); musicStart(); }
  }
  /* صفر مش رقم، ده حالة: اللاعب لسه ما ساقش */
  function bestLine(v) {
    return v > 0 ? 'أفضل رصيد: <b>' + num(Math.round(v)) + '</b> ج' : 'لسه ما سواقتش';
  }
  function gameOver() {
    S.mode = 'over';
    musicStop();
    el.hud.classList.add('hidden');
    el.over.classList.remove('hidden');
    el.bestO.innerHTML = bestLine(S.best);
    el.overStats.innerHTML =
      '<div class="stat"><b>' + num(S.runTrips) + '</b><span>مشاوير</span></div>' +
      '<div class="stat"><b>' + num(Math.round(S.money)) + '</b><span>ج</span></div>' +
      '<div class="stat"><b>' + num(Math.round(S.dist / 1000)) + '</b><span>كم</span></div>';
    if (S.money > S.best) { S.best = S.money; try { localStorage.setItem('cc_best', String(S.best)); } catch (e) { } }
  }
  document.getElementById('btn-start').onclick = startGame;
  document.getElementById('btn-again').onclick = startGame;
  document.getElementById('btn-resume').onclick = togglePause;
  document.getElementById('btn-pause').onclick = togglePause;
  /* الخروج من اللعبة (مكالمة، واتساب، تبديل تاب، شاشة مقفولة) لازم يوقفها.
     الرجوع مش بيكمّل لوحده: اللاعب بيلاقي شاشة وقفة يدوس «كمّل» —
     الرجوع التلقائي بيسيب العربية ماشية في نص الطريق وهو لسه بيقرا الإشعار. */
  function musicStop() { if (AU.music) { try { AU.music.stop(); } catch (e) { noteErr(e); } } }
  function musicStart() { if (AU.music && AU.on) { try { AU.music.start(); } catch (e) { noteErr(e); } } }
  /* الجراج بيغطي اللعبة، فالهود بيتشال وهو مفتوح — قبل كده عدّاد المشاوير
     والمينيماب كانوا فوق البانل، فالبانل كان بيبان طالع من تحت اللعبة. */
  function openGarage() {
    S.mode = 'pause';
    renderUpgrades();
    el.hud.classList.add('hidden');
    el.pause.classList.remove('hidden');
    var pn = el.pause.querySelector('.panel');
    if (pn) pn.scrollTop = 0;          /* القايمة تبدأ من فوق مش من نص صف */
    musicStop();
  }
  function pauseByHide() {
    if (S.mode === 'play') openGarage();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) pauseByHide(); });
  window.addEventListener('blur', pauseByHide);
  window.addEventListener('pagehide', pauseByHide);
  document.getElementById('btn-sound').onclick = function () {
    AU.on = !AU.on;
    var bs = document.getElementById('btn-sound');
    bs.classList.toggle('mute', !AU.on);
    /* الحالة لازم تتقرأ مش تتخمّن: أيقونة مقطوعة + aria-pressed + كلمة */
    bs.setAttribute('aria-pressed', AU.on ? 'true' : 'false');
    bs.setAttribute('aria-label', AU.on ? 'الصوت شغال' : 'الصوت مقفول');
    if (AU.ready) AU.master.gain.value = AU.on ? MASTER_GAIN : 0;
    toast(AU.on ? 'الصوت شغال' : 'الصوت مقفول', AU.on ? 'الموسيقى رجعت' : 'الموسيقى وقفت', 1200);
    if (AU.on) musicStart(); else musicStop();
  };
  el.bestS.innerHTML = bestLine(S.best);

  /* ---------- خطوة اللعبة ---------- */
  var prevSpeed = 0, lightsT = 0, kerbTold = false;
  /* العربية ما تطلعش الرصيف: نرجّعها للطريق بالتدريج */
  function keepOnRoad(car, dt) {
    var P = city.pitch, hw = city.roadW / 2 - 1.6;
    var jz = Math.round(car.z / P), ix = Math.round(car.x / P);
    var dz = car.z - jz * P, dx = car.x - ix * P;
    /* r95: الرصيف مش حيطة وهمية.
       قبل كده كان بيتمسح موقع العربية ويتحط على حرف الأسفلت كل فريم. الكوليدر
       بتاع العمارة على ١٢ م من نص الشارع، والمسموح للعربية ٥٫٤ م — يعني العمارة
       مكانش ممكن تتلمس أصلًا، والتاكسي كان بيزحف على حرف مش مرئي والعداد بيقول
       ٢٩ كم/س. دلوقتي بيطلع الرصيف، بيتقل، والمباني هي اللي بتوقفه. */
    if (Math.abs(dz) < hw || Math.abs(dx) < hw) { car.offRoad = 0; return; }
    car.offRoad = 1;
    var dragK = Math.exp(-2.2 * dt);
    car.vx *= dragK; car.vz *= dragK;
    car.shake = Math.max(car.shake, 0.09);
  }
  function stepGame(dt) { S.t = (S.t || 0) + dt;
    var car = S.car;
    if (S.driver && S.target && S.driver.__tgt !== S.target) {
      S.driver.__tgt = S.target;
      try { S.driver.setTarget(car, { x: S.target.x, z: S.target.z }); } catch (e) { noteErr(e); }
    }
    var inp = S.driver ? S.driver.drive(car, dt) : readInput();
    world.dyn.length = 0;
    for (var i = 0; i < traffic.cars.length; i++) {
      var t = traffic.cars[i];
      world.dyn.push({ x: t.x, z: t.z, r: 1.5, owner: t, speed: t.speed });
    }
    if (HINTS.hand(S.hints, Math.abs(car.speed || 0))) toast('انزلاق = لفة أسرع', 'امسك انزلاق وانت بتلف', 2600);
    var before = car.speed || 0;
    var jx0 = car.x, jz0 = car.z;
    Car.stepCar(car, inp, dt, world, function (imp, dmg) {
      if (imp > 4) { crash(Math.min(0.45, imp * 0.03)); }
      if (imp > 12) toast('خبطة جامدة!', 'ناقص ' + num(Math.round(dmg)) + ' صحة', 900);
    });
    /* حدود المدينة: ممنوع تخرج بره السور */
    var lim = city.size + 4, lo = -4;
    if (car.x < lo) { car.x = lo; car.speed *= 0.4; }
    if (car.x > lim) { car.x = lim; car.speed *= 0.4; }
    if (car.z < lo) { car.z = lo; car.speed *= 0.4; }
    if (car.z > lim) { car.z = lim; car.speed *= 0.4; }
    /* r95: الزنقة. العداد كان بيقول ١٢ والعربية مش بتغيّر مكانها (x ثابت، السرعة
       متسجلة، والـyaw بيلف) — على اللاعب ده بيقرا «اللعبة قفلت». بنقيس اللي حصل
       فعلًا: مسافة الفريم. لو السرعة عالية والمسافة صفر نص ثانية، دي زنقة. */
    var movedNow = Math.hypot(car.x - jx0, car.z - jz0);
    car._mv = (car._mv === undefined ? movedNow : car._mv * 0.90 + movedNow * 0.10);
    if ((car.speed || 0) > 4 && car._mv < 0.02) {
      car.jamT = (car.jamT || 0) + dt;
    } else {
      car.jamT = 0;
      if (car.stuck) { car.stuck = 0; jamTold = false; }
    }
    if (car.jamT > 0.5 && !car.stuck) {
      car.stuck = 1;
      if (!jamTold) { jamTold = true; toast('اتزنقت', 'ارجع لورا شوية وهتطلع', 1600); }
    }
    var accel = ((car.speed || 0) - before) / Math.max(dt, 0.001);
    car.pitch = Math.max(-0.09, Math.min(0.09, -accel * 0.004));
    car.roll = Math.max(-0.14, Math.min(0.14, (car.yawRate || 0) * (car.speed || 0) * 0.006));
    keepOnRoad(car, dt);
    if (car.kerbHit > 0.35) {
      crash(Math.min(0.22, 0.1 + car.kerbHit * 0.12));
      if (!kerbTold) {
        kerbTold = true;
        toast('طلعت الرصيف', 'الكرنيش بيهدّي العربية — ارجع للأسفلت', 2200);
      }
    }
    traffic.step(dt, car, true);
    /* تصادم التاكسي مع عربيات المرور: دفع للخارج بدل ما يعدّوا جوه بعض */
    for (var ti = 0; ti < traffic.cars.length; ti++) {
      var tc = traffic.cars[ti];
      var ddx = car.x - tc.x, ddz = car.z - tc.z;
      var dd = Math.hypot(ddx, ddz);
      var rad = 2.55;
      if (dd > rad || dd < 0.0001) continue;
      var nx = ddx / dd, nz = ddz / dd;
      var push = rad - dd;
      car.x += nx * push; car.z += nz * push;
      var rel = (Math.sin(car.yaw) * (car.speed || 0) - Math.sin(tc.yaw) * tc.speed) * nx +
                (Math.cos(car.yaw) * (car.speed || 0) - Math.cos(tc.yaw) * tc.speed) * nz;
      if (rel < -2.5 && car.hitCool <= 0) {
        var dmg2 = Math.min(26, Math.abs(rel) * 1.1);
        car.hp = Math.max(0, car.hp - dmg2);
        /* r95: نفس الارتداد مع عربية — تتزق لورا مش تقف مكانها */
        var kick2 = Math.min(9, Math.abs(rel) * 0.7);
        car.vx += nx * kick2; car.vz += nz * kick2; car.recoil = 0.8;
        car.speed *= 0.55; car.hitCool = 0.55;
        crash(Math.min(0.5, Math.abs(rel) * 0.03));
        car.shake = 0.7;
        if (S.mode === 'play') toast('خبطة عربية!', 'ناقص ' + num(Math.round(dmg2)) + ' صحة', 800);
      } else {
        car.speed *= 0.94;
      }
      tc.speed *= 0.5;
    }
    if (car.hitCool > 0) car.hitCool -= dt;
    seedTrafficNear(car, dt);
    for (var L = 0; L < city.lights.length; L++) city.lights[L].phase += dt * 0.5;
    S.dist += (car.speed || 0) * dt;
    engineUpdate(car);

    /* المشوار */
    if (S.target && S.mode === 'play') {
      var d = Math.hypot(car.x - S.target.x, car.z - S.target.z);
      var slow = (car.speed || 0) < 9.0;   /* r95: ٣٢ كم/س — شرط ٦٫٥ كان بيخلي التسليم محتاج وقفة تامة */
      if (S.phase === 'pickup') {
        S.timeLeft -= dt;
        if (S.timeLeft <= 0) passengerGaveUp();
        /* الراكب بيمشي ناحية باب العربية، فالمسافة اللي بتهم هي مسافته هو،
           وهي نفس اللي النص بيعرضها. قبل كده الكود كان بيقيس على نقطة
           الوقوف والنص على الراكب — فالنص يقول «قف عند الراكب» وميحصلش حاجة. */
        var pd = S.pass ? Math.hypot(car.x - S.pass.x, car.z - S.pass.z) : d;
        if (pd < 9 && slow) boardPassenger();
      } else if (S.phase === 'dropoff') {
        S.timeLeft -= dt;
        if (S.timeLeft <= 0) failTrip();
        else if (d < 14 && slow) completeTrip();
      }
    }
    if (car.hp <= 0 && S.mode === 'play') gameOver();
  }

  /* ---------- محاكاة آلية ---------- */
  var simRes = [], simActive = false, simTrip = 0, simT = 0, simHits = 0, simStart = 0, simMax = 0;
  function simBegin() {
    S.mode = 'play'; S.money = 0; S.trips = 0; S.phase = 'idle'; S.target = null;
    document.getElementById('scr-start').classList.add('hidden');
    el.hud.classList.remove('hidden');
    S.car = Car.createCar(city.stops[0].x, city.stops[0].z, 0);
    S.driver = new AP.Driver(city, world);
    simActive = true; simTrip = 0; simRes = [];
    simNext();
  }
  function simNext() {
    if (simTrip >= SIM) { simDone(); return; }
    simTrip++;
    var a = null, b = null, len = 0, tries = 0;
    do {
      a = city.stops[Math.floor(GR() * city.stops.length)];
      b = city.stops[Math.floor(GR() * city.stops.length)];
      var p = City.path(city, a, b);
      len = p.len; tries++;
    } while ((len < 190 || len > 620) && tries < 300);
    S.car = Car.createCar(a.x, a.z, 0, S.up);
    var raw = City.path(city, a, b);
    S.car.yaw = Math.atan2(raw.pts[1].x - a.x, raw.pts[1].z - a.z);
    S.driver = new AP.Driver(city, world);
    S.driver.setTarget(S.car, b);
    var maxS = Car.maxSpeedOf(S.car);
    simCur = { trip: simTrip, from: [Math.round(a.x), Math.round(a.z)], to: [Math.round(b.x), Math.round(b.z)],
      pathM: Math.round(len), maxKmh: Math.round(maxS * 3.6), fastestSec: +(len / maxS).toFixed(1),
      limitSec: Math.round(len / (maxS * 0.40) + 8), tookSec: 0, peakKmh: 0, hits: 0, ok: false, inTime: false };
    simT = 0; simHits = 0; simMax = 0; simStart = performance.now();
    simCur.lowT = 0; simCur.revT = 0; simCur.blockT = 0; simCur.hitPts = [];
    S.target = { x: b.x, z: b.z, kind: 'dropoff', len: len };
    S.phase = 'dropoff'; S.timeLeft = simCur.limitSec;
    cam.x = S.car.x; cam.z = S.car.z;
  }
  var simCur = null;
  function simDone() {
    simActive = false; S.mode = 'over'; S.driver = null;
    var okN = simRes.filter(function (r) { return r.ok && r.inTime; }).length;
    var lateN = simRes.filter(function (r) { return r.ok && !r.inTime; }).length;
    var rate = simRes.length ? Math.round(okN / simRes.length * 100) : 0;
    var paidN = simRes.filter(function (r) { return r.ok && r.inTime; });
    var money = paidN.reduce(function (a, r) { return a + (r.pay || 0); }, 0);
    var out = { seed: SEED, trips: simRes.length, success: okN, late: lateN, rate: rate, money: money, rows: simRes };
    window.__SIM = out;
    var d = document.createElement('pre');
    d.id = 'simout';
    d.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99;color:#9f9;font:11px monospace;background:rgba(0,0,0,.7);padding:6px;max-width:96vw;white-space:pre-wrap';
    d.textContent = 'SIM ' + JSON.stringify(out);
    document.body.appendChild(d);
    console.log('SIM_RESULT ' + JSON.stringify(out));
  }
  function simStep(dt) {
    if (!simActive) return;
    var car = S.car;
    var inp = S.driver.drive(car, dt);
    world.dyn.length = 0;
    for (var i = 0; i < traffic.cars.length; i++) {
      var t = traffic.cars[i];
      world.dyn.push({ x: t.x, z: t.z, r: 1.5, owner: t, speed: t.speed });
    }
    Car.stepCar(car, inp, dt, world, function () {
      simHits++;
      if (simCur && simCur.hitPts && simCur.hitPts.length < 40) simCur.hitPts.push([Math.round(car.x), Math.round(car.z)]);
    });
    traffic.step(dt, car, true);
    for (var L = 0; L < city.lights.length; L++) city.lights[L].phase += dt * 0.5;
    car.pitch = 0; car.roll = Math.max(-0.14, Math.min(0.14, (car.yawRate || 0) * (car.speed || 0) * 0.006));
    simT += dt; simMax = Math.max(simMax, car.speed || 0);
    /* تشخيص الرحلات الميتة: واقف في طابور ولا بيرجع ويعيد الخطة */
    if ((car.speed || 0) < 1.0) {
      simCur.lowT += dt;
      var fx9 = Math.sin(car.yaw), fz9 = Math.cos(car.yaw);
      var near9 = world.near(car.x + fx9 * 2.5, car.z + fz9 * 2.5, 3.0, []);
      if (near9 && near9.length) simCur.blockT += dt;
    }
    if (S.driver && S.driver.rev > 0) simCur.revT += dt;
    if (S.driver && S.driver.lastOff > (simCur.maxOff || 0)) simCur.maxOff = S.driver.lastOff;
    simCur.replans = S.driver ? S.driver.replans : 0;
    S.timeLeft = simCur.limitSec - simT;
    var d = Math.hypot(car.x - simCur.to[0], car.z - simCur.to[1]);
    if (d < 6) {
      simCur.ok = true;
      simCur.tookSec = +simT.toFixed(1);
      simCur.peakKmh = Math.round(simMax * 3.6);
      simCur.hits = simHits;
      simCur.avgKmh = Math.round(simCur.pathM / simT * 3.6);
      simCur.inTime = simT <= simCur.limitSec;
      /* نفس معادلة الأجرة بتاعة اللعبة، عشان المحاكاة تطلع الفلوس الحقيقية */
      simCur.bonus = Math.round(Math.max(0, simCur.limitSec - simT) * 2.2);
      simCur.pay = Math.round(25 + simCur.pathM * 0.32 + simCur.bonus);
      simRes.push(simCur);
      simNext();
      return;
    }
    if (simT > simCur.limitSec + 40 || car.hp <= 0) {
      simCur.tookSec = +simT.toFixed(1); simCur.peakKmh = Math.round(simMax * 3.6);
      simCur.hits = simHits; simCur.ok = false;
      simCur.dead = { low: Math.round(simCur.lowT), rev: Math.round(simCur.revT), block: Math.round(simCur.blockT),
        endD: Math.round(Math.hypot(car.x - simCur.to[0], car.z - simCur.to[1])),
        maxOff: Math.round(simCur.maxOff || 0), replans: simCur.replans || 0 };
      simCur.avgKmh = Math.round(simCur.pathM / simT * 3.6);
      simRes.push(simCur);
      simNext();
    }
  }

  /* ---------- حماية: أي استثناء يتسجل ومش بيوقف اللعبة ---------- */
  var ERRS = 0;
  function noteErr(e) {
    ERRS++;
    try {
      if (window.__errs) window.__errs.push(String(e && e.message || e));
      var d = document.getElementById('errcount');
      if (d) d.textContent = 'errs:' + ERRS + ' ' + String(e && e.message || e);
      if (window.console && ERRS < 4) console.warn('[cc]', e);
    } catch (e2) { }
  }
  window.onerror = function (m, s, l) { noteErr(new Error(m + ' @' + l)); return false; };
  window.addEventListener('unhandledrejection', function (ev) { noteErr(ev.reason); });
  /* وضع اختبار: AudioContext بيرمي استثناء من كل ميثود */
  if (Q.has('audiofail')) {
    var Boom = function () { throw new Error('AudioContext blocked'); };
    window.AudioContext = Boom; window.webkitAudioContext = Boom;
  }

  /* ---------- الحلقة ---------- */
  var BUILD = 'r95';


  /* ---------- هوك الفحص (r95) ----------
     مفتوح بـ?test=1 بس، فمش بيبان في اللعب العادي. اللي بيقيس محتاج يحرّك
     العربية بنفس كائن الإدخال اللي اللاعب بيستخدمه — مش warp — ويقرا الفلوس. */
  if (Q.has('test')) {
    window.__cc = {
      S: function () { return S; }, city: function () { return city; }, world: function () { return world; },
      Car: Car, traffic: function () { return traffic; }, driver: function () { return new AP.Driver(city, world); },
      step: function (dt) { stepGame(dt); }, input: function () { return SCRIPT_IN; },
      hud: function () { return { money: el.money ? el.money.textContent : '', trips: el.trips ? el.trips.textContent : '', kmh: el.kmh ? el.kmh.textContent : '' }; }
    };
  }
  window.BUILD = BUILD;
  /* ختم للبوابة: البيلد من الصفحة الحية نفسها، وقت القراءة، ومصدر القيمة */
  window.__qaStamp = function () {
    return { build: window.BUILD, at: new Date().toISOString(), source: 'window.BUILD' };
  };
  var BUILT = '49267f';
  /* الستامب بيتكتب عند البوت كمان، مش بس في لوب اللعب: شاشة البداية كانت بتفضل
     شايفة النص القديم المكتوب في الـHTML */
  if (el.build) el.build.textContent = BUILD + ' · ' + BUILT;
  try { console.log('[cc] build ' + BUILD); } catch (e) { }
  
  var last = performance.now(), miniAcc = 0, menuT = 0, menuDrawn = false, physAcc = 0;   var fpsAcc = 0, fpsN = 0, fpsNow = 0;
  /* نافذة إطارات آخر ~٤ ثواني: الوسيط وp10 مش المتوسط، لأن إطار واحد وحش
     بيحرّف المتوسط. بتظهر في لوحة الستامب (تلات دقّات) بس — مش على الشاشة. */
  var ftWin = [], fpsMed = 0, fpsP10 = 0;
  function ftStats() {
    var a = ftWin.map(function (e) { return e[1]; }).sort(function (x, y) { return x - y; });
    if (!a.length) return;
    fpsMed = +(1000 / (a[Math.floor(a.length * 0.5)] || 1)).toFixed(0);
    fpsP10 = +(1000 / (a[Math.floor(a.length * 0.9)] || 1)).toFixed(0);
  }
  /* on دايمًا: العدّادات رخيصة (جمع أعداد)، واللوحة بتقرا منها.
     draws/tris بقوا أرقام الفريم الواحد مش مجموع تراكمي. */
  var PROF = { on: true, acc: { step: 0, render: 0, shadow: 0, hud: 0 }, frames: 0, draws: 0, tris: 0, shadowDraws: 0, ms: 0 };
  g.__prof = PROF;
  function frame(now) {
    requestAnimationFrame(frame);
    try { frameBody(now); } catch (e) { noteErr(e); }
  }
  function frameBody(now) {
    var rawDt = (now - last) / 1000;
    if (!(rawDt > 0)) rawDt = 0.016;
    var dt = Math.min(0.05, rawDt);
    last = now;
    adaptFrame(rawDt);
    /* أول فريم: performance.now() محسوب من بداية التحميل، فالرقم ده هو
       زمن أول فريم حقيقي على الجهاز اللي بيلعب، مش قياس من عندنا. */
    if (!window.__ffMs) window.__ffMs = Math.round(performance.now());
    fpsAcc += rawDt; fpsN++;
    /* نافذة زمنية ٤ ثواني، مش ٢٤٠ فريم. على ٥ fps كانت ٢٤٠ فريم = ٤٨ ثانية،
       فوسيط الـfps كان بيفضل شايل فريمات شاشة البداية (٦٠) واللعبة بتبقى ٥ —
       وده اللي خلّى القراءة تقول ٦٠ والـp10 يقول ٥. */
    ftWin.push([now, rawDt * 1000]);
    while (ftWin.length > 2 && now - ftWin[0][0] > 4000) ftWin.shift();
    if (fpsAcc >= 0.5) {
      fpsNow = Math.round(fpsN / fpsAcc);
      fpsAcc = 0; fpsN = 0;
      ftStats();
      if (PERF_ON) perfPaint();
      if (el.build) el.build.textContent = BUILD + ' · ' + BUILT + ' · ' + fpsMed + ' fps · p10 ' + fpsP10 + ' · ff ' + (window.__ffMs || 0) + 'ms' + ' · tex ' + (TEX_FAILS.length ? 'FAIL ' + TEX_FAILS.join(',') : TEX_SWAPS + '/ok') + (Q.has('dbg') ? ' · ' + fpsNow + ' fps · d' + ((S.pass && S.car) ? Math.round(Math.hypot(S.pass.x - S.car.x, S.pass.z - S.car.z)) : -1) + ' b' + ((S.target && S.mode === 'play' && !(S.target.kind === 'pickup' && S.pass && Math.hypot(S.pass.x - S.car.x, S.pass.z - S.car.z) <= 13)) ? 1 : 0) : '');
    }
    if (SIM) {
      if (simActive) { simStep(1 / 60); simStep(1 / 60); }
      render(dt);
      updateHud();
      return;
    }
    var pT2 = PROF.on ? performance.now() : 0;
    if (S.mode === 'play') { physAcc += rawDt; if (physAcc > 0.25) physAcc = 0.25; var steps = 0; while (physAcc >= 1 / 60 && steps < 4) { stepGame(1 / 60); physAcc -= 1 / 60; steps++; } if (steps === 4) physAcc = 0; }
    if (PROF.on) PROF.acc.step += performance.now() - pT2;
    if (S.mode !== 'menu' && menuDrawn) {
      menuDrawn = false;
      canvas.style.visibility = 'visible';
      var bg0 = document.getElementById('menubg');
      if (bg0) bg0.style.display = 'none';
    }
    if (S.mode === 'menu') {
      if (menuDrawn) return;
      menuT += dt;
      var a = menuT * 0.12, cx2 = city.size / 2, cz2 = city.size / 2;
      cam.x = cx2 + Math.cos(a) * 120; cam.z = cz2 + Math.sin(a) * 120; cam.y = 42;
      cam.lx = cx2; cam.lz = cz2; cam.ly = 6;
      var proj = M.persp(58 * Math.PI / 180, canvas.width / canvas.height, 0.5, 500);
      R.setFog(0.70, 0.58, 0.50, 0.0032);
      R.setCamera(proj, M.lookAt(cam.x, cam.y, cam.z, cam.lx, cam.ly, cam.lz, 0, 1, 0), [cam.x, cam.y, cam.z]);
      R.begin();
      drawSky();
      R.draw(cityMesh.road, I, { tex: tex.road });
      R.draw(cityMesh.walk, I, { tex: tex.walk });
      drawFlat();
      for (var f = 0; f < cityMesh.fac.length; f++) R.draw(cityMesh.fac[f], I, { tex: tex.fac[f] });
      R.draw(cityMesh.shop, I, { tex: tex.shop, emissive: 0.12 });
      R.draw(cityMesh.sign, I, { tex: tex.sign, emissive: 0.32 });
    R.draw(cityMesh.big, I, { tex: tex.big });
      R.draw(staticMesh, I, { tex: tex.spr, cut: 0.45 });
      traffic.step(dt, { x: -9999, z: -9999 }, true);
      for (var i2 = 0; i2 < traffic.cars.length; i2++) {
        var t2 = traffic.cars[i2];
        var m2 = meshOfKind(t2);
        R.draw(m2, M.model(t2.x, 0, t2.z, t2.yaw, 0, 0, 1, 1, 1), {});
      }
      /* بافر الـWebGL بيتمسح لو مبلوكش نرسم، فبناخد صورة مرة واحدة ونعرضها كخلفية */
      try {
        var snap = canvas.toDataURL('image/jpeg', 0.95);
        if (snap && snap.length > 2000) {
          var bg = document.getElementById('menubg');
          if (bg) { bg.style.backgroundImage = 'url(' + snap + ')'; bg.style.display = 'block'; }
          canvas.style.visibility = 'hidden';
        }
      } catch (e) { menuDrawn = false; }
      menuDrawn = true;
      return;
    }
    var pT0 = performance.now();
    render(dt);
    PROF.acc.render = performance.now() - pT0;
    PROF.ms = +PROF.acc.render.toFixed(2);
    PROF.frames++;
    PROF.draws = R.stats ? R.stats.draws : 0;
    PROF.tris = R.stats ? R.stats.tris : 0;
    var pT1 = performance.now();
    updateHud();
    drawMini();
    PROF.acc.hud = performance.now() - pT1;
    if (PERF_ON) perfPaint();
  }
  if (SIM) simBegin();
  if (SIM && Q.has('fast')) {
    var guard = 0;
    while (simActive && guard < 120000) { simStep(1 / 60); guard++; }
    render(1 / 60);
  }
  if (!SIM) { S.mode = 'menu'; if (Q.has('auto')) setTimeout(function () {
      startGame();
      if (Q.has('drive')) { try { S.driver = new AP.Driver(city, world); } catch (e) { noteErr(e); } }
      if (Q.has('toasttest')) setTimeout(function () { toast('خبطة جامدة!', 'ناقص ' + num(10) + ' صحة', 9000); }, 500);
      if (Q.has('cardtest')) setTimeout(function () {
        try {
          S.target = { x: S.car.x + 240, z: S.car.z, kind: 'dropoff', len: 240 };
          S.timeLeft = 18; S.timeLimit = 30;
          completeTrip();
          S.target = { x: S.car.x + 240, z: S.car.z, kind: 'dropoff', len: 240 };
          S.timeLeft = 0; S.timeLimit = 30;
          failTrip();
        } catch (e) { noteErr(e); }
      }, 300);
    }, 60);
    if (Q.has('card')) setTimeout(function () { tripCard(num('+148') + ' ج', 'مشوار ناجح · ' + num(14) + ' ثانية', 'مكافأة وقت ' + num('+21') + ' · ' + num(240) + ' متر · أول مشوار ' + num('+70') + '<div class="sub3">−' + num(32) + ' ج تصليح</div>', false); }, 900);
    requestAnimationFrame(frame); }
  if (SIM) requestAnimationFrame(frame);
  g.__CC = { S: S, city: city, world: world, traffic: traffic, start: startGame, cam: cam, meshes: meshes, cityMesh: cityMesh, initKit: initKitCity,
    kit: function () { return kitCity; },
    debug: function () {
      return JSON.stringify({
        car: S.car ? [Math.round(S.car.x), Math.round(S.car.z), +S.car.yaw.toFixed(2), S.car.pitch, S.car.roll, Math.round(S.car.speed*10)/10] : null,
        cam: [Math.round(cam.x), +cam.y.toFixed(1), Math.round(cam.z)],
        look: [Math.round(cam.lx), Math.round(cam.lz)],
        counts: { fac: cityMesh.fac.map(function (m) { return m.count; }), road: cityMesh.road.count,
          walk: cityMesh.walk.count, flat: cityMesh.flatChunks ? cityMesh.flatChunks.reduce(function (a, c) { return a + (c.mesh ? c.mesh.count : 0); }, 0) : (cityMesh.flat ? cityMesh.flat.count : 0), shop: cityMesh.shop.count,
          sign: cityMesh.sign.count, stat: staticMesh.count, taxi: meshes.taxi.count,
            taxiGlass: taxiGlassMesh ? taxiGlassMesh.count : 0, person: person3D[0].count, pass: pass3D[0].count },
        build: BUILD, fps: fpsNow, errs: ERRS, money: Math.round(S.money), trips: S.trips, hp: S.car ? Math.round(S.car.hp) : -1, phase: S.phase, started: !!S.started,
        passD: (S.pass && S.car) ? Math.round(Math.hypot(S.pass.x - S.car.x, S.pass.z - S.car.z)) : -1,
        hudD: el.obj ? el.obj.textContent : '',
        beam: (S.target && S.mode === 'play') ? (S.target.kind === 'pickup' && S.pass ? (Math.hypot(S.pass.x - S.car.x, S.pass.z - S.car.z) > 13 ? 1 : 0) : 1) : -1,
        nbuild: city.buildings.length, mode: S.mode
      });
    } };
  /* قياس الصوت بالأرقام: نفس كود الموسيقى ونفس مكاسب المؤثرات، بيتعمل رندر
     في OfflineAudioContext (مفيش سماعات ومفيش تخمين) ونطلع RMS وpeak بالديسيبل. */
  /* هارنس قياس الإطار: مدة كل إطار من rAF نفسه، عيّنات متعددة، ووسيط
     وp95 مش متوسط (إطار واحد وحش بيحرّف المتوسط).
     الاستخدام: await __CC.bench(4) → {frames, fps, medMs, p95Ms}. */
  g.__CC.bench = function (seconds) {
    var secs = seconds || 4;
    return new Promise(function (res) {
      var ts = [], t0 = performance.now();
      function tick(t) {
        ts.push(t);
        if (t - t0 < secs * 1000) requestAnimationFrame(tick);
        else {
          var d = [];
          for (var i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
          d.sort(function (a, b) { return a - b; });
          var med = d[Math.floor(d.length / 2)] || 0;
          var p95 = d[Math.floor(d.length * 0.95)] || 0;
          res({ frames: d.length, fps: +(1000 / (med || 1)).toFixed(1),
                medMs: +med.toFixed(2), p95Ms: +p95.toFixed(2),
                w: canvas.width, h: canvas.height, dpr: window.devicePixelRatio });
        }
      }
      requestAnimationFrame(tick);
    });
  };
  g.__CC.audioStats = function () {
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return Promise.resolve({ error: 'no OfflineAudioContext' });
    if (!MUSIC) return Promise.resolve({ error: 'no MUSIC module' });
    var SR = 44100, DUR = 8;
    function db(x) { return x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -99; }
    function stats(buf, from, to) {
      var d = buf.getChannelData(0), a = Math.floor((from || 0) * SR), b = Math.min(d.length, Math.floor((to || buf.duration) * SR));
      var sum = 0, peak = 0;
      for (var i = a; i < b; i++) { var v = d[i]; sum += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
      var rms = Math.sqrt(sum / Math.max(1, b - a));
      return { rms: db(rms), peak: db(peak), peakLin: +peak.toFixed(3) };
    }
    function renderMusic(withSfx) {
      var ctx = new OAC(1, SR * DUR, SR);
      var master = ctx.createGain(); master.gain.value = MASTER_GAIN; master.connect(ctx.destination);
      var m = MUSIC.build(ctx, master);
      m.out.gain.value = m.level;
      for (var t = 0.1, bar = 0; t < DUR; t += MUSIC.BEAT * 4, bar++) m.scheduleBar(t, bar);
      if (withSfx) {
        /* نفس مكاسب الكاش: ٣ نغمات ٠٫١٦ زي cash() */
        [880, 1180, 1480].forEach(function (f, i) {
          var o = ctx.createOscillator(), g2 = ctx.createGain();
          g2.gain.setValueAtTime(Math.min(1, 0.16 * SFX_GAIN), 2 + i * 0.09);
          g2.gain.exponentialRampToValueAtTime(0.001, 2 + i * 0.09 + 0.16);
          o.type = 'triangle'; o.frequency.value = f;
          o.connect(g2); g2.connect(master); o.start(2 + i * 0.09); o.stop(2 + i * 0.09 + 0.17);
        });
        /* والـducking اللي بيحصل وقت المؤثر */
        m.out.gain.setValueAtTime(m.level, 2.0);
        m.out.gain.linearRampToValueAtTime(m.level * 0.45, 2.03);
        m.out.gain.setValueAtTime(m.level * 0.45, 2.33);
        m.out.gain.linearRampToValueAtTime(m.level, 2.51);
      }
      return ctx.startRendering();
    }
    function renderSfxOnly() {
      var ctx = new OAC(1, SR * 2, SR);
      var master = ctx.createGain(); master.gain.value = MASTER_GAIN; master.connect(ctx.destination);
      [880, 1180, 1480].forEach(function (f, i) {
        var o = ctx.createOscillator(), g2 = ctx.createGain();
        g2.gain.setValueAtTime(Math.min(1, 0.16 * SFX_GAIN), 0.1 + i * 0.09);
        g2.gain.exponentialRampToValueAtTime(0.001, 0.1 + i * 0.09 + 0.16);
        o.type = 'triangle'; o.frequency.value = f;
        o.connect(g2); g2.connect(master); o.start(0.1 + i * 0.09); o.stop(0.1 + i * 0.09 + 0.17);
      });
      return ctx.startRendering();
    }
    return Promise.all([renderMusic(false), renderMusic(true), renderSfxOnly()]).then(function (r) {
      var musicOnly = stats(r[0], 1, 8), both = stats(r[1], 0, 8),
          sfx = stats(r[2], 0.05, 0.6), musicDuring = stats(r[1], 2.06, 2.32);
      return {
        musicRms: musicOnly.rms, musicPeak: musicOnly.peak,
        sfxRms: sfx.rms, sfxPeak: sfx.peak,
        musicDuringSfxRms: musicDuring.rms,
        diffDb: +(sfx.rms - musicDuring.rms).toFixed(1),
        diffNoDuckDb: +(sfx.rms - musicOnly.rms).toFixed(1),
        sumPeak: both.peak, sumPeakLin: both.peakLin, clipped: both.peakLin >= 0.999
      };
    });
  };
  if (Q.has('dbg')) setTimeout(function () { document.title = g.__CC.debug(); }, 1200);
  g.__CC.warp = function (n, keys2) {
    for (var i = 0; i < n; i++) { if (S.mode === 'play') { if (keys2) { input.throttle = keys2.t || 0; input.brake = keys2.b || 0; input.steer = keys2.s || 0; } stepGame(1 / 60); } }
    if (S.car) { var cd = 10.2 + S.car.speed * 0.12; cam.x = S.car.x - Math.sin(S.car.yaw) * cd; cam.z = S.car.z - Math.cos(S.car.yaw) * cd; cam.y = 5.3 + S.car.speed * 0.06; cam.lx = S.car.x + Math.sin(S.car.yaw) * 8; cam.lz = S.car.z + Math.cos(S.car.yaw) * 8; }
    render(1 / 60); updateHud();
  };
  if (Q.has('step')) setTimeout(function () { g.__CC.warp(parseInt(Q.get('step'), 10) || 120, { t: 1 }); }, 120);
  /* اختبار: تنزيل العربية في مكان محدد ?at=x,z,yaw */
  if (Q.has('at')) setTimeout(function () {
    var pr = (Q.get('at') || '').split(','), ax = parseFloat(pr[0]), az = parseFloat(pr[1]), ay = parseFloat(pr[2] || '0');
    if (!S.car || isNaN(ax) || isNaN(az)) return;
    S.car.x = ax; S.car.z = az; S.car.yaw = ay; S.car.speed = 0; S.car.vy = 0;
    cam.x = ax - Math.sin(ay) * 9; cam.z = az - Math.cos(ay) * 9; cam.y = 4.6;
    cam.lx = ax + Math.sin(ay) * 7; cam.lz = az + Math.cos(ay) * 7;
    updateHud();
  }, 200);
  /* اختبار: هدف ورا العربية عشان يتشاف السهم على الحرف */
  if (Q.has('arrowtest')) setTimeout(function () {
    if (!S.car) return;
    var pr0 = (Q.get('arrowtest') || '').split(',');
    var back = parseFloat(pr0[0]) || 40;
    var off2 = (parseFloat(pr0[1]) || 0) * Math.PI / 180;
    var br = S.car.yaw + Math.PI + off2;
    S.target = { x: S.car.x + Math.sin(br) * back, z: S.car.z + Math.cos(br) * back, kind: 'dropoff', len: back };
    S.phase = 'dropoff'; S.timeLeft = 99;
    updateHud();
  }, 260);
  /* اختبار: راكب قدام العربية على طول — لتصوير لحظة الركوب */
  if (Q.has('passtest')) setTimeout(function () {
    if (!S.car) return;
    var arg = Q.get('passtest'), dd = parseFloat(arg);
    if (dd > 0) {
      /* رقم = نقطة على الأسفلت قدام العربية (لتصوير لحظة الركوب) */
      var px = S.car.x + Math.sin(S.car.yaw) * dd, pz = S.car.z + Math.cos(S.car.yaw) * dd;
      S.target = { x: px, z: pz, kind: 'pickup', len: dd };
      S.phase = 'pickup';
      S.pass = { hx: px, hz: pz, x: px, z: pz, v: 1, ph: 0, st: 'wait', t: 0 };
    } else {
      /* «stop» = أقرب محطة حقيقية، والراكب بيتحط بـ makePassenger نفسها —
         يعني اللي بيتصوّر هو بالظبط اللي اللاعب بيشوفه: واقف على الرصيف */
      var best = null, bd = 1e9;
      for (var si = 0; si < city.stops.length; si++) {
        var st0 = city.stops[si];
        var ds = Math.hypot(st0.x - S.car.x, st0.z - S.car.z);
        if (ds > 9 && ds < bd) { bd = ds; best = st0; }
      }
      if (!best) return;
      S.target = { x: best.x, z: best.z, kind: 'pickup', len: Math.round(bd) };
      S.phase = 'pickup';
      S.pass = makePassenger(best);
      el.obj.textContent = 'روح للراكب · ' + Math.round(bd) + ' م';
    }
    updateHud();
  }, 260);
  /* ?beamshot=1: تركيب اختبار — بنحط العربية ٤٠ متر قبل راكب حقيقي من
     city.stops بنفس makePassenger، عشان نشوف عمود اللمّ من بعيد */
  var BSD = (function () { var m = /beamshot=([0-9.]+)/.exec(location.search); return m ? parseFloat(m[1]) : 40; })();
  if (Q.has('beamshot')) {
    setTimeout(function () {
      if (!S.car) return;
      var st = null;
      for (var si = 0; si < city.stops.length; si++) {
        var c0 = city.stops[si];
        if (c0.road !== 'h') continue;
        if (c0.x < 60 || c0.x > city.size - 60) continue;
        st = c0; break;
      }
      if (!st) return;
      S.car.x = st.x - BSD; S.car.z = st.z; S.car.yaw = Math.PI / 2;
      S.car.vx = 0; S.car.vz = 0; S.car.steer = 0; S.car.yawRate = 0; S.car.speed = 0;
      S.target = { x: st.x, z: st.z, kind: 'pickup', len: BSD };
      S.phase = 'pickup';
      S.pass = makePassenger(st);
      el.obj.textContent = 'روح للراكب · ' + Math.round(BSD) + ' م';
      updateHud();
    }, 300);
  }
  /* ?dropshot=<متر>: تركيب اختبار لمرحلة التوصيل — بنحط العربية قبل محطة
     حقيقية، والهدف dropoff، عشان نصور عمود التوصيل من بعيد */
  if (Q.has('dropshot')) {
    setTimeout(function () {
      if (!S.car) return;
      var DD = (function () { var m = /dropshot=([0-9.]+)/.exec(location.search); return m ? parseFloat(m[1]) : 40; })();
      var st = null;
      for (var si = 0; si < city.stops.length; si++) {
        var c0 = city.stops[si];
        if (c0.road !== 'h') continue;
        if (c0.x < 60 || c0.x > city.size - 60) continue;
        st = c0; break;
      }
      if (!st) return;
      S.car.x = st.x - DD; S.car.z = st.z; S.car.yaw = Math.PI / 2;
      S.car.vx = 0; S.car.vz = 0; S.car.steer = 0; S.car.yawRate = 0; S.car.speed = 0;
      S.target = { x: st.x, z: st.z, kind: 'dropoff', len: DD };
      S.phase = 'drop';
      S.pass = makePassenger(st);
      el.obj.textContent = 'وصّل الراكب · ' + Math.round(DD) + ' م';
      updateHud();
    }, 300);
  }
  if (Q.has('bare')) { Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (n) { n.classList.add('hidden'); }); }
})(typeof window !== 'undefined' ? window : globalThis);
