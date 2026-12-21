// js/showroom/showroom-geometry.js
//
// Triangle builders for the showroom renderer. Static house parts are not
// one mesh each: they are written into batches (one per visibility group +
// material + showroom object) and each batch becomes a single mesh, so the
// whole house costs a few dozen draw calls. Every vertex carries a colour
// (a per-slab / per-block tint, so neighbouring stones differ slightly the
// way real ones do) and a world-scaled UV (texture detail keeps its real
// size on a 30 cm step and on a 14 m wall).
import * as THREE from '../../vendor/three/three.module.js';

// Deterministic hash of a point -> [0, 1).
export function hash3(x, y, z) {
  let h = Math.imul(Math.round(x * 997) | 0, 73856093) ^ Math.imul(Math.round(y * 991) | 0, 19349663) ^ Math.imul(Math.round(z * 983) | 0, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function createBatch() {
  return { pos: [], nrm: [], uv: [], col: [] };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// One flat-shaded triangle, wound so its normal points away from `inside`
// (every solid built here is convex). UVs are a planar projection along
// the face's dominant axis, in metres, plus the element's own offset.
function tri(b, p0, p1, p2, inside, style) {
  const e1 = sub(p1, p0), e2 = sub(p2, p0);
  let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const len = Math.hypot(n[0], n[1], n[2]);
  if (len < 1e-12) return;
  n = n.map(v => v / len);
  const c = [(p0[0] + p1[0] + p2[0]) / 3 - inside[0], (p0[1] + p1[1] + p2[1]) / 3 - inside[1], (p0[2] + p1[2] + p2[2]) / 3 - inside[2]];
  if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] < 0) {
    [p1, p2] = [p2, p1];
    n = n.map(v => -v);
  }
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  const uvOf = style.uvOf || (p => (ax >= ay && ax >= az ? [p[2], p[1]] : ay >= az ? [p[0], p[2]] : [p[0], p[1]]));
  [p0, p1, p2].forEach(p => {
    b.pos.push(p[0], p[1], p[2]);
    b.nrm.push(n[0], n[1], n[2]);
    const [u, v] = uvOf(p, n);
    b.uv.push(u + style.uvOffset[0], v + style.uvOffset[1]);
    b.col.push(style.color[0], style.color[1], style.color[2]);
  });
}

function quad(b, p0, p1, p2, p3, inside, style) {
  tri(b, p0, p1, p2, inside, style);
  tri(b, p0, p2, p3, inside, style);
}

// A box with every edge chamfered by `bevel` (a plain box when 0): six
// inset faces, twelve 45° edge strips, eight corner triangles.
export function pushBox(b, min, max, style) {
  const ctr = [0, 1, 2].map(i => (min[i] + max[i]) / 2);
  const h = [0, 1, 2].map(i => (max[i] - min[i]) / 2);
  const c = Math.max(0, Math.min(style.bevel || 0, h[0] * 0.8, h[1] * 0.8, h[2] * 0.8));
  // Point of corner s (signs per axis) on the face across axis `f`.
  const P = (s, f) => [0, 1, 2].map(i => ctr[i] + s[i] * (h[i] - (i === f ? 0 : c)));
  const signs = [-1, 1];
  const others = f => [0, 1, 2].filter(i => i !== f);
  // Faces.
  for (let f = 0; f < 3; f++) {
    const [a, d] = others(f);
    signs.forEach(sf => {
      const corner = (sa, sd) => { const s = [0, 0, 0]; s[f] = sf; s[a] = sa; s[d] = sd; return P(s, f); };
      quad(b, corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), ctr, style);
    });
  }
  if (c <= 1e-6) return;
  // Edge strips: an edge runs along axis e, between the faces across a and d.
  for (let e = 0; e < 3; e++) {
    const [a, d] = others(e);
    signs.forEach(sa => signs.forEach(sd => {
      const s = se => { const v = [0, 0, 0]; v[e] = se; v[a] = sa; v[d] = sd; return v; };
      quad(b, P(s(-1), a), P(s(1), a), P(s(1), d), P(s(-1), d), ctr, style);
    }));
  }
  // Corners.
  signs.forEach(sx => signs.forEach(sy => signs.forEach(sz => {
    const s = [sx, sy, sz];
    tri(b, P(s, 0), P(s, 1), P(s, 2), ctr, style);
  })));
}

