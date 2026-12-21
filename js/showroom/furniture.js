// js/showroom/furniture.js
//
// The things the house is lived in with (2026-12-21): curved sofas, barrel
// chairs, an oval table, beds and baths, lamps, plants. Pure data like
// house-model.js, which places them: every piece is modelled in its own
// frame -- standing on y = 0 round its own middle, its front towards +z --
// and then turned and set down (`turns`). Part kinds added to the house's own:
//   form    { at, w, d, corner | round (pebble), profile:[[inset,y],...] }   an outline carried up a profile
//   sweep   { path, radius | w,h,corner, smooth?, closed?, cap?, taper? }    a tube or a soft bar along a path
//   pillow  { at, size:[w,thickness,d], seed }                               lying flat, face up
//   cover   { at, w, d, drop, folds, seed }                                  a cloth over a bed, hanging in folds
//   drape   { from:[x,z], to:[x,z], y0, y1, folds, depth }                   a curtain
//   flute   { plane:'x'|'z', at, normal, a, b, pitch, depth }                half-round ribs on a wall
//   leaves  { at, size:[rx,ry,rz], count, leaf, seed }  blades { at, size:[x,z], count, height, seed }
// Any part may carry `turns`: [{ pitch, roll, yaw, move }], done in order,
// each round the origin (x, then z, then y) and then moved.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.HouseFurniture = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {

  function turnPoint(p, t) {
    let [x, y, z] = p;
    if (t.pitch) { const c = Math.cos(t.pitch), s = Math.sin(t.pitch); [y, z] = [y * c - z * s, y * s + z * c]; }
    if (t.roll) { const c = Math.cos(t.roll), s = Math.sin(t.roll); [x, y] = [x * c - y * s, x * s + y * c]; }
    if (t.yaw) { const c = Math.cos(t.yaw), s = Math.sin(t.yaw); [x, z] = [x * c + z * s, -x * s + z * c]; }
    const m = t.move;
    return m ? [x + m[0], y + m[1], z + m[2]] : [x, y, z];
  }

  // Bounds of the new kinds in their own frame (house-model.js adds the turns).
  function softBounds(p) {
    if (p.kind === 'form') {
      const hs = p.profile.map(q => q[1]), k = 1 + (p.pebble || 0), out = Math.max(0, -Math.min(...p.profile.map(q => q[0])));
      return { min: [p.at[0] - p.w / 2 * k - out, p.at[1] + Math.min(...hs), p.at[2] - p.d / 2 * k - out], max: [p.at[0] + p.w / 2 * k + out, p.at[1] + Math.max(...hs), p.at[2] + p.d / 2 * k + out] };
    }
    if (p.kind === 'sweep') {
      const rx = p.radius || p.w / 2, ry = p.radius || p.h / 2, ax = i => p.path.map(q => q[i]);
      return { min: [Math.min(...ax(0)) - rx, Math.min(...ax(1)) - ry, Math.min(...ax(2)) - rx], max: [Math.max(...ax(0)) + rx, Math.max(...ax(1)) + ry, Math.max(...ax(2)) + rx] };
    }
    if (p.kind === 'pillow') return { min: [p.at[0] - p.size[0] / 2, p.at[1], p.at[2] - p.size[2] / 2], max: [p.at[0] + p.size[0] / 2, p.at[1] + p.size[1], p.at[2] + p.size[2] / 2] };
    if (p.kind === 'cover') return { min: [p.at[0] - p.w / 2 - 0.06, p.at[1] - p.drop, p.at[2] - p.d / 2], max: [p.at[0] + p.w / 2 + 0.06, p.at[1] + 0.03, p.at[2] + p.d / 2 + 0.06] };
    if (p.kind === 'drape') return { min: [Math.min(p.from[0], p.to[0]) - p.depth, p.y0, Math.min(p.from[1], p.to[1]) - p.depth], max: [Math.max(p.from[0], p.to[0]) + p.depth, p.y1, Math.max(p.from[1], p.to[1]) + p.depth] };
    if (p.kind === 'flute') {
      const n = [p.at, p.at + p.normal * p.depth].sort((a, b) => a - b);
      return p.plane === 'z' ? { min: [p.a[0], p.b[0], n[0]], max: [p.a[1], p.b[1], n[1]] } : { min: [n[0], p.b[0], p.a[0]], max: [n[1], p.b[1], p.a[1]] };
    }
    if (p.kind === 'leaves') return { min: [0, 1, 2].map(i => p.at[i] - p.size[i]), max: [0, 1, 2].map(i => p.at[i] + p.size[i]) };
    if (p.kind === 'blades') { const r = p.height * 0.3; return { min: [p.at[0] - p.size[0] / 2 - r, p.at[1], p.at[2] - p.size[1] / 2 - r], max: [p.at[0] + p.size[0] / 2 + r, p.at[1] + p.height, p.at[2] + p.size[1] / 2 + r] }; }
    return null;
  }

  function turnBounds(b, turns) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 8; k++) {
      let p = [k & 1 ? b.max[0] : b.min[0], k & 2 ? b.max[1] : b.min[1], k & 4 ? b.max[2] : b.min[2]];
      turns.forEach(t => { p = turnPoint(p, t); });
      for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
    }
    return { min, max };
  }

  // A cushion's profile: h high, every edge rounded by r, its top swelling by `crown`.
  function padProfile(half, h, r, crown) {
    const out = [[half, 0]], n = r < 0.015 ? 2 : r < 0.05 ? 3 : 5;
    r = Math.min(r, h / 2, half * 0.9);
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI / 2; out.push([r * (1 - Math.sin(t)), r * (1 - Math.cos(t))]); }
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI / 2; out.push([r * (1 - Math.cos(t)), h - r + r * Math.sin(t)]); }
    const rings = crown ? 4 : 1;
    for (let i = 1; i <= rings; i++) { const k = i / rings; out.push([r + (half - r) * k, h + (crown || 0) * (1 - (1 - k) * (1 - k))]); }
    return out;
  }

  // Points on an arc round (0, zc) in plan: angle 0 is the back (-z), positive towards +x.
  const arc = (R, a0, a1, n, zc = 0, y = () => 0) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [Math.sin(a) * R, y(a), zc - Math.cos(a) * R]; });

  function createKit(parts) {
    let ctx = { group: 'site', turns: [], piece: null, object: null };
    const add = part => {
      const own = part.turns || [];
      const turns = own.concat(ctx.turns);
      parts.push(Object.assign(part, { group: ctx.group }, turns.length ? { turns } : null, ctx.piece ? { piece: ctx.piece } : null, ctx.object ? { object: ctx.object } : null));
    };
    const K = {
      // A piece: whatever `make` adds stands at `at`, turned by `yaw` (its front towards +z at 0, +x at a quarter turn).
      put(group, at, yaw, make, object) {
        const before = ctx;
        ctx = { group, turns: [{ yaw, move: at }].concat(before.turns), piece: turnPoint([0, 0, 0], { yaw, move: at }), object: object || null };
        before.turns.forEach(t => { ctx.piece = turnPoint(ctx.piece, t); });
        if (at.every(v => v === 0)) ctx.piece = null;   // built where it stands: not a piece of furniture, each part goes its own way
        make(K);
        ctx = before;
      },
      rbox: (min, max, radius, mat, turns) => add({ kind: 'rbox', min, max, radius: Math.min(radius, ...[0, 1, 2].map(i => (max[i] - min[i]) / 2)), mat, turns }),
      lathe: (at, profile, mat, segments = 40) => add({ kind: 'lathe', base: at, profile, mat, segments }),
      form: (at, shape, profile, mat, turns) => add(Object.assign({ kind: 'form', at, profile, mat, turns }, shape)),
      pad: (at, shape, h, r, crown, mat, turns) => add(Object.assign({ kind: 'form', at, profile: padProfile(Math.min(shape.w, shape.d) / 2, h, r, crown), mat, turns }, shape)),
      tube: (path, radius, mat, o) => add(Object.assign({ kind: 'sweep', path, radius, mat, cap: radius }, o)),
      bar: (path, w, h, corner, mat, o) => add(Object.assign({ kind: 'sweep', path, w, h, corner, mat, cap: Math.min(w, h) / 2 }, o)),
      pillow: (at, size, mat, turns, seed = 0) => add({ kind: 'pillow', at: [0, 0, 0], size, mat, seed, turns: (turns || []).concat([{ move: at }]) }),
      cover: (at, o, mat) => add(Object.assign({ kind: 'cover', at, mat }, o)),
      drape: (from, to, y0, y1, folds, depth, mat, seed) => add({ kind: 'drape', from, to, y0, y1, folds, depth, mat, seed }),
      flute: (o, mat) => add(Object.assign({ kind: 'flute', mat }, o)),
      leaves: (at, size, count, leaf, mat, seed) => add({ kind: 'leaves', at, size, count, leaf, mat, seed }),
      blades: (at, size, count, height, mat, seed) => add({ kind: 'blades', at, size, count, height, mat, seed }),
    };
    const round = (w, d = w, extra) => Object.assign({ w, d, round: true }, extra);
    const rect = (w, d, corner) => ({ w, d, corner });

    // ---- small things --------------------------------------------------------------
    // Vases, turned: tall, round, bottle.
    K.vase = (at, h, w, mat = 'ceramic', shape = 'tall') => {
      const S = {
        tall: [[0, 0], [0.5, 0], [0.62, 0.03], [0.95, 0.3], [1, 0.48], [0.8, 0.74], [0.42, 0.9], [0.4, 0.97], [0.47, 1], [0.38, 1], [0.32, 0.9], [0, 0.86]],
        round: [[0, 0], [0.45, 0], [0.7, 0.07], [1, 0.4], [0.94, 0.64], [0.62, 0.88], [0.4, 0.94], [0.42, 1], [0.33, 1], [0.3, 0.9], [0, 0.86]],
        bottle: [[0, 0], [0.8, 0], [0.95, 0.04], [1, 0.3], [0.86, 0.5], [0.4, 0.62], [0.26, 0.74], [0.26, 0.97], [0.34, 1], [0.2, 1], [0.18, 0.9], [0, 0.88]],
      }[shape];
      K.lathe(at, S.map(([r, y]) => [r * w, y * h]), mat, 32);
    };
    K.bowl = (at, r, h, mat = 'ceramic') => K.lathe(at, [[0, 0], [r * 0.4, 0], [r * 0.46, h * 0.06], [r * 0.86, h * 0.55], [r, h], [r * 0.96, h * 1.01], [r * 0.8, h * 0.58], [r * 0.4, h * 0.16], [0, h * 0.12]], mat, 40);
    // Dry branches out of a vase.
    K.branches = (at, h, seed, mat = 'twig', leaf) => {
      for (let k = 0; k < 6; k++) {
        const a = seed + k * 1.13, l = h * (0.7 + ((k * 37) % 10) / 28), r = l * (0.22 + (k % 3) * 0.09), c = Math.cos(a), s = Math.sin(a);
        const tip = [at[0] + c * r, at[1] + l, at[2] + s * r];
        K.tube([at, [at[0] + c * r * 0.3, at[1] + l * 0.55, at[2] + s * r * 0.3], tip], 0.005, mat, { smooth: 8, taper: 0.4 });
        [0.5, 0.72].forEach((t, i) => {
          const b = [at[0] + c * r * t * 0.8, at[1] + l * t, at[2] + s * r * t * 0.8], g = a + (i ? 1 : -1.1);
          K.tube([b, [b[0] + Math.cos(g) * 0.09, b[1] + l * 0.17, b[2] + Math.sin(g) * 0.09]], 0.0035, mat, { taper: 0.4 });
        });
        if (leaf) K.leaves([tip[0], tip[1] - l * 0.12, tip[2]], [0.09, l * 0.2, 0.09], 16, 0.07, leaf, seed + k);
      }
    };
    K.books = (at, yaw, tones) => K.put(ctx.group, at, yaw, () => {
      let y = 0;
      tones.forEach((mat, i) => { const w = 0.3 - i * 0.03, h = 0.026 + (i % 2) * 0.01; K.rbox([-w / 2, y, -0.12 + i * 0.008], [w / 2, y + h, 0.11 - i * 0.004], 0.003, mat); y += h; });
    });
    K.pot = (at, r, h, mat) => K.lathe(at, [[0, 0], [r * 0.7, 0], [r * 0.76, h * 0.03], [r * 0.96, h * 0.6], [r, h * 0.94], [r * 0.98, h], [r * 0.88, h], [r * 0.86, h * 0.9], [0, h * 0.9]], mat, 44);
    // An olive tree in a pot: a leaning trunk that parts in three, small grey-green leaves.
    K.olive = (h, r, potR, potH, pot, seed) => {
      K.pot([0, 0, 0], potR, potH, pot);
      K.lathe([0, potH * 0.88, 0], [[0, 0], [potR * 0.85, 0], [potR * 0.5, 0.03], [0, 0.045]], 'earth', 24);
      const t0 = [0, potH * 0.88, 0], fork = [0.05 * Math.cos(seed), potH + (h - potH) * 0.4, 0.05 * Math.sin(seed)];
      K.tube([t0, [0.03 * Math.sin(seed), potH + (h - potH) * 0.18, 0.02], fork], 0.022, 'twig', { smooth: 8, taper: 0.75 });
      for (let k = 0; k < 5; k++) {
        const a = seed + k * 1.27, y = h - r * (0.55 + (k % 3) * 0.42), q = r * (0.42 + (k % 2) * 0.2), end = [Math.cos(a) * q, y, Math.sin(a) * q];
        K.tube([fork, [end[0] * 0.45, fork[1] + (y - fork[1]) * 0.6, end[2] * 0.45], end], 0.013, 'twig', { smooth: 6, taper: 0.4 });
        K.leaves(end, [r * 0.62, r * 0.5, r * 0.62], 170, 0.085, 'leaf', seed * 3 + k);
      }
      K.leaves([0, h - r * 0.45, 0], [r * 0.6, r * 0.5, r * 0.6], 170, 0.085, 'leaf', seed * 5);
    };
    // Lamps.
    K.mushroom = (at, s = 1) => {
      K.lathe(at, [[0, 0], [0.07 * s, 0], [0.075 * s, 0.01 * s], [0.03 * s, 0.05 * s], [0.026 * s, 0.24 * s], [0, 0.24 * s]], 'bronze', 32);
      K.lathe([at[0], at[1] + 0.22 * s, at[2]], [[0, 0.004], [0.14 * s, 0], [0.165 * s, 0.015 * s], [0.15 * s, 0.07 * s], [0.09 * s, 0.125 * s], [0, 0.145 * s]], 'shade', 40);
    };
    K.floorLamp = (h = 1.55) => {
      K.lathe([0, 0, 0], [[0, 0], [0.15, 0], [0.155, 0.008], [0.15, 0.022], [0, 0.024]], 'bronze', 40);
      K.tube([[0, 0.02, 0], [0, h - 0.2, 0]], 0.009, 'bronze');
      K.lathe([0, h - 0.28, 0], [[0, 0], [0.17, 0], [0.2, 0.02], [0.19, 0.14], [0.13, 0.24], [0, 0.28]], 'shade', 48);
    };
    // A lamp on a long arc, reaching over a table; `reach` along +z.
    K.arcLamp = (h, reach) => {
      K.pad([0, 0, 0], round(0.38), 0.07, 0.02, 0, 'concrete');
      K.tube([[0, 0.06, 0], [0, h * 0.5, -0.04], [0, h * 0.86, reach * 0.18], [0, h, reach * 0.52], [0, h * 0.93, reach * 0.88], [0, h * 0.84, reach]], 0.013, 'bronze', { smooth: 40 });
      K.lathe([0, h * 0.84 - 0.19, reach], [[0, 0.03], [0.17, 0.015], [0.2, 0], [0.205, 0.006], [0.19, 0.08], [0.12, 0.16], [0.03, 0.2], [0, 0.2]], 'bronze', 48);
      K.lathe([0, h * 0.84 - 0.2, reach], [[0, 0], [0.16, 0.012], [0.165, 0.03], [0, 0.03]], 'shade', 40);
    };
    // A ring of light on thin wires from the ceiling (`drop` above it).
    K.halo = (r, y, drop) => {
      const ring = arc(r, 0, Math.PI * 2, 32, 0, () => y).slice(0, 32);
      K.bar(ring, 0.022, 0.05, 0.008, 'bronze', { closed: true, smooth: 72, cap: 0 });
      K.bar(ring.map(p => [p[0] * (1 - 0.018 / r), p[1] - 0.012, p[2] * (1 - 0.018 / r)]), 0.02, 0.034, 0.008, 'lamp', { closed: true, smooth: 72, cap: 0 });
      [0.4, 2.5, 4.6].forEach(a => K.tube([[Math.sin(a) * r, y + 0.02, -Math.cos(a) * r], [0, y + drop, 0]], 0.0025, 'bronze'));
    };

    // ---- seats ------------------------------------------------------------------------
    // A curved sofa: R is the bend of its middle line, A half its angle, `deep` its depth.
    K.curvedSofa = (R, A, deep, seats) => {
      const a = (r, a0, a1, y, n = 26) => arc(r, a0, a1, n, R, () => y), rim = deep / 2;
      const inset = d => A - d / R;
      K.bar(a(R, -inset(0.1), inset(0.1), 0.045), deep - 0.22, 0.09, 0.03, 'walnut', { cap: 0.03 });
      K.bar(a(R, -A, A, 0.23), deep, 0.27, 0.11, 'boucle', { cap: 0.13 });
      const gap = 0.008 / R, one = (2 * inset(0.03)) / seats;
      for (let k = 0; k < seats; k++) {
        const a0 = -inset(0.03) + k * one + gap, a1 = a0 + one - 2 * gap;
        K.bar(a(R - 0.12, a0, a1, 0.43, 12), deep - 0.27, 0.19, 0.085, 'boucle-light', { cap: 0.07 });
      }
      K.bar(a(R + rim - 0.14, -A, A, 0.53), 0.25, 0.62, 0.115, 'boucle', { cap: 0.12 });
      const lean = (ang, s, mat, seed, out = 0.36) => K.pillow([Math.sin(ang) * (R + rim - out), 0.71, R - Math.cos(ang) * (R + rim - out)], [s, 0.17, s], mat, [{ pitch: 1.22 }, { yaw: -ang }], seed);
      lean(-A * 0.78, 0.5, 'velvet', 1); lean(-A * 0.5, 0.44, 'leather', 2, 0.4); lean(A * 0.76, 0.5, 'boucle-light', 3); lean(A * 0.5, 0.44, 'clay', 4, 0.4);
    };
    // A straight sofa: a deep seat in soft blocks, low arms.
    K.sofa = (w, deep, seats, o = {}) => {
      const f = o.mat || 'boucle', s = o.seat || 'boucle-light', arm = o.arm === undefined ? 0.2 : o.arm, h = o.wood ? 0.1 : 0.06;
      if (o.wood) { K.rbox([-w / 2, 0.08, -deep / 2], [w / 2, 0.17, deep / 2], 0.025, 'oak'); [-1, 1].forEach(x => [-1, 1].forEach(z => K.tube([[x * (w / 2 - 0.09), 0, z * (deep / 2 - 0.09)], [x * (w / 2 - 0.09), 0.1, z * (deep / 2 - 0.09)]], 0.022, 'oak'))); }
      else K.rbox([-w / 2 + 0.08, 0, -deep / 2 + 0.08], [w / 2 - 0.08, h + 0.02, deep / 2 - 0.08], 0.01, 'walnut');
      K.pad([0, o.wood ? 0.16 : h, 0], rect(w, deep, 0.13), o.wood ? 0.12 : 0.24, 0.06, 0, f);
      const one = (w - 2 * arm) / seats;
      for (let k = 0; k < seats; k++) {
        const x = -w / 2 + arm + one * (k + 0.5);
        K.pad([x, 0.28, 0.1], rect(one - 0.012, deep - 0.24, 0.09), 0.16, 0.06, 0.025, s);
        K.pad([0, 0, 0], rect(one - 0.03, 0.42, 0.1), 0.2, 0.08, 0.03, s, [{ pitch: 1.35 }, { move: [x, 0.62, -deep / 2 + 0.17] }]);
      }
      K.bar([[-w / 2 + 0.06, 0.46, -deep / 2 + 0.1], [w / 2 - 0.06, 0.46, -deep / 2 + 0.1]], 0.2, 0.46, 0.09, f, { cap: 0.09 });
      if (arm) [-1, 1].forEach(x => K.bar([[x * (w / 2 - arm / 2), 0.38, -deep / 2 + 0.04], [x * (w / 2 - arm / 2), 0.38, deep / 2]], arm, 0.34, 0.09, f, { cap: 0.09 }));
      (o.pillows || []).forEach(([x, mat, size], i) => K.pillow([x, 0.66, -deep / 2 + 0.38], [size || 0.46, 0.16, size || 0.46], mat, [{ pitch: 1.2 }, { yaw: (i % 2 ? -0.16 : 0.14) }], i + 3));
    };
    // A barrel armchair: a round seat inside a back that comes round and down into the arms.
    K.barrel = (mat = 'boucle', seat = 'boucle-light') => {
      K.lathe([0, 0, 0], [[0, 0], [0.25, 0], [0.26, 0.01], [0.24, 0.05], [0, 0.05]], 'bronze', 40);
      K.pad([0, 0.05, 0.02], round(0.76, 0.76), 0.24, 0.08, 0, mat);
      K.pad([0, 0.27, 0.05], round(0.64, 0.64), 0.17, 0.07, 0.03, seat);
      const A = 1.95, drop = a => { const t = Math.max(0, (Math.abs(a) - 0.5) / (A - 0.5)); return 0.5 - 0.11 * t * t; };
      K.bar(arc(0.345, -A, A, 30, 0, drop), 0.15, 0.56, 0.07, mat, { cap: 0.07 });
    };
    // A dining chair: a round-cornered seat, turned legs, a low back bent round the sitter.
    K.chair = (seat = 'leather', wood = 'walnut') => {
      const L = (x, z, h, lean) => K.tube([[x * 1.12, 0, z * 1.12 - lean], [x, h, z]], 0.014, wood, { taper: 1.35 });
      L(-0.19, 0.18, 0.43, 0); L(0.19, 0.18, 0.43, 0);
      [-1, 1].forEach(s => K.tube([[s * 0.21, 0, -0.24], [s * 0.2, 0.44, -0.18], [s * 0.215, 0.7, -0.2]], 0.014, wood, { smooth: 8, taper: 1.2 }));
      K.pad([0, 0.41, 0.01], rect(0.48, 0.46, 0.15), 0.075, 0.03, 0.015, seat);
      K.bar(arc(0.275, -1.3, 1.3, 22, 0.04, () => 0.71), 0.034, 0.17, 0.016, seat, { cap: 0.016 });
    };
    // A bar stool: the same bend, higher, with a ring for the feet. The seat at `h`.
    K.stool = (h) => {
      const at = (k, y) => { const r = 0.215 - 0.045 * y / h, a = Math.PI / 4 + k * Math.PI / 2; return [Math.cos(a) * r * 1.2, y, Math.sin(a) * r * 1.2]; };
      for (let k = 0; k < 4; k++) K.tube([at(k, 0), at(k, h)], 0.0105, 'bronze', { taper: 1.2 });
      const r = 0.215 - 0.045 * 0.42;
      K.tube(arc(r * 1.2, 0, Math.PI * 2, 24, 0, () => 0.3).slice(0, 24), 0.008, 'bronze', { closed: true, smooth: 48 });
      K.pad([0, h - 0.01, 0], round(0.43, 0.42), 0.09, 0.035, 0.012, 'leather');
      K.bar(arc(0.2, -1.35, 1.35, 22, 0, () => h + 0.2), 0.045, 0.17, 0.021, 'leather', { cap: 0.02 });
      [-0.75, 0.75].forEach(a => K.tube([[Math.sin(a) * 0.19, h, -Math.cos(a) * 0.19], [Math.sin(a) * 0.205, h + 0.17, -Math.cos(a) * 0.205]], 0.008, 'bronze'));
    };
    K.pouf = (r, h, mat) => K.pad([0, 0, 0], round(r * 2), h, 0.09, 0.03, mat);
    // A sun lounger: one bent mattress on a timber runner frame, its head to -z.
    K.lounger = (mat = 'boucle-light') => {
      [-0.27, 0.27].forEach(x => K.bar([[x, 0.2, -0.92], [x, 0.2, 0.96]], 0.045, 0.055, 0.015, 'oak', { cap: 0.01 }));
      [-0.7, 0.72].forEach(z => { K.bar([[-0.3, 0.2, z], [0.3, 0.2, z]], 0.05, 0.05, 0.012, 'oak', { cap: 0.01 }); [-0.27, 0.27].forEach(x => K.tube([[x, 0, z], [x, 0.2, z]], 0.019, 'oak')); });
      K.bar([[0, 0.7, -1.04], [0, 0.52, -0.82], [0, 0.33, -0.5], [0, 0.285, -0.2], [0, 0.29, 0.3], [0, 0.285, 0.98]], 0.62, 0.1, 0.045, mat, { smooth: 26, cap: 0.045 });
      K.bar([[-0.2, 0.685, -0.93], [0.2, 0.685, -0.93]], 0.13, 0.11, 0.05, 'velvet', { cap: 0.05 });
    };

    // ---- tables ------------------------------------------------------------------------
    // A thick table top with an undercut edge on `at`.
    K.top = (at, shape, h, mat, turns) => { const half = Math.min(shape.w, shape.d) / 2; K.form(at, shape, [[half, 0], [0.05, 0], [0.012, h * 0.45], [0, h * 0.72], [0.004, h * 0.93], [0.014, h], [half, h]], mat, turns); };
    K.diningTable = (w, d) => {
      [-w * 0.27, w * 0.27].forEach(x => K.lathe([x, 0, 0], [[0, 0], [0.24, 0], [0.245, 0.012], [0.2, 0.09], [0.13, 0.3], [0.115, 0.42], [0.15, 0.6], [0.21, 0.7], [0, 0.7]], 'walnut', 48));
      K.top([0, 0.7, 0], round(w, d), 0.045, 'walnut');
    };
    K.pebbleTable = (w, d, h, mat, legs) => {
      if (legs) [0.6, 2.7, 4.8].forEach(a => K.lathe([Math.cos(a) * w * 0.25, 0, Math.sin(a) * d * 0.25], [[0, 0], [0.055, 0], [0.06, 0.01], [0.06, h - 0.05], [0, h - 0.05]], mat, 28));
      else K.form([0, 0, 0], round(w * 0.8, d * 0.8, { pebble: 0.07 }), [[w * 0.3, 0], [0.03, 0], [0.01, 0.02], [0, 0.1], [0.02, h - 0.06], [w * 0.3, h - 0.06]], mat);
      K.top([0, h - 0.06, 0], round(w, d, { pebble: 0.07 }), 0.06, mat);
    };
    K.sideTable = (h = 0.5, r = 0.2) => {
      K.lathe([0, 0, 0], [[0, 0], [r * 0.7, 0], [r * 0.72, 0.012], [0.02, 0.03], [0.016, h - 0.03], [0, h - 0.03]], 'bronze', 36);
      K.lathe([0, h - 0.025, 0], [[0, 0], [r - 0.01, 0], [r, 0.008], [r, 0.02], [r - 0.005, 0.025], [0, 0.025]], 'concrete', 48);
    };
    // A bowl of fire for a terrace.
    K.firePit = (r) => {
      K.lathe([0, 0, 0], [[0, 0], [r * 0.6, 0], [r * 0.64, 0.02], [r * 0.96, 0.26], [r, 0.34], [r * 0.97, 0.36], [r * 0.8, 0.36], [r * 0.78, 0.3], [0, 0.3]], 'concrete', 56);
      for (let k = 0; k < 9; k++) { const a = k * 2.4, q = r * 0.5 * Math.sqrt((k + 0.4) / 9); K.pad([Math.cos(a) * q, 0.29, Math.sin(a) * q], round(0.13 + (k % 3) * 0.02, 0.1), 0.06, 0.03, 0, 'concrete'); }
      for (let k = 0; k < 7; k++) { const a = k * 2.4 + 1, q = r * 0.4 * Math.sqrt(k / 7), h = 0.16 + ((k * 5) % 4) * 0.05; K.lathe([Math.cos(a) * q, 0.32, Math.sin(a) * q], [[0, 0], [0.035, 0.02], [0.042, h * 0.3], [0.02, h * 0.7], [0, h]], 'flame', 24); }
    };
    return K;
  }

  return { createKit, turnPoint, softBounds, turnBounds, padProfile, arc };
});
