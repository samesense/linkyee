'use strict';
/* ============================================================
   ASCII sea animals that swim behind the page: sperm whales, manta rays,
   giant squid and jellyfish, modelled in 3D and drawn as characters.
   No libraries, no network. Ported from samesense/moonjelly-dashboard.
   ============================================================ */
(() => {
const host = document.getElementById('sea');
if (!host) return;

/* ---------- settings ---------- */
const ANIMALS = { whale: 'sperm whales', manta: 'manta rays', squid: 'giant squid', jelly: 'jellyfish' };
const COLORS = [[232, 172, 92], [140, 176, 116], [214, 122, 88], [96, 168, 160], [188, 146, 184]];   // gold, sage, clay, teal, mauve
const PACE = 1;          // overall speed
const HUSH = .16;        // brightness left behind text
const COLUMN = 640;      // width of the text column, in pixels

const store = {
  get(k) { try { return localStorage.getItem('sea.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('sea.' + k, v); } catch {} },
};

const Sea = (() => {
  const canvas = host.appendChild(document.createElement('canvas')), ctx = canvas.getContext('2d');
  const layer = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')]; };
  const [inkCv, ink] = layer(), [bgCv, bgx] = layer(), [fgCv, fgx] = layer(), [atlas, atx] = layer();
  const RAMP = ".'`,:;ittooSSXX%%88##@@", DASH = RAMP.length, GLYPHS = RAMP + '-';
  const STEP = 1 / 60, TAU = Math.PI * 2;
  const RINGS = 34, SPOKES = 84;                       // bell mesh resolution
  let raf = 0, W, H, CW, CH, cols, rows, dpr, dens, red, grn, blu, bgPix, fgPix, hushed, scrolled = 0;
  let jellies = [], specks = [], time = 0, energy = 0;
  const mouse = { x: -9999, y: -9999 };
  const rand = (a, b) => a + Math.random() * (b - a);
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const SPOKE = Array.from({ length: SPOKES }, (_, i) => { const f = i / SPOKES * TAU; return { f, c: Math.cos(f), s: Math.sin(f), canal: Math.pow(Math.abs(Math.cos(f * 6)), 7), lappet: Math.cos(f * 12) }; });

  /* ---- anatomy ---- */
  // Muscle tension over one beat: a quick squeeze, then a slow, easy refill.
  const beat = p => { p -= Math.floor(p); return p < .3 ? smooth(0, .3, p) : Math.pow(1 - smooth(.3, 1, p), 1.25); };
  // Bell outline at s (0 = crown, 1 = hem). The squeeze travels from crown to hem, so the hem lags and flicks.
  function outline(j, s) {
    const q = beat(j.ph - s * .13), th = s * (1.5 + .3 * q);
    return { r: Math.pow(Math.sin(Math.min(th, 1.571)), .86) * (1.04 - .27 * q * s) * (th > 1.571 ? 1 - (th - 1.571) * .5 : 1),
             y: Math.cos(th) * (.8 + .22 * q) - .1 * s * s };
  }
  // Orientation: heading in the picture plane, lean toward or away from the viewer, slow spin.
  function pose(j) {
    const c = Math.cos(j.a), s = Math.sin(j.a), l = Math.cos(j.lean), n = Math.sin(j.lean);
    j.A = [c * l, s * l, n]; j.U = [-s, c, 0]; j.V = [-n * c, -n * s, l];
  }
  function at(j, r, c, s, y) {
    const u = r * c * j.R, v = r * s * j.R; y *= j.R;
    return [j.x + j.U[0] * u + j.V[0] * v + j.A[0] * y, j.y + j.U[1] * u + j.V[1] * v + j.A[1] * y];
  }

  function strand(count, length, props) {
    return { seg: length / count, p: Array.from({ length: count + 1 }, () => ({ x: 0, y: 0, px: 0, py: 0 })), ...props };
  }
  function spawn(i, n) {
    const small = W < 760, k = small ? 1 : clamp(W / 1440, .74, 1.2);
    const R = (small ? [58, 44, 50] : [98, 78, 88, 62, 70])[i % 5] * k, far = R / ((small ? 58 : 98) * k);
    const spot = (small ? [[.7, .16], [.2, .74], [.82, .7]] : [[.2, .3], [.83, .24], [.74, .7], [.44, .8], [.12, .74]])[i % 5];
    const j = { i, R, dim: .62 + .38 * far, x: W * spot[0], y: H * spot[1], vx: 0, vy: 0, a: -Math.PI / 2 + rand(-.35, .35), lean: rand(-.3, .3), spin: rand(0, 6), ph: rand(0, 1),
      glow: 0, squeeze: 0, goal: null, until: 0, c: [...COLORS[i % 5]], tents: [], arms: [] };
    const T = small ? 9 : 13;
    for (let t = 0; t < T; t++) j.tents.push(strand(24, R * rand(2.6, 4.4), { f: (t + rand(-.3, .3)) / T * TAU, seed: rand(0, 9), b: rand(.75, 1.15), flare: rand(.5, 1.5) }));
    for (let t = 0; t < 4; t++) j.arms.push(strand(14, R * rand(1.9, 2.8), { f: t / 4 * TAU + .5, seed: rand(0, 40), arm: true }));
    pose(j);
    for (const c of [...j.tents, ...j.arms]) {
      const side = Math.cos(c.f + j.spin);
      c.p.forEach((q, m) => { q.x = q.px = j.x + side * R * (c.arm ? .12 : 1 + m * .035); q.y = q.py = j.y + m * c.seg * .9; });
    }
    return j;
  }

  /* ---- setup ---- */
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    const old = [W, H, CW];
    W = w; H = h; [CW, CH] = W < 760 ? [6, 9] : [8, 12];
    dpr = Math.min(devicePixelRatio || 1, 2); cols = Math.ceil(W / CW); rows = Math.ceil(H / CH);
    for (const c of [canvas, inkCv]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    for (const c of [bgCv, fgCv]) { c.width = cols; c.height = rows; }
    [dens, red, grn, blu] = [0, 0, 0, 0].map(() => new Float32Array(cols * rows));
    bgPix = bgx.createImageData(cols, rows); fgPix = fgx.createImageData(cols, rows);
    const gw = Math.round(CW * dpr), gh = Math.round(CH * dpr);
    atlas.width = gw * GLYPHS.length; atlas.height = gh;
    atx.font = `600 ${CH * .84 * dpr}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    atx.textAlign = 'center'; atx.textBaseline = 'middle'; atx.fillStyle = '#fff';
    [...GLYPHS].forEach((g, i) => atx.fillText(g, gw * (i + .5), gh * .53));
    subW = cols * 2; subH = rows * 3; depth = new Float32Array(subW * subH).fill(-Infinity); lumi = new Float32Array(subW * subH); whiter = new Float32Array(subW * subH);
    if (!specks.length || old[2] !== CW) specks = Array.from({ length: Math.round(W * H / 15000) }, () => ({ x: rand(0, W), y: rand(0, H), s: 2 + 10 * Math.random() ** 2, n: Math.random() < .3 ? 3 : 1 }));
    measure();
    if (scene) SCENES[scene].resize(old); else enter(first);
    render();
  }
  function gather() {
    const n = W < 760 ? 3 : W < 1100 ? 4 : 5;
    jellies = Array.from({ length: n }, (_, i) => spawn(i, n));
    for (let i = 0; i < 150; i++) { time += STEP; drift(); }
  }
  function herd(old) {                                    // keep jellyfish in proportion when the window changes
    if (old[2] !== CW) return gather();
    for (const j of jellies) {
      const dx = j.x * (W / old[0] - 1), dy = j.y * (H / old[1] - 1);
      j.x += dx; j.y += dy; j.goal = null;
      for (const c of [...j.tents, ...j.arms]) for (const q of c.p) { q.x += dx; q.px += dx; q.y += dy; q.py += dy; }
    }
  }
  // Dim the animals wherever text sits directly on the page. Cards have their own backing, so they need nothing.
  function measure() {
    scrolled = scrollY; hushed = new Float32Array(cols * rows).fill(1);
    const range = document.createRange();
    for (const e of document.querySelectorAll('[data-quiet]')) {
      range.selectNodeContents(e); const b = range.getBoundingClientRect(), fade = 34;
      const c0 = Math.max(0, Math.floor((b.left - fade) / CW)), c1 = Math.min(cols - 1, Math.ceil((b.right + fade) / CW)), r0 = Math.max(0, Math.floor((b.top - fade) / CH)), r1 = Math.min(rows - 1, Math.ceil((b.bottom + fade) / CH));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const x = (c + .5) * CW, y = (r + .5) * CH, d = Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)), k = r * cols + c;
        hushed[k] = Math.min(hushed[k], lerp(HUSH, 1, smooth(4, fade, d)));
      }
    }
  }

  /* ---- motion ---- */
  function drift() {
    const pace = PACE, cx = W / 2;
    for (const j of jellies) {
      if (!j.goal || time > j.until || Math.hypot(j.goal.x - j.x, j.goal.y - j.y) < 70) {
        // of a few spots either side of the composer, swim to the one with the most open water
        let best = -1;
        for (let m = 0; m < 8; m++) {
          const small = W < 760, side = m % 2 ? 1 : -1;
          const spot = { x: clamp(cx + side * W * (small ? rand(.05, .38) : rand(.25, .42)), j.R, W - j.R), y: H * (small ? (Math.random() < .5 ? rand(.1, .18) : rand(.72, .82)) : rand(.17, .74)) };
          const room = Math.min(...jellies.map(o => o === j ? 1e9 : Math.hypot((o.goal || o).x - spot.x, (o.goal || o).y - spot.y)));
          if (room > best) { best = room; j.goal = spot; }
        }
        j.until = time + rand(12, 24);
      }
      const gx = j.goal.x - j.x, gy = j.goal.y - j.y, gl = Math.hypot(gx, gy) || 1;
      const want = Math.atan2(gy / gl * .55 - .95, gx / gl * .9 + Math.sin(time * .23 + j.i * 2) * .25);
      const turn = Math.atan2(Math.sin(want - j.a), Math.cos(want - j.a));
      const prev = j.squeeze;
      j.ph = (j.ph + STEP * (.36 + .05 * Math.sin(j.i * 4) + energy * .3 + j.glow * .3) * pace * (1.25 - .25 * j.R / 98)) % 1;
      j.squeeze = beat(j.ph);
      const push = Math.max(0, j.squeeze - prev);                      // thrust only while the bell closes
      j.a += clamp(turn, -.9, .9) * (.1 * STEP * pace + push * .16);
      j.spin += STEP * .07 * pace; j.lean = .2 * Math.sin(time * .17 * pace + j.i * 1.9);
      pose(j);
      const hx = j.A[0], hy = j.A[1], size = Math.min(1, j.R / 80) ** 1.5, drive = size * push * 46 * Math.sqrt(pace) * (.4 + .6 * Math.max(0, (hx * gx + hy * gy) / gl));
      j.vx += hx * drive; j.vy += hy * drive + 2 * STEP * pace;
      j.vx += gx / gl * 5 * size * STEP * pace; j.vy += gy / gl * (gy > 0 ? 13 : 3) * size * STEP * pace;   // drift with the current toward the goal
      const wall = (p, size) => p < j.R ? 1 - p / j.R : p > size - j.R * .6 ? -1 : 0;
      j.vx += wall(j.x, W) * 30 * STEP; j.vy += wall(j.y, H) * 30 * STEP;
      const mx = j.x - mouse.x, my = j.y - mouse.y, md = Math.hypot(mx, my) || 1, reach = j.R * 2.2;
      if (md < reach) { const f = 1 - md / reach; j.vx += mx / md * f * 70 * STEP; j.vy += my / md * f * 70 * STEP; j.glow = Math.max(j.glow, f); }
      for (const o of jellies) if (o !== j) {
        const dx = j.x - o.x, dy = j.y - o.y, d = Math.hypot(dx, dy) || 1, near = (j.R + o.R) * 2;
        if (d < near) { const f = (1 - d / near) * 26 * STEP; j.vx += dx / d * f; j.vy += dy / d * f; }
      }
      const ox = j.x - cx, oy = j.y - H * .5;                           // drift past the column, but don't park behind it
      if (Math.abs(ox) < 360 && Math.abs(oy) < 190 && W > 760) j.vx += (ox < 0 ? -1 : 1) * 9 * STEP;
      j.glow *= .975; j.vx *= .987; j.vy *= .987; j.x += j.vx * STEP; j.y += j.vy * STEP;
      const target = COLORS[j.i % 5];
      for (let k = 0; k < 3; k++) j.c[k] += (target[k] - j.c[k]) * .025;

      const hem = outline(j, 1), scale = j.R / 90;
      for (const set of [j.tents, j.arms]) for (const c of set) {
        const f = c.f + j.spin, fc = Math.cos(f), fs = Math.sin(f);
        const [ax, ay] = c.arm ? at(j, .17, fc, fs, .2) : at(j, hem.r * .97, fc, fs, hem.y);
        const ox = (j.U[0] * fc + j.V[0] * fs), oy = (j.U[1] * fc + j.V[1] * fs), n = c.p.length - 1;
        c.p[0].x = c.p[0].px = ax; c.p[0].y = c.p[0].py = ay;
        for (let k = 1; k <= n; k++) {
          const q = c.p[k], b = c.p[k - 1], e = k / n, drag = c.arm ? .8 : .82;   // near-critical damping, or the chain whips
          const vx = (q.x - q.px) * drag, vy = (q.y - q.py) * drag;
          // One shared current, so neighbouring strands drift together. The closing bell also throws a jet of water behind it.
          const wx = Math.sin(q.y * .011 + time * .42 * pace) + .6 * Math.sin(q.y * .026 - time * .7 * pace + c.seed * .3);
          const wy = Math.sin(q.x * .012 - time * .33 * pace) * .5, jet = push * (1 - e) * 1.2;
          // At rest a strand flares from the hem, then streams out behind, with a slow wave running down it.
          const flare = c.arm ? .16 * (1 - e) : c.flare * Math.pow(1 - e, 1.6), wave = Math.sin(e * 5.5 - time * .9 * pace + c.seed) * (c.arm ? .3 : .42) * Math.sqrt(e);
          let rx = -hx + ox * flare, ry = -hy + oy * flare; const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
          const tx = b.x + (rx - ry * wave) * c.seg, ty = b.y + (ry + rx * wave) * c.seg, hold = (c.arm ? .012 : .0095) * (1 - e * .35);
          q.px = q.x; q.py = q.y;
          q.x += vx + (tx - q.x) * hold + (wx * .02 * (.3 + e) - hx * jet) * scale;
          q.y += vy + (ty - q.y) * hold + (wy * .02 * (.3 + e) - hy * jet) * scale;
          const dx = q.x - b.x, dy = q.y - b.y, d = Math.hypot(dx, dy) || 1;
          if (d > c.seg) { q.x = b.x + dx / d * c.seg; q.y = b.y + dy / d * c.seg; }
        }
      }
    }
  }
  function step() {
    time += STEP; energy *= .985;
    const pace = PACE;
    if (next) { veil -= STEP * 2.8; if (veil <= 0) { veil = 0; enter(next); } } else if (veil < 1) veil = Math.min(1, veil + STEP * 1.6);
    SCENES[scene].step();
    for (const s of specks) {
      s.x -= s.s * STEP * pace; s.y -= s.s * .25 * STEP; if (s.x < -30) { s.x = W + 10; s.y = rand(0, H); } if (s.y < 0) s.y = H;
    }
  }

  /* ---- light: everything adds to a density field, so overlapping tissue glows like the real thing ---- */
  function add(k, v, col) { dens[k] += v; red[k] += col[0] * v; grn[k] += col[1] * v; blu[k] += col[2] * v; }
  function soft(x, y, v, col) {                         // spread over the four nearest cells
    x = x / CW - .5; y = y / CH - .5;
    const c = Math.floor(x), r = Math.floor(y), fx = x - c, fy = y - r;
    if (c < 0 || r < 0 || c + 1 >= cols || r + 1 >= rows) return;
    const k = r * cols + c;
    add(k, v * (1 - fx) * (1 - fy), col); add(k + 1, v * fx * (1 - fy), col); add(k + cols, v * (1 - fx) * fy, col); add(k + cols + 1, v * fx * fy, col);
  }
  function crisp(x, y, v, col) {
    const c = Math.floor(x / CW), r = Math.floor(y / CH);
    if (c >= 0 && r >= 0 && c < cols && r < rows) add(r * cols + c, v, col);
  }

  function drawBell(j) {
    const { R, U, V, A } = j, cell = CW * CH, cs = Math.cos(j.spin), sn = Math.sin(j.spin), lit = 1 + .5 * j.glow + .22 * j.squeeze;
    const pale = j.c.map(v => v + (255 - v) * .35);
    let prev = outline(j, 0);
    for (let i = 1; i <= RINGS; i++) {
      const s = i / RINGS, o = outline(j, s), dr = o.r - prev.r, dy = o.y - prev.y, len = Math.hypot(dr, dy) || 1e-4;
      const nr = -dy / len, ny = dr / len, r = (o.r + prev.r) / 2, y = (o.y + prev.y) / 2;
      const area = len * R * (TAU / SPOKES) * r * R / cell, hemGlow = smooth(.86, .97, s), crown = smooth(.5, 0, s);
      for (const p of SPOKE) {
        const c = p.c * cs - p.s * sn, d = p.s * cs + p.c * sn;
        const n0 = (U[0] * c + V[0] * d) * nr + A[0] * ny, n1 = (U[1] * c + V[1] * d) * nr + A[1] * ny, n2 = V[2] * d * nr + A[2] * ny;
        const front = n2 > 0 ? 1 : .5;                                  // the far wall shows faintly through the near one
        const key = Math.max(0, n0 * .42 - n1 * .74 + n2 * .52), shine = Math.pow(key, 14) * (n2 > 0 ? 1.5 : 0);
        let v = .07 + .12 * key + shine * .26 + .1 * p.canal * smooth(.12, .5, s) + .55 * hemGlow + .02 * crown;
        const edge = hemGlow * p.lappet * .035;
        soft(j.x + ((U[0] * c + V[0] * d) * (r + edge) + A[0] * (y - edge)) * R, j.y + ((U[1] * c + V[1] * d) * (r + edge) + A[1] * (y - edge)) * R,
          v * area * front * lit * j.dim, shine > .2 || hemGlow > .5 ? pale : j.c);
      }
      prev = o;
    }
    // four horseshoe gonads, the "moon" markings, sitting under the crown
    const q = beat(j.ph - .05);
    for (let g = 0; g < 4; g++) for (let m = 0; m < 22; m++) {
      const f = g / 4 * TAU + j.spin, t = (m / 21 - .5) * 4.6, r = .36 - .05 * q, lx = r + Math.cos(t) * .15, ly = Math.sin(t) * .17;
      const [x, y] = at(j, 1, lx * Math.cos(f) - ly * Math.sin(f), lx * Math.sin(f) + ly * Math.cos(f), .42 + .1 * q);
      soft(x, y, .0085 * R / CH * lit * j.dim, pale);
    }
  }
  function along(c, spacing, fn) {                      // smooth curve through a strand's points
    const p = c.p, n = p.length - 1;
    for (let k = 0; k < n; k++) {
      const a = p[Math.max(0, k - 1)], b = p[k], d = p[k + 1], e = p[Math.min(n, k + 2)], m = Math.max(1, Math.ceil(Math.hypot(d.x - b.x, d.y - b.y) / spacing));
      for (let s = 0; s < m; s++) {
        const t = s / m, t2 = t * t, t3 = t2 * t, w0 = -.5 * t3 + t2 - .5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1, w2 = -1.5 * t3 + 2 * t2 + .5 * t, w3 = .5 * t3 - .5 * t2;
        fn(a.x * w0 + b.x * w1 + d.x * w2 + e.x * w3, a.y * w0 + b.y * w1 + d.y * w2 + e.y * w3, (k + t) / n, d.x - b.x, d.y - b.y);
      }
    }
  }
  function drawStrands(j) {
    const pale = j.c.map(v => v + (255 - v) * .42), lit = (1 + .5 * j.glow) * j.dim, gap = CW * .5;
    for (const c of j.tents) along(c, gap, (x, y, f) => {
      const bead = 1 + .35 * Math.sin(f * 46 - time * 1.6 + c.seed);     // stinging-cell clusters, drifting light
      crisp(x, y, c.b * .2 * bead * Math.pow(1 - f, .85) * lit + .012, j.c);
    });
    for (const c of j.arms) along(c, gap, (x, y, f, dx, dy) => {
      const l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, w = j.R * .15 * Math.pow(1 - f, .7) + 2;
      const ruffle = Math.sin(f * 21 + c.seed - time * 1.3), open = .55 + .45 * Math.sin(f * 9 + c.seed * 2 + time * .5);
      for (let u = -1; u <= 1; u += .5) {
        const off = u * w * open + ruffle * w * .45;
        soft(x + nx * off, y + ny * off, (.125 + .05 * Math.abs(u)) * Math.pow(1 - f, .8) * smooth(.0, .2, f) * lit, pale);
      }
    });
  }

  /* ============================================================
     Solid creatures. Each is a set of small meshes, bent along its path,
     lit from above with drifting caustics, and drawn with a depth buffer at
     2 x 3 samples per character. Each one roams a deep volume of water on its
     own: it picks somewhere to go, turns at its own pace, works hard, coasts,
     and fades into the haze as it gets further from the viewer.
     ============================================================ */
  const MAXV = 4200, [PX, PY, PZ, SX, SY, SZ, TV, TP] = Array.from({ length: 8 }, () => new Float32Array(MAXV));
  const LIGHT = [-.34, .8, .49], HAZE = [92, 100, 84];
  let subW = 0, subH = 0, depth, lumi, whiter, bx0, bx1, by0, by1, vert = 0, pale = 0, cam = null, cast = [];
  const lerp = (a, b, t) => a + (b - a) * t;
  const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mix = (a, b, m) => [a[0] + b[0] * m, a[1] + b[1] * m, a[2] + b[2] * m];
  // Smooth profile through [position, value] knots, tabulated once.
  function profile(knots) {
    const n = 256, t = new Float32Array(n + 1);
    for (let i = 0, k = 0; i <= n; i++) {
      const s = i / n; while (k < knots.length - 2 && s > knots[k + 1][0]) k++;
      const a = knots[k], b = knots[k + 1]; t[i] = lerp(a[1], b[1], smooth(a[0], b[0], s) * .5 + clamp((s - a[0]) / (b[0] - a[0]), 0, 1) * .5);
    }
    return s => { s = clamp(s, 0, 1) * n; const i = Math.min(n - 1, Math.floor(s)); return lerp(t[i], t[i + 1], s - i); };
  }

  const body = () => W < 760 ? W * 1.75 : Math.min(W, H * 1.65, 1900);  // creature sizes are fractions of this
  function setCamera() { cam = { cx: W / 2, cy: H * .48, f: body() * .82 }; }
  // World axes: x to the right, y up, z toward the viewer. Magnification p is 1 at z = 0.
  const zoom = z => cam.f / Math.max(cam.f * .3, cam.f - z);
  // Work out the body axes, bend and distance haze from where a creature is and how it is turning.
  function pose3(c) {
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), ct = Math.cos(c.tilt), st = Math.sin(c.tilt);
    const up = [0, ct, st], out = [0, -st, ct];                          // we look down on them a little, so backs, wings and flukes show
    const flat = [cy, sy * out[1], sy * out[2]], side = [-sy, cy * out[1], cy * out[2]];
    c.F = mix(flat.map(v => v * cp), up, sp);
    const U = mix(up.map(v => v * cp), flat, -sp), R = cross(c.F, U), a = c.roll, ca = Math.cos(a), sa = Math.sin(a);
    c.U = mix(U.map(v => v * ca), R, sa); c.R = mix(R.map(v => v * ca), U, -sa);
    const n = mix(side.map(v => v * c.yr * cp), U, c.pr), l = Math.hypot(...n);
    c.N = l > 1e-5 ? n.map(v => v / l) : side; c.k = .8 * Math.tanh(l * c.size * .9 / c.speed) / c.size;
    c.nr = dot(c.N, c.R); c.nu = dot(c.N, c.U); c.lean = dot(side, R) > 0 ? 1 : -1;
    c.p = zoom(c.P[2]); c.sx = cam.cx + c.P[0] * c.p; c.sy = cam.cy - c.P[1] * c.p;
    c.near = smooth(.26, 1.2, c.p); c.dim = .7 + .42 * c.near;
  }
  let who = null;
  // One vertex: d ahead, u up, r to the right, all in pixels.
  function put(d, u, r) {
    const c = who, b = c.k * d, w = .5 * b * d, f = d - b * (r * c.nr + u * c.nu), i = vert++;
    const x = c.P[0] + c.F[0] * f + c.N[0] * w + c.U[0] * u + c.R[0] * r, y = c.P[1] + c.F[1] * f + c.N[1] * w + c.U[1] * u + c.R[1] * r, z = c.P[2] + c.F[2] * f + c.N[2] * w + c.U[2] * u + c.R[2] * r;
    const p = cam.f / Math.max(cam.f * .3, cam.f - z);
    PX[i] = x; PY[i] = y; PZ[i] = z; SZ[i] = z;
    SX[i] = (cam.cx + x * p) / CW * 2; SY[i] = (cam.cy - y * p) / CH * 3;
  }
  const lit = { diff: 0, rim: 0, up: 0, net: 0 };
  // A grid of vertices: place(u, v) calls put(); tone(u, v, lit) returns brightness and may set pale (0 to 1).
  function mesh(nu, nv, wrap, place, tone) {
    vert = 0;
    const ve = wrap ? nv : nv - 1, glow = who.dim * (1 + .55 * who.glow + .25 * energy), clear = .5 + .5 * who.near;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) place(i / (nu - 1), j / ve);
    for (let i = 0, k = 0; i < nu; i++) for (let j = 0; j < nv; j++, k++) {
      const a = Math.min(nu - 1, i + 1) * nv + j, b = Math.max(0, i - 1) * nv + j;
      const c = i * nv + (wrap ? (j + 1) % nv : Math.min(nv - 1, j + 1)), d = i * nv + (wrap ? (j + nv - 1) % nv : Math.max(0, j - 1));
      const ax = PX[a] - PX[b], ay = PY[a] - PY[b], az = PZ[a] - PZ[b], cx = PX[c] - PX[d], cy = PY[c] - PY[d], cz = PZ[c] - PZ[d];
      let nx = ay * cz - az * cy, ny = az * cx - ax * cz, nz = ax * cy - ay * cx, l = Math.hypot(nx, ny, nz) || 1;
      if (nz < 0) l = -l; nx /= l; ny /= l; nz /= l;                      // only surfaces facing the viewer are seen
      lit.diff = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]); lit.rim = (1 - nz) ** 3; lit.up = Math.max(0, ny);
      const x = PX[k], z = PZ[k] + PY[k] * .4;                            // sunlight focused by the surface, as a drifting net
      const w = Math.sin(x * .021 + time * .8 + 1.7 * Math.sin(z * .019 - time * .45)) + Math.sin(z * .027 - time * .6 + 1.4 * Math.sin(x * .015 + time * .35));
      lit.net = Math.max(0, 1 - Math.abs(w) * 1.15) ** 2 * lit.up; pale = 0;
      TV[k] = Math.max(.035, .15 + (tone(i / (nu - 1), j / ve, lit) - .15) * clear) * glow; TP[k] = pale;
    }
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < ve; j++) {
      const a = i * nv + j, b = i * nv + (j + 1) % nv, c = a + nv, d = b + nv;
      tri(a, b, c); tri(b, d, c);
    }
  }
  function tri(a, b, c) {
    const ax = SX[a], ay = SY[a], bx = SX[b], by = SY[b], cx = SX[c], cy = SY[c], area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), x1 = Math.min(subW - 1, Math.floor(Math.max(ax, bx, cx) - .5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), y1 = Math.min(subH - 1, Math.floor(Math.max(ay, by, cy) - .5));
    if (x0 > x1 || y0 > y1) return;
    if (x0 < bx0) bx0 = x0; if (x1 > bx1) bx1 = x1; if (y0 < by0) by0 = y0; if (y1 > by1) by1 = y1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5, py = y + .5, w1 = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area, w2 = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area, w0 = 1 - w1 - w2;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const k = y * subW + x, z = SZ[a] * w0 + SZ[b] * w1 + SZ[c] * w2;
      if (z <= depth[k]) continue;
      depth[k] = z; lumi[k] = TV[a] * w0 + TV[b] * w1 + TV[c] * w2; whiter[k] = TP[a] * w0 + TP[b] * w1 + TP[c] * w2;
    }
  }
  function tube(n, path, radius, tone) {
    mesh(n, 7, true, (f, a) => { const [d, u, r] = path(f), q = Math.max(CW * .34 / who.p, radius(f)), t = a * TAU; put(d, u + Math.cos(t) * q, r + Math.sin(t) * q); }, tone);
  }
  function ball(d, u, r, q, tone) {
    mesh(7, 10, true, (f, a) => { const s = Math.sin(f * Math.PI) * q; put(d + Math.cos(f * Math.PI) * q, u + Math.cos(a * TAU) * s, r + Math.sin(a * TAU) * s); }, tone);
  }
  // Average the samples into character cells, covering whatever swims behind.
  function settle(c) {
    if (bx1 < bx0) return;
    const haze = .6 * (1 - c.near), hue = c.c.map((v, i) => v + (HAZE[i] - v) * haze);
    for (let r = Math.floor(by0 / 3); r <= Math.floor(by1 / 3); r++) for (let q = bx0 >> 1; q <= bx1 >> 1; q++) {
      let v = 0, w = 0, n = 0;
      for (let y = r * 3; y < r * 3 + 3; y++) for (let x = q * 2; x < q * 2 + 2; x++) {
        const k = y * subW + x; if (depth[k] === -Infinity) continue;
        n++; v += lumi[k]; w += whiter[k] * lumi[k]; depth[k] = -Infinity;
      }
      if (!n || q >= cols || r >= rows) continue;
      const k = r * cols + q, keep = 1 - n / 6; w /= v || 1; v /= 6;
      dens[k] *= keep; red[k] *= keep; grn[k] *= keep; blu[k] *= keep;
      add(k, v, [hue[0] + (255 - hue[0]) * w, hue[1] + (255 - hue[1]) * w, hue[2] + (255 - hue[2]) * w]);
    }
  }
  function drawCast(paint) {
    for (const c of cast) pose3(c);
    for (const c of [...cast].sort((a, b) => a.P[2] - b.P[2])) { who = c; bx0 = by0 = 1e9; bx1 = by1 = -1; paint(c); settle(c); }
  }
  // Somewhere new to go: any depth, clear of the text, and away from where the others are heading.
  function pick(c, kind) {
    const small = W < 760; let best = -1e9, goal = null;
    const alone = !cast.some(o => o !== c && !o.mum && !o.lost && zoom((o.goal || o.P)[2]) > .75);   // someone always stays close enough to see well
    for (let m = 0; m < 7; m++) {
      const t = Math.random() * (alone ? .6 : 1), p = t < .22 ? rand(1.2, 1.55) : t < .62 ? rand(.65, 1.15) : rand(kind.far, .62), close = p > 1.15;
      let x = small ? rand(.2, .8) : close ? rand(-.06, 1.06) : rand(.06, .94), y = close ? (Math.random() < .72 ? rand(.68, .88) : rand(.08, .2)) : rand(.1, .88);
      const margin = (W - COLUMN) / 2 / W;                                 // on wide screens most of the action is beside the column
      if (margin > .12 && Math.random() < .75) x = Math.random() < .5 ? rand(.02, margin) : rand(1 - margin, .98);
      const z = cam.f * (1 - 1 / p), g = [(x * W - cam.cx) / p, (cam.cy - y * H) / p, z], to = unit(mix(g, c.P, -1));
      let room = 1.2; for (const o of cast) if (o !== c && !o.mum) { const q = o.goal || o.P, e = zoom(q[2]); room = Math.min(room, Math.hypot((cam.cx + q[0] * e) / W - x, (cam.cy - q[1] * e) / H - y, Math.log(e / p) * .5)); }
      const score = room + .3 * dot(to, c.F || [1, 0, 0]) + rand(0, .35);
      if (score > best) { best = score; goal = g; }
    }
    c.goal = goal; c.until = time + rand(14, 34);
  }
  function roam(kind) {
    const pace = PACE, turnAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
    for (const c of cast) {
      const hurry = 1 + energy * .8 + c.glow * .7, dt = STEP * pace * hurry;
      // effort comes and goes: a burst of strokes, then a long coast
      if (time > c.shift) { c.effortTo = Math.random() < kind.coast ? rand(.12, .35) : rand(.7, 1.4); c.rollTo = Math.random() < .4 ? rand(-1, 1) * kind.sway : 0; c.shift = time + rand(3.5, 12); }
      c.effort += (c.effortTo - c.effort) * STEP * .7;
      const was = beat(c.ph); c.ph += STEP * kind.beat * c.tempo * (.35 + .65 * c.effort) * Math.sqrt(pace) * hurry;
      let v = c.speed * (.5 + .5 * c.effort);
      if (kind.jets) { c.surge = c.surge * (1 - .9 * STEP) + Math.max(0, beat(c.ph) - was) * 1.5; v *= .35 + c.surge; }
      if (c.mum) {                                                        // a calf keeps to its mother's flank
        const m = c.mum; c.goal = mix(mix(mix(m.P, m.R, c.flank * m.size * .32), m.U, m.size * .07 * Math.sin(time * .19 + c.seed)), m.F, m.size * (.3 + .22 * Math.sin(time * .13 + c.seed * 2)));
        v = c.speed * clamp(.55 + dot(mix(c.goal, c.P, -1), m.F) / m.size * 1.5, .4, 1.9); c.goal = mix(c.goal, m.F, m.size * .5);
      } else {
        const slack = W < 760 ? 0 : .12, lost = c.sx < -W * slack || c.sx > W * (1 + slack) || c.sy < -H * slack || c.sy > H * (1 + slack);
        const left = Math.hypot(...mix(c.goal || c.P, c.P, -1));
        if (!c.goal || left < Math.max(c.size * .5, c.speed / kind.turn) || time > c.until || (lost && !c.lost)) pick(c, kind);
        c.lost = lost;
      }
      let to = unit(mix(c.goal, c.P, -1));
      for (const o of cast) if (o !== c && o !== c.mum && o.mum !== c) { const d = mix(c.P, o.P, -1), l = Math.hypot(...d) || 1, near = (c.size + o.size) * kind.space; if (l < near) to = mix(to, d, 1.6 * (1 - l / near) / l); }
      const mx = c.sx - mouse.x, my = c.sy - mouse.y, md = Math.hypot(mx, my) || 1, reach = c.size * c.p * .55;
      c.glow = Math.max(c.glow * .985, md < reach ? 1 - md / reach : 0);
      if (md < reach) to = mix(to, [mx / md, -my / md, -.4], 1.4 * (1 - md / reach));
      if (c.p > 1.3) to[2] -= (c.p - 1.3) * 5;                            // close enough: turn away, and the current helps
      const ct = Math.cos(c.tilt), st = Math.sin(c.tilt), rise = to[1] * ct + to[2] * st, toward = -to[1] * st + to[2] * ct, run = Math.hypot(to[0], toward);
      const meander = .3 * Math.sin(time * .21 * c.tempo + c.seed) + .2 * Math.sin(time * .083 + c.seed * 3);
      const yaw = turnAngle(Math.atan2(toward, to[0]) + meander - c.yaw), pitch = clamp(Math.atan2(rise, run) + meander * .3, -kind.climb, kind.climb) - c.pitch;
      c.yr += (clamp(yaw * .7, -kind.turn, kind.turn) - c.yr) * STEP * 1.3; c.pr += (clamp(pitch * .6, -kind.turn * .6, kind.turn * .6) - c.pr) * STEP * 1.3;
      c.yaw += c.yr * dt; c.pitch += c.pr * dt;
      if (time > c.flipAt) { c.flip = 1; c.flipDir = Math.random() < .5 ? -1 : 1; c.flipAt = time + rand(22, 70); }
      if (c.flip > 0) c.flip = Math.max(0, c.flip - dt / 3.4);
      c.bank += (c.lean * c.yr / kind.turn * kind.bank + c.rollTo - c.bank) * STEP * .9;
      c.roll = c.bank + c.flipDir * TAU * smooth(0, 1, c.flip);
      c.P = mix(c.P, c.F, v * dt); c.P[2] -= Math.max(0, c.p - 1.45) * c.speed * dt * 4;
      pose3(c);
      const tone = COLORS[c.i % 5]; for (let k = 0; k < 3; k++) c.c[k] += (tone[k] - c.c[k]) * .025;
    }
  }
  // Every visit starts somewhere different: one animal close and side-on, the rest scattered through the depths.
  function gatherCast(kind) {
    setCamera(); cast = [];
    const list = kind.cast(W < 760), left = Math.random() < .5, bins = [.16, .84, .3, .72].sort(() => Math.random() - .5);
    list.forEach((o, i) => {
      const c = { i: o.hue ?? i, size: body() * o.size * rand(.92, 1.08), speed: body() / 1440 * kind.speed * rand(.85, 1.2), tilt: kind.tilt + rand(-.08, .08), tempo: rand(.8, 1.25) * (o.tempo || 1), seed: rand(0, 50), ph: rand(0, 1),
        yaw: i ? rand(0, TAU) : (left ? Math.PI : 0) + rand(-.35, .35), pitch: rand(-.12, .12), yr: 0, pr: 0, roll: 0, bank: 0, rollTo: 0, flip: 0, flipDir: 1, flipAt: kind.flips ? time + rand(8, 50) : Infinity,
        effort: 1, effortTo: 1, shift: time + rand(1, 7), surge: .4, glow: 0, until: 0, flank: Math.random() < .5 ? -1 : 1, goal: null, lost: false };
      c.c = [...COLORS[c.i % 5]];
      const p = i ? [rand(.62, .82), rand(kind.far, .5), rand(.5, .75), rand(kind.far, .45)][(i - 1) % 4] : rand(1.02, 1.22), high = i % 2;
      const x = i ? bins[(i - 1) % 4] + rand(-.07, .07) : W - COLUMN > 500 ? (left ? .8 : .2) + rand(-.04, .04) : .5 + rand(-.12, .12), y = i ? (high ? rand(.12, .27) : rand(.3, .75)) : rand(.6, .78);
      c.P = [(x * W - cam.cx) / p, (cam.cy - y * H) / p, cam.f * (1 - 1 / p)];
      pose3(c); cast.push(c);
      if (o.calf) { const m = c.mum = cast[0]; c.flank = m.R[2] > 0 ? -1 : 1; c.P = mix(mix(m.P, m.R, c.flank * m.size * .34), m.F, m.size * .3); c.yaw = m.yaw + rand(-.15, .15); c.speed = m.speed; pose3(c); }
    });
  }
  function rescale(old, kind) {
    if ((W < 760) !== (old[0] < 760)) return gatherCast(kind);
    const f = cam.f; setCamera(); const k = cam.f / f;
    for (const c of cast) { c.size *= k; c.speed *= k; c.P = [c.P[0] * W / old[0], c.P[1] * H / old[1], c.P[2] * k]; c.goal = null; c.lost = false; pose3(c); }
  }

  /* ---- sperm whale: a third of it is head ---- */
  const W_TOP = profile([[0, 0], [.004, .05], [.02, .078], [.07, .092], [.16, .098], [.3, .1], [.42, .1], [.54, .09], [.61, .083], [.65, .092], [.7, .072], [.75, .064], [.78, .054], [.86, .036], [.94, .021], [1, .012]]);
  const W_LOW = profile([[0, 0], [.004, .028], [.02, .044], [.07, .05], [.2, .055], [.27, .078], [.36, .1], [.46, .102], [.56, .088], [.68, .062], [.8, .04], [.92, .022], [1, .011]]);
  const W_WIDE = profile([[0, 0], [.004, .034], [.02, .052], [.07, .062], [.18, .068], [.3, .078], [.42, .084], [.54, .072], [.66, .05], [.8, .029], [.92, .015], [1, .008]]);
  function paintWhale(c) {
    const L = c.size, ph = c.ph * TAU, stroke = .3 + .7 * Math.min(1.25, c.effort), wave = s => L * (.004 + .06 * s ** 2.4) * stroke * Math.sin(ph - s * 2.9), ahead = s => (.44 - s) * L;
    const slope = -(wave(1) - wave(.9)) / (.1 * L), gape = .05 + .035 * Math.sin(time * .3 + c.i) + .28 * Math.min(1, energy);
    mesh(92, 38, true, (u, v) => {
      const s = u * u * .35 + u * .65, a = v * TAU, q = Math.cos(a), w = Math.sin(a), e = lerp(.72, 1, smooth(.22, .5, s));
      put(ahead(s), wave(s) + Math.sign(q) * Math.abs(q) ** e * (q > 0 ? W_TOP(s) : W_LOW(s)) * L, Math.sign(w) * Math.abs(w) ** e * W_WIDE(s) * L);
    }, (u, v, l) => {
      const s = u * u * .35 + u * .65, q = Math.cos(v * TAU), side = Math.abs(Math.sin(v * TAU));
      // prune-like skin behind the head, squid scars on it
      const prune = smooth(.32, .44, s) * smooth(.98, .8, s) * (.5 + .5 * Math.sin(v * 118 + 2.2 * Math.sin(s * 34 + v * 9)));
      const scar = s > .02 && s < .3 ? smooth(.965, .995, Math.sin(s * 61 + v * 83 + c.i) * Math.sin(s * 23 - v * 37 + c.i * 3) + .16) : 0;
      const eye = Math.hypot((s - .262) * 1.0, (q + .42) * .085) , lip = smooth(-.72, -.9, q) * smooth(.29, .24, s) * smooth(.03, .06, s);
      pale = clamp(l.net * .55 + scar * .6 + lip * .5, 0, 1);
      const crease = s > .06 && s < .285 ? smooth(.1, .02, Math.abs(q + .74 - s * .5)) : 0;         // mouth line
      let t = .06 + .72 * l.diff ** 1.7 + .34 * l.rim + 1.5 * l.net + scar * .45 + lip * .32;
      t *= (1 - .55 * prune * (1 - l.net * .5)) * (1 - .8 * crease);
      if (side > .8 && eye < .014) { t = eye < .007 ? .04 : t + .5; pale = .7; }
      return t;
    });
    // narrow lower jaw, hinged under the eye
    tube(16, f => { const s = lerp(.27, .07, f); return [ahead(s), wave(s) - L * (.058 + (1 - f) * .012 + f * gape * .2), 0]; }, f => L * lerp(.024, .0105, Math.sqrt(f)), (u, v, l) => { pale = .6; return .3 + .7 * l.diff + .4 * l.rim; });
    for (const side of [-1, 1]) {
      const row = .25 + .16 * Math.sin(ph * .5 + side * .4);
      mesh(12, 9, false, (f, t) => { const w = .028 * Math.sqrt(1 - f ** 5) * (.75 + .35 * f), out = f * .1; put(ahead(.335) - L * (f * .05 + (t - .5) * 2 * w), -L * (.062 + out * row * 1.6), side * L * (.066 + out * .8)); },
        (f, t, l) => .07 + .42 * l.diff ** 1.5 + .3 * l.rim + .5 * l.net);
      // flukes: broad triangles with a notch between, tips trailing the stroke
      mesh(18, 10, false, (f, t) => {
        const lead = .925 + .1 * f ** 1.25, trail = 1.0 + .032 * smooth(0, .3, f) - .004 * f, s = lerp(lead, Math.max(lead, trail), t);
        put(ahead(s), wave(1) - slope * 1.35 * (s - .97) * L - L * .034 * stroke * f * f * Math.cos(ph - 2.9), side * L * .152 * f);
      }, (f, t, l) => { pale = l.net * .5; return .1 + .7 * l.diff ** 1.4 + .3 * l.rim + 1.1 * l.net + .3 * smooth(.75, 1, t); });
    }
  }

  /* ---- manta ray ---- */
  const M_LEAD = profile([[0, .43], [.13, .42], [.22, .33], [.4, .22], [.65, .06], [.85, -.12], [1, -.36]]);
  const M_TRAIL = profile([[0, -.56], [.08, -.5], [.2, -.36], [.4, -.24], [.65, -.21], [.85, -.27], [1, -.37]]);
  function paintManta(c) {
    const B = c.size, ph = c.ph * TAU, work = clamp(.18 + .8 * c.effort, 0, 1.15), flap = a => B * (.46 * work * a ** 1.65 * Math.sin(ph - a * 1.15) + (.05 + .16 * (1 - Math.min(1, work))) * a - .035 * work * Math.sin(ph - .3));
    const reach = 1 - .1 * work * Math.sin(ph) ** 2;
    const sheet = (face, tone) => mesh(58, 20, false, (u, t) => {
      const x = u * 2 - 1, a = Math.abs(x), body = .125 * (1 - a) ** 1.5 + .012 * (1 - a), curve = Math.sin(Math.PI * t ** .72) ** .75;
      put(lerp(M_LEAD(a), M_TRAIL(a), t) * B, flap(a) + face * body * curve * B * (face > 0 ? 1 : .65), x * reach * B);
    }, tone);
    sheet(1, (u, t, l) => {
      const a = Math.abs(u * 2 - 1), patch = smooth(.09, .15, a) * smooth(.52, .3, a) * smooth(.1, .17, t) * smooth(.5 - a * .4, .36 - a * .4, t);
      pale = clamp(patch * .8 + l.net * .5, 0, 1);
      const edge = smooth(.1, .02, t) * smooth(.12, .3, a) + smooth(.93, 1, t) * smooth(.05, .3, a);
      return .04 + .3 * l.diff ** 1.6 + .35 * l.rim + 1.1 * l.net + patch * 1.15 + .4 * edge;
    });
    sheet(-1, (u, t, l) => {
      const a = Math.abs(u * 2 - 1), gill = a > .07 && a < .22 && t > .2 && t < .55 && Math.round(t * 19) % 2, spot = t > .5 && a < .4 && hash(Math.round(u * 28), Math.round(t * 12) + c.i * 7) > .72;
      pale = .6; return gill || spot ? .03 : .5 + .3 * l.diff + .35 * l.rim - .42 * smooth(.45, .95, a) - .15 * t;
    });
    for (const side of [-1, 1]) {
      mesh(11, 5, false, (f, t) => put(B * (.37 + .27 * f), B * (-.04 * f - .1 * f * f + (t - .5) * .1 * (1 - .4 * f)), side * B * (.165 - .06 * f * f + .03 * Math.sin(ph * .5 + f * 2 + c.seed) + (t - .5) * .05)), (f, t, l) => { pale = .4; return .32 + .55 * l.diff + .4 * l.rim; });
    }
    tube(26, f => [B * (-.5 - .85 * f), B * .05 * f * Math.sin(ph - 1 - f * 4), B * .06 * f * Math.sin(time * .7 - f * 3.5 + c.i)], f => B * .017 * (1 - f), (u, v, l) => .3 * (1 - .5 * u) + .4 * l.diff);
  }

  /* ---- giant squid: jets along mantle first, colour rippling over the skin ---- */
  const Q_BODY = profile([[0, .004], [.04, .035], [.15, .078], [.35, .128], [.6, .155], [.85, .15], [.95, .14], [1, .1]]);
  function paintSquid(c) {
    const M = c.size, grip = beat(c.ph), ph = c.ph * TAU, back = .06 * M * grip;
    const skin = (d, v) => .5 + .5 * Math.sin(d * 9 + time * 2.6 + Math.sin(v * TAU * 2 + time * .7)), flash = Math.min(1, energy);
    mesh(46, 26, true, (u, v) => { const r = Q_BODY(u) * (1 - .17 * grip * smooth(.2, .8, u)) * M, a = v * TAU; put(M * (1 - u), Math.cos(a) * r, Math.sin(a) * r); }, (u, v, l) => {
      const k = skin(u, v), speck = hash(Math.round(u * 45), Math.round(v * 26)) > .8 ? .22 : 0;
      pale = clamp(l.rim * .4 + k * k * .3 + flash * .5, 0, 1);
      return .05 + .45 * l.diff ** 1.6 + .4 * l.rim + .7 * l.net + (.6 * k ** 3 + speck + flash * .35) * (.3 + .8 * l.diff);
    });
    for (const side of [-1, 1]) mesh(16, 9, false, (t, f) => {
      const w = .17 * Math.sin(Math.PI * t ** .72) * f;                    // an arrowhead, rippling
      put(M * (1.02 - t * .4 - f * .06), M * .045 * f * f * Math.sin(t * 6 - ph * 2), side * M * (Q_BODY(t * .4) * .8 + w));
    }, (t, f, l) => { pale = .2; return .16 + .45 * l.diff + .28 * l.rim + .3 * f * skin(t * .4, f); });
    mesh(12, 16, true, (u, v) => { const r = M * (.085 + .035 * Math.sin(u * Math.PI)), a = v * TAU; put(M * (.04 - .28 * u) , Math.cos(a) * r * .9, Math.sin(a) * r); }, (u, v, l) => .14 + .5 * l.diff + .4 * l.rim);
    for (const side of [-1, 1]) {                                          // eyes the size of dinner plates
      ball(-.1 * M, .012 * M, side * .105 * M, .05 * M, (u, v, l) => { pale = 1; return .75 + .5 * l.diff; });
      ball(-.1 * M, .014 * M, side * .137 * M, .029 * M, () => .02);
    }
    const limb = (a, len, thick, sway, club) => {
      const cu = Math.cos(a), cr = Math.sin(a), at0 = -.22 * M;
      tube(club ? 40 : 26, f => {
        const open = M * (.05 + (.2 - .15 * grip) * Math.sin(f * 2.2) * (club ? .55 : 1)), s = M * sway * f ** 1.35;
        const p = f * 5.2 - time * 1.35 + a * 1.7 + c.i, q = f * 4.1 - time * 1.05 + a * 2.9;
        return [at0 - f * len * M - back * f, cu * open + s * Math.sin(p), cr * open + s * Math.cos(q)];
      }, f => M * (thick * (1 - f) ** .75 + .003 + (club ? .021 * smooth(.8, .88, f) * smooth(1, .95, f) : 0)), (f, v, l) => {
        const cups = Math.sin(f * 90) > 0 && v > .3 && v < .7; pale = cups ? .7 : .15;
        return (.16 + .5 * l.diff + .3 * l.rim + (cups ? .22 : 0) + .24 * skin(1.3 + f, a) ** 2) * (1 - .35 * f);
      });
    };
    for (let i = 0; i < 8; i++) limb((i + .5) / 8 * TAU, .82 + .16 * Math.sin(i * 2.4), .036, .085, false);
    limb(1.35, 1.75, .013, .13, true); limb(-1.35, 1.6, .013, .13, true);
  }

  /* ---- the cast of each scene ---- */
  const roaming = (kind, paint) => ({
    enter() { gatherCast(kind); }, resize(old) { rescale(old, kind); }, step() { roam(kind); }, draw() { setCamera(); drawCast(paint); },
    wave() { if (kind.flips) for (const c of cast) if (Math.random() < .75) c.flipAt = time + rand(0, 1.1); },
  });
  // speed in pixels a second; turn in radians a second; far is the smallest scale they shrink to; tilt is how far we look down on them
  const SCENES = {
    jelly: { enter: gather, leave() { jellies = []; }, resize: herd, step: drift, draw() { for (const j of jellies) { drawStrands(j); drawBell(j); } } },
    whale: roaming({ speed: 58, turn: .17, climb: .55, tilt: .42, beat: .2, bank: .4, sway: .45, coast: .35, space: .55, far: .36,
      cast: small => small ? [{ size: .42 }, { size: .38, hue: 3 }, { size: .18, hue: 2, calf: true, tempo: 1.6 }, { size: .32, hue: 1 }] : [{ size: .4 }, { size: .37, hue: 3 }, { size: .17, hue: 2, calf: true, tempo: 1.7 }, { size: .34, hue: 1 }] }, paintWhale),
    manta: roaming({ speed: 66, turn: .4, climb: .6, tilt: .66, beat: .27, bank: .65, sway: .4, coast: .45, space: 1.3, far: .4, flips: true,
      cast: small => small ? [{ size: .2 }, { size: .17, hue: 3 }, { size: .16, hue: 1 }] : [{ size: .15 }, { size: .14, hue: 3 }, { size: .12, hue: 1 }, { size: .15, hue: 4 }, { size: .11, hue: 2 }] }, paintManta),
    squid: roaming({ speed: 84, turn: .3, climb: .6, tilt: .4, beat: .36, bank: .3, sway: .8, coast: .4, space: 1.1, far: .4, jets: true,
      cast: small => small ? [{ size: .17 }, { size: .15, hue: 3 }, { size: .13, hue: 1 }] : [{ size: .165 }, { size: .15, hue: 3 }, { size: .13, hue: 1 }] }, paintSquid),
  };
  let first = 'whale', scene = null, next = null, veil = 1;
  function enter(name) { if (scene && SCENES[scene].leave) SCENES[scene].leave(); scene = name; next = null; mouse.x = mouse.y = -9999; SCENES[name].enter(); }

  /* ---- density to characters ---- */
  function render() {
    if (!dens) return;
    if (scrollY !== scrolled) measure();
    dens.fill(0); red.fill(0); grn.fill(0); blu.fill(0);
    SCENES[scene].draw();
    const B = bgPix.data, F = fgPix.data; B.fill(0); F.fill(0);
    ink.globalCompositeOperation = 'source-over'; ink.clearRect(0, 0, inkCv.width, inkCv.height);
    const gw = atlas.width / GLYPHS.length, gh = atlas.height, slow = Math.floor(time * 1.4);
    const glyph = (g, c, r) => ink.drawImage(atlas, g * gw, 0, gw, gh, c * CW * dpr, r * CH * dpr, gw, gh);
    for (const s of specks) for (let m = 0; m < s.n; m++) {
      const c = Math.floor(s.x / CW) + m * 2, r = Math.floor(s.y / CH), k = r * cols + c;
      if (c < 0 || c >= cols || r < 0 || r >= rows || dens[k] > .03 || hushed[k] < 1) continue;
      F.set([204, 199, 180, 26 + s.s * 9], k * 4); glyph(s.n > 1 || s.s < 5 ? DASH : 0, c, r);
    }
    for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < cols; c++, k++) {
      const d = dens[k]; if (d < .03) continue;
      const v = (1 - Math.exp(-d * 1.15)) * hushed[k] * veil; if (v < .035) continue;
      const o = k * 4, hot = v > .8, n = hash(c + (hash(c, r) > .9 ? slow : 0), r);
      const white = hot ? .5 + (v - .8) : .06 + v * .5, dim = .5 + v * .62;
      for (let i = 0; i < 3; i++) {
        const base = (i ? i > 1 ? blu : grn : red)[k] / d, tint = base + (255 - base) * white;
        if (hot) { B[o + i] = tint * .9; F[o + i] = 5 + i * 5; } else { B[o + i] = base; F[o + i] = Math.min(255, tint * dim); }
      }
      B[o + 3] = hot ? 238 : 16 + v * 96; F[o + 3] = 255;
      glyph(clamp(Math.floor(v * 1.08 * RAMP.length + n * 2.4 - 1.2), 0, RAMP.length - 1), c, r);
    }
    bgx.putImageData(bgPix, 0, 0); fgx.putImageData(fgPix, 0, 0);
    const fullW = cols * CW * dpr, fullH = rows * CH * dpr;
    ink.imageSmoothingEnabled = ctx.imageSmoothingEnabled = false;
    ink.globalCompositeOperation = 'source-in'; ink.drawImage(fgCv, 0, 0, fullW, fullH);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bgCv, 0, 0, fullW, fullH);
    ctx.globalCompositeOperation = 'destination-out';                 // thin gaps between cells
    for (let c = 0; c <= cols; c++) ctx.fillRect(c * CW * dpr, 0, dpr, canvas.height);
    for (let r = 0; r <= rows; r++) ctx.fillRect(0, r * CH * dpr, canvas.width, dpr);
    ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(inkCv, 0, 0);
  }

  let last = 0, debt = 0, lastDraw = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    debt += Math.min(.1, (now - last) / 1000); last = now;
    while (debt >= STEP) { step(); debt -= STEP; }
    if (now - lastDraw > 30) { lastDraw = now; render(); }              // ~30 fps suits the character grid
  }
  addEventListener('resize', resize);
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; });
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') mouse.x = mouse.y = -9999; });
  addEventListener('scroll', () => { if (!raf) render(); }, { passive: true });

  return {
    start(name, fade) { first = name; veil = fade ? 0 : 1; resize(); document.fonts?.ready.then(() => { measure(); if (!raf) render(); }); },
    run(on) { cancelAnimationFrame(raf); raf = 0; if (on) { last = performance.now(); debt = 0; raf = requestAnimationFrame(frame); } else { if (next) enter(next); veil = 1; render(); } },
    show(name) { if (raf) next = name === scene ? null : name; else if (name !== scene) { veil = 1; enter(name); render(); } },
    stir(n) { energy = Math.min(1, energy + n); if (raf && SCENES[scene].wave && Math.random() < .3) SCENES[scene].wave(); },
  };
})();

/* ---------- controls ---------- */
const names = Object.keys(ANIMALS), asked = location.hash.slice(1);
// a different animal each visit, unless the address names one (for example #manta)
let animal = names.includes(asked) ? asked : names.filter(n => n !== store.get('last'))[Math.floor(Math.random() * (names.length - (names.includes(store.get('last')) ? 1 : 0)))];
let started = false, moving = store.get('moving') ? store.get('moving') === 'yes' : !matchMedia('(prefers-reduced-motion: reduce)').matches;
const swap = document.getElementById('sea-next'), pause = document.getElementById('sea-pause');
function label() {
  const next = names[(names.indexOf(animal) + 1) % names.length];
  swap.setAttribute('aria-label', `Swap animal: showing ${ANIMALS[animal]}, next ${ANIMALS[next]}`);
  pause.textContent = moving ? 'pause' : 'play'; pause.setAttribute('aria-label', moving ? 'Pause background animation' : 'Play background animation');
  store.set('last', animal);
}
swap.onclick = () => { animal = names[(names.indexOf(animal) + 1) % names.length]; label(); if (started) Sea.show(animal); };
pause.onclick = () => { moving = !moving; store.set('moving', moving ? 'yes' : 'no'); label(); if (started) Sea.run(moving); };
for (const a of document.querySelectorAll('.project')) a.addEventListener('pointerenter', () => Sea.stir(.35));

document.getElementById('sea-controls').hidden = false;
label();
// let the page itself appear first, then fade the animals in
requestAnimationFrame(() => setTimeout(() => { Sea.start(animal, moving); Sea.run(moving); started = true; }));
})();