// One cladding slab: a rectangle (a0..a1, b0..b1) in a plane, from the
// substrate at n0 to its face at n1, the face edges chamfered (the back is
// never seen, so it has no back face).
export function pushSlab(b, plane, a0, a1, b0, b1, n0, n1, chamfer, style) {
  const W = (a, bb, n) => (plane === 'z' ? [a, bb, n] : plane === 'x' ? [n, bb, a] : [a, n, bb]);
  const c = Math.max(0, Math.min(chamfer, (a1 - a0) * 0.3, (b1 - b0) * 0.3, Math.abs(n1 - n0) * 0.8));
  const nc = n1 - Math.sign(n1 - n0) * c;
  const inside = W((a0 + a1) / 2, (b0 + b1) / 2, (n0 + n1) / 2);
  const f = [W(a0 + c, b0 + c, n1), W(a1 - c, b0 + c, n1), W(a1 - c, b1 - c, n1), W(a0 + c, b1 - c, n1)];
  const r = [W(a0, b0, nc), W(a1, b0, nc), W(a1, b1, nc), W(a0, b1, nc)];
  const k = [W(a0, b0, n0), W(a1, b0, n0), W(a1, b1, n0), W(a0, b1, n0)];
  quad(b, f[0], f[1], f[2], f[3], inside, style);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    if (c > 1e-6) quad(b, f[i], f[j], r[j], r[i], inside, style);
    quad(b, r[i], r[j], k[j], k[i], inside, style);
  }
}

// A (tapered) cylinder standing on `base`.
export function pushCylinder(b, base, rBottom, rTop, height, segments, style) {
  const [x, y, z] = base;
  const inside = [x, y + height / 2, z];
  const ring = (r, yy) => Array.from({ length: segments }, (_, i) => {
    const t = (i / segments) * Math.PI * 2;
    return [x + Math.cos(t) * r, yy, z + Math.sin(t) * r];
  });
  const lo = ring(rBottom, y), hi = ring(rTop, y + height);
  const topC = [x, y + height, z], botC = [x, y, z];
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    quad(b, lo[i], lo[j], hi[j], hi[i], inside, style);
    tri(b, hi[i], hi[j], topC, inside, style);
    tri(b, lo[i], lo[j], botC, inside, style);
  }
}

// An oriented box between two points (a handrail, a glass balustrade run).
export function pushBeam(b, from, to, width, height, style) {
  const f = new THREE.Vector3(...from), t = new THREE.Vector3(...to);
  const len = f.distanceTo(t);
  const m = new THREE.Matrix4().lookAt(t, f, new THREE.Vector3(0, 1, 0));
  m.setPosition(f.clone().add(t).multiplyScalar(0.5));
  const corners = [];
  [-1, 1].forEach(sx => [-1, 1].forEach(sy => [-1, 1].forEach(sz => {
    corners.push(new THREE.Vector3(sx * width / 2, sy * height / 2, sz * len / 2).applyMatrix4(m).toArray());
  })));
  const C = (sx, sy, sz) => corners[((sx + 1) / 2) * 4 + ((sy + 1) / 2) * 2 + (sz + 1) / 2];
  const inside = f.clone().add(t).multiplyScalar(0.5).toArray();
  quad(b, C(-1, -1, -1), C(1, -1, -1), C(1, 1, -1), C(-1, 1, -1), inside, style);
  quad(b, C(-1, -1, 1), C(1, -1, 1), C(1, 1, 1), C(-1, 1, 1), inside, style);
  quad(b, C(-1, -1, -1), C(-1, 1, -1), C(-1, 1, 1), C(-1, -1, 1), inside, style);
  quad(b, C(1, -1, -1), C(1, 1, -1), C(1, 1, 1), C(1, -1, 1), inside, style);
  quad(b, C(-1, -1, -1), C(1, -1, -1), C(1, -1, 1), C(-1, -1, 1), inside, style);
  quad(b, C(-1, 1, -1), C(1, 1, -1), C(1, 1, 1), C(-1, 1, 1), inside, style);
}

export function toGeometry(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  if (b.part) g.setAttribute('aPart', new THREE.Float32BufferAttribute(b.part, 4));   // showroom-motion.js
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// ---- soft forms: furniture, cushions, turned pieces -------------------------------
// A triangle with its own (smooth) vertex normals.
function triN(b, ps, ns, style) {
  ps.forEach((p, i) => {
    const n = ns[i];
    b.pos.push(p[0], p[1], p[2]);
    b.nrm.push(n[0], n[1], n[2]);
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const uv = ax >= ay && ax >= az ? [p[2], p[1]] : ay >= az ? [p[0], p[2]] : [p[0], p[1]];
    b.uv.push(uv[0] + style.uvOffset[0], uv[1] + style.uvOffset[1]);
    b.col.push(style.color[0], style.color[1], style.color[2]);
  });
}

// A box with every edge and corner rounded by `radius`, shaded smooth: an
// upholstered cushion, a soft table top. Each face carries its own share of
// the rounding (the 45 degrees next to it), in equal angular steps: 15
// degrees on a cushion, 22.5 on a table edge, one step on a book's 4 mm edge.
// Every face's grid of points is worked out once, then cut into triangles.
export function pushRoundedBox(b, min, max, radius, style, seg = radius < 0.008 ? 1 : radius < 0.03 ? 2 : 3) {
  const ctr = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const h = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
  const r = Math.max(1e-4, Math.min(radius, h[0], h[1], h[2]));
  const inner = [h[0] - r, h[1] - r, h[2] - r];
  // Coordinates across a face along axis i: into the rounding, the flat, out of it.
  const C = [0, 1, 2].map(i => {
    const out = [];
    for (let k = 0; k <= seg; k++) out.push(-inner[i] - r * Math.tan(((seg - k) / seg) * Math.PI / 4));
    for (let k = 0; k <= seg; k++) out.push(inner[i] + r * Math.tan((k / seg) * Math.PI / 4));
    return out;
  });
  const n = 2 * seg + 2, P = new Float64Array(n * n * 3), N = new Float64Array(n * n * 3);
  const q = [0, 0, 0];
  const { pos, nrm, uv, col } = b, [ou, ov] = style.uvOffset, [cr, cg, cb] = style.color;
  const emit = k => {
    const x = P[k], y = P[k + 1], z = P[k + 2], nx = N[k], ny = N[k + 1], nz = N[k + 2];
    pos.push(x, y, z);
    nrm.push(nx, ny, nz);
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    if (ax >= ay && ax >= az) uv.push(z + ou, y + ov); else if (ay >= az) uv.push(x + ou, z + ov); else uv.push(x + ou, y + ov);
    col.push(cr, cg, cb);
  };
  for (let f = 0; f < 3; f++) {
    const a = (f + 1) % 3, d = (f + 2) % 3, A = C[a], D = C[d];
    for (let sf = -1; sf <= 1; sf += 2) {
      q[f] = sf * h[f];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        q[a] = A[i]; q[d] = D[j];
        const k = (i * n + j) * 3;
        let l = 0;
        for (let t = 0; t < 3; t++) {
          const c = Math.max(-inner[t], Math.min(inner[t], q[t]));
          P[k + t] = c; N[k + t] = q[t] - c; l += N[k + t] * N[k + t];
        }
        l = Math.sqrt(l) || 1;
        for (let t = 0; t < 3; t++) { N[k + t] /= l; P[k + t] = ctr[t] + P[k + t] + N[k + t] * r; }
      }
      // Wind outward: (a, d, f) is a right-handed cycle.
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) {
        const k00 = (i * n + j) * 3, k10 = ((i + 1) * n + j) * 3, k11 = ((i + 1) * n + j + 1) * 3, k01 = (i * n + j + 1) * 3;
        if (sf > 0) { emit(k00); emit(k10); emit(k11); emit(k00); emit(k11); emit(k01); }
        else { emit(k00); emit(k01); emit(k11); emit(k00); emit(k11); emit(k10); }
      }
    }
  }
}

// A turned form round a vertical axis: profile [[radius, height], ...] from
// the bottom up (heights above `base`), shaded smooth; radius 0 closes it.
export function pushLathe(b, base, profile, segments, style) {
  const [x, y, z] = base;
  const nrm = profile.map((p, i) => {
    const a = profile[Math.max(0, i - 1)], c = profile[Math.min(profile.length - 1, i + 1)];
    const dr = c[0] - a[0], dy = c[1] - a[1];
    const l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];   // outward in (r, y)
  });
  const cs = [], sn = [];
  for (let s = 0; s <= segments; s++) { cs.push(Math.cos((s / segments) * Math.PI * 2)); sn.push(Math.sin((s / segments) * Math.PI * 2)); }
  const P = (i, s) => [x + cs[s] * profile[i][0], y + profile[i][1], z + sn[s] * profile[i][0]];
  const N = (i, s) => [cs[s] * nrm[i][0], nrm[i][1], sn[s] * nrm[i][0]];
  for (let s = 0; s < segments; s++) {
    for (let i = 0; i < profile.length - 1; i++) {
      triN(b, [P(i, s), P(i + 1, s), P(i + 1, s + 1)], [N(i, s), N(i + 1, s), N(i + 1, s + 1)], style);
      triN(b, [P(i, s), P(i + 1, s + 1), P(i, s + 1)], [N(i, s), N(i + 1, s + 1), N(i, s + 1)], style);
    }
  }
}

// ---- free forms (2026-12-21): curved sofas, cushions, cloth, tubes, fluted stone, leaves ------
// Everything below is a grid of points, rows x cols, turned into triangles with
// smooth normals; two faces that meet at more than about 45 degrees keep a hard edge.
const CREASE = 0.7;
function emitGrid(b, P, rows, cols, wrap, style) {
  const fc = wrap ? cols : cols - 1, fr = rows - 1;
  const at = (i, j) => (i * cols + (j % cols)) * 3;
  const N = new Float64Array(fr * fc * 3);
  for (let i = 0; i < fr; i++) for (let j = 0; j < fc; j++) {
    const a = at(i, j), c = at(i + 1, j + 1), d = at(i, j + 1), e = at(i + 1, j);
    const x1 = P[c] - P[a], y1 = P[c + 1] - P[a + 1], z1 = P[c + 2] - P[a + 2], x2 = P[d] - P[e], y2 = P[d + 1] - P[e + 1], z2 = P[d + 2] - P[e + 2];
    const k = (i * fc + j) * 3;
    N[k] = y1 * z2 - z1 * y2; N[k + 1] = z1 * x2 - x1 * z2; N[k + 2] = x1 * y2 - y1 * x2;   // its length weighs the face
  }
  const unit = k => { const l = Math.hypot(N[k], N[k + 1], N[k + 2]); return l < 1e-14 ? null : [N[k] / l, N[k + 1] / l, N[k + 2] / l, l]; };
  const U = Array.from({ length: fr * fc }, (_, k) => unit(k * 3));
  // A row drawn together into one point: every face round it shares one normal there.
  const pole = i => { for (let j = 1; j < cols; j++) if (Math.abs(P[at(i, j)] - P[at(i, 0)]) + Math.abs(P[at(i, j) + 1] - P[at(i, 0) + 1]) + Math.abs(P[at(i, j) + 2] - P[at(i, 0) + 2]) > 1e-9) return false; return true; };
  const poles = [0, rows - 1].map(i => {
    if (!pole(i)) return null;
    const s = [0, 0, 0], row = i ? fr - 1 : 0;
    for (let j = 0; j < fc; j++) { const u = U[row * fc + j]; if (u) for (let t = 0; t < 3; t++) s[t] += u[t] * u[3]; }
    const l = Math.hypot(...s) || 1;
    return s.map(v => v / l);
  });
  const normal = (i, j, own) => {
    const p = i === 0 ? poles[0] : i === rows - 1 ? poles[1] : null;
    if (p) return p;
    let x = 0, y = 0, z = 0;
    for (let di = -1; di <= 0; di++) for (let dj = -1; dj <= 0; dj++) {
      const fi = i + di; let fj = j + dj;
      if (fi < 0 || fi >= fr) continue;
      if (wrap) fj = (fj + fc) % fc; else if (fj < 0 || fj >= fc) continue;
      const u = U[fi * fc + fj];
      if (!u || u[0] * own[0] + u[1] * own[1] + u[2] * own[2] < CREASE) continue;
      x += u[0] * u[3]; y += u[1] * u[3]; z += u[2] * u[3];
    }
    const l = Math.hypot(x, y, z);
    return l < 1e-14 ? own : [x / l, y / l, z / l];
  };
  const p = k => [P[k], P[k + 1], P[k + 2]];
  const same = (a, c) => Math.abs(P[a] - P[c]) + Math.abs(P[a + 1] - P[c + 1]) + Math.abs(P[a + 2] - P[c + 2]) < 1e-9;
  for (let i = 0; i < fr; i++) for (let j = 0; j < fc; j++) {
    const own = U[i * fc + j];
    if (!own) continue;
    const a = at(i, j), e = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    const na = normal(i, j, own), ne = normal(i + 1, j, own), nc = normal(i + 1, j + 1, own), nd = normal(i, j + 1, own);
    if (!same(a, e) && !same(e, c)) triN(b, [p(a), p(e), p(c)], [na, ne, nc], style);
    if (!same(a, d) && !same(d, c)) triN(b, [p(a), p(c), p(d)], [na, nc, nd], style);
  }
}

// A closed outline in a plane, with its outward normals: a rectangle with round corners, an ellipse, a pebble.
function outlineOf({ w, d, corner = 0, round, pebble = 0, seg }) {
  const out = [];
  if (round) {
    const n = seg || 48, R = t => 1 + pebble * (0.55 * Math.cos(2 * t + 0.6) + 0.45 * Math.cos(3 * t - 1.1));
    const pt = t => [Math.cos(t) * w / 2 * R(t), Math.sin(t) * d / 2 * R(t)];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, [x, z] = pt(t), [x0, z0] = pt(t - 0.01), [x1, z1] = pt(t + 0.01), l = Math.hypot(x1 - x0, z1 - z0);
      out.push([x, z, (z1 - z0) / l, -(x1 - x0) / l]);
    }
    return { pts: out, soft: Math.min(w, d) * 0.3, half: Math.min(w, d) / 2 };
  }
  const r = Math.max(1e-4, Math.min(corner, w / 2 - 1e-4, d / 2 - 1e-4)), n = seg || (r < 0.02 ? 2 : r < 0.08 ? 4 : 7), SIDE = 4;
  [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(([sx, sz, q], k, all) => {
    const cx = sx * (w / 2 - r), cz = sz * (d / 2 - r);
    for (let i = 0; i <= n; i++) {
      const t = (q + i / n) * Math.PI / 2;
      out.push([cx + Math.cos(t) * r, cz + Math.sin(t) * r, Math.cos(t), Math.sin(t)]);
    }
    const last = out[out.length - 1], next = all[(k + 1) % 4], t = (q + 1) * Math.PI / 2;
    const nx = next[0] * (w / 2 - r) + Math.cos(t) * r, nz = next[1] * (d / 2 - r) + Math.sin(t) * r;
    for (let i = 1; i < SIDE; i++) out.push([last[0] + (nx - last[0]) * i / SIDE, last[1] + (nz - last[1]) * i / SIDE, last[2], last[3]]);
  });
  return { pts: out, soft: r, half: Math.min(w, d) / 2 };
}

// A point of the outline drawn in by `inset`: along its normal while the corner allows, then towards the middle.
function inward(o, p, inset) {
  const first = Math.min(inset, o.soft * 0.92), k = inset > first ? Math.max(0, (o.half - inset) / (o.half - first)) : 1;
  return [(p[0] - p[2] * first) * k, (p[1] - p[3] * first) * k];
}

// A form standing on `at`: an outline carried up a profile [[inset, height], ...] from the bottom,
// outside, over the rim and (a bowl, a bath) down inside; an inset of half the width closes it.
export function pushForm(b, part, style) {
  const o = outlineOf(part), rows = part.profile.length, cols = o.pts.length, P = new Float64Array(rows * cols * 3), [x, y, z] = part.at;
  part.profile.forEach(([inset, h], i) => o.pts.forEach((p, j) => {
    const [px, pz] = inward(o, p, inset), k = (i * cols + j) * 3;
    P[k] = x + px; P[k + 1] = y + h; P[k + 2] = z + pz;
  }));
  emitGrid(b, P, rows, cols, true, style);
}

// A section carried along a path: a tube (`radius`), or a soft bar (`w` across, `h` up, `corner`),
// its ends rounded by `cap`. `smooth` rounds the path itself; `taper` is the size at its far end.
export function pushSweep(b, part, style) {
  let pts = part.path.map(p => new THREE.Vector3(...p));
  if (part.smooth) pts = new THREE.CatmullRomCurve3(pts, !!part.closed, 'centripetal').getPoints(part.smooth);
  const o = part.radius ? outlineOf({ w: part.radius * 2, d: part.radius * 2, round: true, seg: part.radius > 0.03 ? 14 : 8 }) : outlineOf({ w: part.w, d: part.h, corner: part.corner });
  const n = pts.length, cols = o.pts.length, Y = new THREE.Vector3(0, 1, 0);
  const dist = [0];
  for (let i = 1; i < n; i++) dist.push(dist[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = dist[n - 1];
  const tangent = i => (part.closed ? pts[(i + 1) % (n - 1)].clone().sub(pts[(i - 1 + n - 1) % (n - 1)]) : pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)])).normalize();
  // Frames: a bar stays upright; a tube carries its frame along, so it never twists.
  const frames = [];
  let side = null;
  for (let i = 0; i < n; i++) {
    const T = tangent(i);
    if (part.radius && side) side = side.clone().addScaledVector(T, -side.dot(T)).normalize();
    else { side = new THREE.Vector3().crossVectors(T, Y); if (side.length() < 0.05) side = new THREE.Vector3(1, 0, 0).addScaledVector(T, -T.x); side.normalize(); }
    frames.push({ p: pts[i], T, S: side.clone(), U: new THREE.Vector3().crossVectors(side, T).normalize() });
  }
  const at = s => {
    let i = 0;
    while (i < n - 2 && dist[i + 1] < s) i++;
    const k = Math.min(1, Math.max(0, (s - dist[i]) / (dist[i + 1] - dist[i] || 1))), A = frames[i], B = frames[i + 1];
    return { p: A.p.clone().lerp(B.p, k), S: A.S.clone().lerp(B.S, k).normalize(), U: A.U.clone().lerp(B.U, k).normalize() };
  };
  const cap = part.closed ? 0 : Math.min(part.cap || 0, o.half, total / 2), rings = [];
  const CAP = cap > 0.03 ? 5 : 2;
  if (!part.closed) rings.push([0, o.half]);
  if (cap) for (let i = 0; i <= CAP; i++) { const t = (i / CAP) * Math.PI / 2; rings.push([cap * (1 - Math.cos(t)), cap * (1 - Math.sin(t))]); } else rings.push([0, 0]);
  for (let i = 1; i < n - 1; i++) if (dist[i] > cap + 1e-4 && dist[i] < total - cap - 1e-4) rings.push([dist[i], 0]);
  if (cap) for (let i = CAP; i >= 0; i--) { const t = (i / CAP) * Math.PI / 2; rings.push([total - cap * (1 - Math.cos(t)), cap * (1 - Math.sin(t))]); } else rings.push([total, 0]);
  if (!part.closed) rings.push([total, o.half]);
  const P = new Float64Array(rings.length * cols * 3);
  rings.forEach(([s, inset], i) => {
    const f = part.closed && i === rings.length - 1 ? at(0) : at(s), size = 1 + ((part.taper || 1) - 1) * (s / total);
    o.pts.forEach((q, j) => {
      const [u, v] = inward(o, q, inset), k = (i * cols + j) * 3;
      ['x', 'y', 'z'].forEach((c, t) => { P[k + t] = f.p[c] + (f.S[c] * u + f.U[c] * v) * size; });
    });
  });
  emitGrid(b, P, rings.length, cols, true, style);
}

const wave = (x, y, seed) => Math.sin(x * 7.3 + seed) * Math.cos(y * 5.1 - seed * 1.7) * 0.5 + Math.sin(x * 13.7 - y * 11.3 + seed * 2.3) * 0.3 + Math.cos(y * 17.9 + x * 4.1 + seed) * 0.2;

// A cushion lying flat, face up: full in the middle, thin at the seam, its corners standing out a little.
export function pushPillow(b, part, style) {
  const [w, t, d] = part.size, [x, y, z] = part.at, n = 15;
  [1, -1].forEach(side => {
    const P = new Float64Array(n * n * 3);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const u = Math.sin((i / (n - 1) - 0.5) * Math.PI), v = Math.sin((j / (n - 1) - 0.5) * Math.PI), k = (i * n + j) * 3;
      const full = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.42);
      P[k] = x + u * w / 2 * (1 - 0.075 * (1 - v * v));
      P[k + 1] = y + t / 2 + side * full * t / 2 * (1 + 0.07 * wave(u * 0.5, v * 0.5, (part.seed || 0) + side));
      P[k + 2] = z + v * d / 2 * (1 - 0.075 * (1 - u * u));
    }
    if (side < 0) for (let i = 0; i < n; i++) for (let j = 0; j < (n - 1) / 2; j++) for (let c = 0; c < 3; c++) {   // the back is wound the other way
      const p = (i * n + j) * 3 + c, q = (i * n + n - 1 - j) * 3 + c, s = P[p]; P[p] = P[q]; P[q] = s;
    }
    emitGrid(b, flipped(P, n, n), n, n, false, style);
  });
}
// The same grid with its rows and columns changed over: it faces the other way.
function flipped(P, rows, cols) {
  const Q = new Float64Array(P.length);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) for (let c = 0; c < 3; c++) Q[(j * rows + i) * 3 + c] = P[(i * cols + j) * 3 + c];
  return Q;
}

// A cover thrown over a bed: flat on top with soft creases, turning over its edges
// (x both ways, z towards +z) and hanging in folds. `at`: the middle of the top.
export function pushCover(b, part, style) {
  const { w, d, drop, r = 0.07, folds = 0.018, seed = 0 } = part, [x, y, z] = part.at, nx = 60, nz = 56;
  const over = s => {   // along the cloth from the middle -> out, down
    const flat = Math.max(0, Math.min(s, 1e9)), arc = r * Math.PI / 2;
    return (half) => {
      if (flat <= half - r) return [flat, 0];
      const t = flat - (half - r);
      return t < arc ? [half - r + Math.sin(t / r) * r, r * (1 - Math.cos(t / r))] : [half, r + t - arc];
    };
  };
  const lenX = w / 2 - r + r * Math.PI / 2 + drop - r, lenZ = d - r + r * Math.PI / 2 + drop - r;
  const P = new Float64Array(nx * nz * 3);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const s = (i / (nx - 1) * 2 - 1) * lenX, q = j / (nz - 1) * lenZ, k = (i * nz + j) * 3;
    const [ox, dx] = over(Math.abs(s))(w / 2), [oz, dz] = over(q)(d);
    const down = Math.min(drop, Math.max(dx, dz) + Math.min(dx, dz) * 0.12), hang = Math.min(1, down / drop);
    const fx = Math.min(1, dx / drop), fz = Math.min(1, dz / drop);
    P[k] = x + Math.sign(s) * (ox + fx * (0.012 + folds * (1 + Math.sin(q * 21 + seed) * 0.9 + Math.sin(q * 9.3) * 0.5)));
    P[k + 2] = z - d / 2 + oz + fz * (0.012 + folds * (1 + Math.sin(s * 19 + seed) * 0.9));
    P[k + 1] = y - down + (1 - hang) * 0.02 * wave(s * 0.55, q * 0.6, seed) + 0.012 * (1 - hang);
  }
  emitGrid(b, flipped(P, nx, nz), nz, nx, false, style);
}

// A curtain hanging between two points of the floor plan, in soft folds. One surface: its material shows both sides.
export function pushDrape(b, part, style) {
  const { from, to, y0, y1, folds, depth, seed = 0 } = part, cols = folds * 8 + 1, rows = 7;
  const dx = to[0] - from[0], dz = to[1] - from[1], l = Math.hypot(dx, dz), P = new Float64Array(rows * cols * 3);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const v = i / (rows - 1), t = j / (cols - 1), a = t * folds * Math.PI * 2;
    const off = depth * (Math.sin(a) * (0.75 + 0.25 * Math.sin(t * 9 + seed)) + 0.22 * Math.sin(a * 0.5 + seed + v * 1.6)) * (1.1 - 0.35 * v), k = (i * cols + j) * 3;
    P[k] = from[0] + dx * t - dz / l * off; P[k + 1] = y0 + (y1 - y0) * v; P[k + 2] = from[1] + dz * t + dx / l * off;
  }
  emitGrid(b, flipped(P, rows, cols), cols, rows, false, style);
}

// Fluted stone or timber: half-round ribs standing side by side on a wall.
export function pushFlute(b, part, style) {
  const [a0, a1] = part.a, [b0, b1] = part.b, count = Math.max(1, Math.round((a1 - a0) / part.pitch)), p = (a1 - a0) / count, S = 7;
  const W = (a, bb, n) => (part.plane === 'z' ? [a, bb, n] : [n, bb, a]);
  const toward = (part.plane === 'z' ? 1 : -1) * part.normal;
  for (let i = 0; i < count; i++) {
    const P = new Float64Array(2 * (S + 1) * 3);
    for (let s = 0; s <= S; s++) {
      const t = (s / S) * Math.PI, a = a0 + p * (i + 0.5 - Math.cos(t) * 0.5), n = part.at + part.normal * Math.sin(t) * part.depth;
      const j = toward > 0 ? S - s : s;
      P.set(W(a, b0, n), j * 3); P.set(W(a, b1, n), (S + 1 + j) * 3);
    }
    emitGrid(b, P, 2, S + 1, false, style);
    // Its top, seen from above.
    for (let s = 0; s < S; s++) {
      const q = k => { const t = (k / S) * Math.PI; return W(a0 + p * (i + 0.5 - Math.cos(t) * 0.5), b1, part.at + part.normal * Math.sin(t) * part.depth); };
      const c = W(a0 + p * (i + 0.5), b1, part.at), up = [[0, 1, 0], [0, 1, 0], [0, 1, 0]];
      triN(b, toward > 0 ? [c, q(s), q(s + 1)] : [q(s + 1), q(s), c], up, style);
    }
  }
}

function seeded(seed) {
  let s = (Math.round(seed * 7919) % 2147483646) + 1;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

// Leaves in a cloud round `at` (radii `size`), thicker towards its outside; each a small folded blade.
export function pushLeaves(b, part, style) {
  const rand = seeded(part.seed || 1), [rx, ry, rz] = part.size, L = part.leaf;
  for (let i = 0; i < part.count; i++) {
    const th = rand() * Math.PI * 2, c = rand() * 2 - 1, k = Math.pow(rand(), 0.45), s = Math.sqrt(1 - c * c);
    const dir = [Math.cos(th) * s, c, Math.sin(th) * s], at = [part.at[0] + dir[0] * rx * k, part.at[1] + dir[1] * ry * k, part.at[2] + dir[2] * rz * k];
    const a = rand() * Math.PI * 2, tilt = rand() * 1.5 - 0.6, l = L * (0.7 + rand() * 0.6), w = l * 0.17;
    const f = [Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)], sd = [-Math.sin(a), 0, Math.cos(a)];
    const p = (u, v, up) => [0, 1, 2].map(t => at[t] + f[t] * u + sd[t] * v + (t === 1 ? up : 0));
    const n = [dir[0] * 0.7, dir[1] * 0.7 + 0.5, dir[2] * 0.7], nl = Math.hypot(...n), N = n.map(v => v / nl);
    const shade = 0.72 + rand() * 0.5, own = { uvOffset: style.uvOffset, color: style.color.map((v, t) => v * shade * (t === 0 ? 0.94 + rand() * 0.14 : 1)) };
    triN(b, [p(0, 0, 0), p(l * 0.5, w, 0.006), p(l, 0, 0)], [N, N, N], own);
    triN(b, [p(0, 0, 0), p(l, 0, 0), p(l * 0.5, -w, 0.006)], [N, N, N], own);
  }
}

// Ornamental grass: arching blades out of a bed `size` [x, z] round `at`.
export function pushBlades(b, part, style) {
  const rand = seeded(part.seed || 1), S = 4;
  for (let i = 0; i < part.count; i++) {
    const x = part.at[0] + (rand() - 0.5) * part.size[0], z = part.at[2] + (rand() - 0.5) * part.size[1], y = part.at[1];
    const a = rand() * Math.PI * 2, h = part.height * (0.55 + rand() * 0.5), out = h * (0.12 + rand() * 0.45), w = 0.0055 + rand() * 0.004;
    const shade = 0.75 + rand() * 0.45, own = { uvOffset: style.uvOffset, color: style.color.map(v => v * shade) };
    const c = Math.cos(a), s = Math.sin(a), p = (k, side) => { const t = k / S, r = out * t * t, g = w * (1 - t) * side; return [x + c * r - s * g, y + h * (t - 0.22 * t * t * t), z + s * r + c * g]; };
    const N = [c * 0.25, 0.94, s * 0.25];
    for (let k = 0; k < S; k++) {
      triN(b, [p(k, -1), p(k, 1), p(k + 1, 1)], [N, N, N], own);
      if (k < S - 1) triN(b, [p(k, -1), p(k + 1, 1), p(k + 1, -1)], [N, N, N], own);
    }
  }
}

// A part modelled in its own place, then turned and set down in the house: every point the
// batch gained since `from` goes through `turns` in order (house-model.js: turnPoint).
export function turnBatch(b, from, turns, turnPoint) {
  for (let i = from * 3; i < b.pos.length; i += 3) {
    let p = [b.pos[i], b.pos[i + 1], b.pos[i + 2]], n = [b.nrm[i], b.nrm[i + 1], b.nrm[i + 2]];
    turns.forEach(t => { p = turnPoint(p, t); n = turnPoint(n, { yaw: t.yaw, pitch: t.pitch, roll: t.roll }); });
    for (let k = 0; k < 3; k++) { b.pos[i + k] = p[k]; b.nrm[i + k] = n[k]; }
  }
}
