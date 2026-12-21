// js/showroom/house-model.js
//
// The showroom house as data: one modern two-storey stone house shown as an
// architectural model -- on a plain base, no plot round it, every room
// furnished as in a design project. A
// limestone ground floor on a Steel Grey
// granite plinth, a cantilevered upper floor clad in large limestone panels
// with deep stone window surrounds, a stone belt and cornice, a deep
// graphite-lined entrance niche reached by wide monolithic steps, a stone
// terrace, and stone interiors (hall with the main stair, living room,
// kitchen, bathroom). Pure geometry description (no Three.js), so the
// architecture is testable and the renderer (showroom-scene.js) only turns
// parts into meshes.
//
// Units: metres. Y up, the model's base at y = 0. The street side
// is +Z, east is +X.
// Part kinds:
//   box      { min:[x,y,z], max:[x,y,z], bevel?, photo? }    (bevel = chamfer on every edge)
//   beam     { from:[x,y,z], to:[x,y,z], width, height }     (oriented box)
//   cladding { plane:'x'|'y'|'z', at, normal:+1|-1, depth, a:[a0,a1], b:[b0,b1],
//              origin:[oa,ob], module:[ma,mb], stagger, gap, chamfer }
//              real stone slabs on a surface: laid out by claddingSlabs(), each
//              one a separate chamfered slab with a real joint around it
//   joints   { plane, at, a, b, module, stagger, normal, tone }  (drawn joint lines)
//   slats    { min, max, axis:'x'|'z', pitch, width }      (a row of vertical fins along axis)
//   cyl      { base:[x,y,z], radius, radiusTop?, height }
//   rbox     { min, max, radius }                        (every edge and corner rounded, shaded smooth)
//   lathe    { base:[x,y,z], profile:[[r,h],...], segments }  (a turned form round a vertical axis)
// The furniture's own kinds and `turns`: furniture.js.
// One set of stones, repeated: our own light limestone (facades, frames,
// cornices, paving, floors, the stair), Steel Grey granite (plinth,
// steps, outside sills, the niche, the hall wall), Viscont White granite
// (kitchen), Calacatta Nova marble (bathroom), Majestic marble (the one
// feature wall, bookmatched). `photo` / `photos` (cladding: one per slab)
// lay a region of a real slab photo on a surface (see stone-photos.js):
//   { src, plane?, normal?, rotate: 0|90|180|270, mirror?, offset:[m,m], scale? }
// For cladding/joints the plane's axes are: 'z' -> a = x, b = y; 'x' -> a = z,
// b = y; 'y' -> a = x, b = z. Every part has a material role `mat` and a
// visibility `group` (zones hide groups to cut the house open like a section
// model). Parts that ARE a showroom object carry `object: <id>` (see
// showroom-data.js).
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./furniture.js'));
  } else {
    root.HouseModel = factory(root.HouseFurniture);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (Furniture) {

  const FF1 = 0.45;   // ground floor finished level (plinth top)
  const SLAB = 3.45;  // underside of the upper floor slab / top of ground-floor walls
  const FF2 = 3.75;   // upper floor level
  const TOP = 6.95;   // top of upper-floor walls
  const GF = { x0: -7, x1: 7, z0: -5, z1: 5 };
  const UF = { x0: -8.5, x1: 3.5, z0: -5, z1: 6.5 };
  // Main stair: one straight run of 18 risers with a landing after the 9th.
  const STAIR = { x0: -6.6, x1: -5.3, zStart: 3.4, risers: 18, going: 0.28, landingAfter: 8, landing: 1.2 };
  const RISE = (FF2 - FF1) / STAIR.risers;
  // The model's base: one slab under the house, its entrance and its terrace.
  // The upper floor's street side is a deep stone frame: floor, sides and roof run out this far, the glass stays back.
  const FRAME = 7.5;
  const BASE = { x0: -9.3, x1: 11.2, z0: -5.8, z1: 9.9, depth: 0.25 };

  function stairFront(i) {
    return STAIR.zStart - i * STAIR.going - (i > STAIR.landingAfter ? STAIR.landing - STAIR.going : 0);
  }
  function stairBack(i) {
    return stairFront(i) - (i === STAIR.landingAfter ? STAIR.landing : STAIR.going);
  }
  function stairTop(i) {
    return FF1 + (i + 1) * RISE;
  }
  const STAIR_END = stairBack(STAIR.risers - 1);   // where the stair arrives upstairs

  function box(min, max, mat, group, extra) {
    return Object.assign({ kind: 'box', min, max, mat, group }, extra || {});
  }

  // A box in a wall's own frame: u along the wall, v up, n across it.
  function wallBox(axis, u0, u1, v0, v1, n0, n1) {
    const lo = Math.min(n0, n1), hi = Math.max(n0, n1);
    return axis === 'z' ? [[u0, v0, lo], [u1, v1, hi]] : [[lo, v0, u0], [hi, v1, u1]];
  }

  // Splits a wall plane into solid rectangles around its openings.
  // u runs along the wall, v is height. Openings: { u0, u1, v0, v1 }.
  function solidRects(u0, u1, v0, v1, openings) {
    const cuts = [u0, u1];
    openings.forEach(o => { cuts.push(Math.max(u0, o.u0), Math.min(u1, o.u1)); });
    const us = Array.from(new Set(cuts)).sort((a, b) => a - b);
    const rects = [];
    for (let i = 0; i < us.length - 1; i++) {
      const a = us[i], b = us[i + 1];
      if (b - a < 1e-6) continue;
      const mid = (a + b) / 2;
      const hits = openings.filter(o => mid > o.u0 && mid < o.u1).sort((p, q) => p.v0 - q.v0);
      let v = v0;
      hits.forEach(o => {
        if (o.v0 > v + 1e-6) rects.push({ u0: a, u1: b, v0: v, v1: o.v0 });
        v = Math.max(v, o.v1);
      });
      if (v1 > v + 1e-6) rects.push({ u0: a, u1: b, v0: v, v1 });
    }
    return rects;
  }

  // Stone slabs over a surface, on a thin dark bed so the joints read as
  // real gaps. `bed: false` lays them straight on what is behind (a floor on
  // the dark slab).
  function clad(parts, spec) {
    const bed = spec.bed === false ? 0 : 0.006;
    const extra = spec.object ? { object: spec.object } : null;
    if (bed) {
      const n0 = spec.at, n1 = spec.at + spec.normal * bed;
      const lo = Math.min(n0, n1), hi = Math.max(n0, n1);
      const [a0, a1] = spec.a, [b0, b1] = spec.b;
      const min = spec.plane === 'z' ? [a0, b0, lo] : spec.plane === 'x' ? [lo, b0, a0] : [a0, lo, b0];
      const max = spec.plane === 'z' ? [a1, b1, hi] : spec.plane === 'x' ? [hi, b1, a1] : [a1, hi, b1];
      parts.push(box(min, max, 'grout', spec.group, extra));
    }
    parts.push(Object.assign({
      kind: 'cladding', plane: spec.plane, at: spec.at + spec.normal * bed, normal: spec.normal, depth: spec.depth - bed,
      a: spec.a, b: spec.b, origin: spec.origin || [spec.a[0], spec.b[0]], module: spec.module,
      stagger: spec.stagger || 0, gap: spec.gap === undefined ? 0.008 : spec.gap, chamfer: spec.chamfer === undefined ? 0.006 : spec.chamfer,
      mat: spec.mat, group: spec.group,
    }, extra, spec.photos ? { photos: spec.photos } : null));
  }

  // A wall: normal along `axis` ('z' -> wall in the XY plane, 'x' -> YZ),
  // outer face at `outer`, interior toward `inward` (+1/-1). Layers from the
  // outside in; a layer with `clad` is laid as real stone slabs. Openings
  // with glass get a pane, a slim metal frame and mullions.
  function wall(parts, spec) {
    const { axis, outer, inward, u, v, openings = [], layers, group } = spec;
    const [ct0, ct1] = spec.cladTrim || [0, 0], [kt0, kt1] = spec.coreTrim || [0, 0];
    const rects = solidRects(u[0], u[1], v[0], v[1], openings);
    const tag = layer => (spec.object && layer.object ? spec.object : null);
    // Corners: two walls must never fill the same space, or their faces
    // would lie in one plane and flicker. The cladding of one wall runs
    // through the corner and the other's stops short of it (`cladTrim`);
    // the cores (`coreTrim`) stop behind whichever cladding and core own
    // the corner. Each layer's section cap follows its own trim.
    const cut = (r, trim) => {
      const [t0, t1] = trim || [0, 0];
      const a0 = Math.max(r.u0, u[0] + t0), a1 = Math.min(r.u1, u[1] - t1);
      return a1 - a0 < 1e-6 ? null : Object.assign({}, r, { u0: a0, u1: a1 });
    };
    let depth = 0;
    layers.forEach(layer => {
      const n0 = outer + inward * depth, n1 = outer + inward * (depth + layer.t);
      const trim = layer.clad ? spec.cladTrim : spec.coreTrim;
      rects.map(r => cut(r, trim)).filter(Boolean).forEach(r => {
        if (layer.clad) {
          clad(parts, Object.assign({
            plane: axis, at: n1, normal: -inward, depth: layer.t, a: [r.u0, r.u1], b: [r.v0, r.v1],
            origin: spec.cladOrigin || [u[0], v[0]], mat: layer.mat, group, object: tag(layer),
          }, layer.clad));
        } else {
          const [min, max] = wallBox(axis, r.u0, r.u1, r.v0, r.v1, n0, n1);
          parts.push(box(min, max, layer.mat, group, tag(layer) ? { object: tag(layer) } : null));
        }
        // Section cut: where a wall's top is exposed in a cut-away view, it
        // reads as dark poché (like a drawn section), not a blank white edge.
        if (spec.cap && r.v1 >= v[1] - 1e-6) {
          const [min, max] = wallBox(axis, r.u0, r.u1, v[1], v[1] + 0.012, n0, n1);
          parts.push(box(min, max, 'poche', group));
        }
        // The same at the wall's ends: a candidate dark end, kept only if
        // another wall buries it (sectionEnds) -- it shows when that wall
        // is cut away, never on a corner seen from outside.
        if (spec.cap) {
          const [t0, t1] = layer.clad ? [ct0, ct1] : [kt0, kt1];
          const top = r.v1 >= v[1] - 1e-6 ? v[1] + 0.011 : r.v1;
          const lo = Math.min(n0, n1) + 0.001, hi = Math.max(n0, n1) - 0.001;
          const end = (a, b) => {
            const [min, max] = wallBox(axis, a, b, r.v0, top, lo, hi);
            pendingEnds.push(box(min, max, 'poche', group));
          };
          if (r.u0 <= u[0] + t0 + 1e-6) end(r.u0 - 0.012, r.u0);
          if (r.u1 >= u[1] - t1 - 1e-6) end(r.u1, r.u1 + 0.012);
        }
      });
      depth += layer.t;
    });
    openings.filter(o => o.glass).forEach(o => {
      const mid = outer + inward * depth * 0.5;
      // The pane sits 2 cm into its frame on every side (not flush with it).
      const [gMin, gMax] = wallBox(axis, o.u0 + 0.02, o.u1 - 0.02, o.v0 + 0.02, o.v1 - 0.02, mid - 0.012, mid + 0.012);
      parts.push(box(gMin, gMax, 'glass', group));
      // Frame: head and sill rails full width, stiles and mullions between
      // them (profiles meet, they do not overlap).
      const f = 0.05;
      const frame = [
        { u0: o.u0, u1: o.u1, v0: o.v0, v1: o.v0 + f }, { u0: o.u0, u1: o.u1, v0: o.v1 - f, v1: o.v1 },
        { u0: o.u0, u1: o.u0 + f, v0: o.v0 + f, v1: o.v1 - f }, { u0: o.u1 - f, u1: o.u1, v0: o.v0 + f, v1: o.v1 - f },
      ];
      // Mullions: at most ~1.6 m of glass between vertical frames.
      const panes = Math.max(1, Math.round((o.u1 - o.u0) / 1.6));
      for (let k = 1; k < panes; k++) {
        const uc = o.u0 + (o.u1 - o.u0) * (k / panes);
        frame.push({ u0: uc - f / 2, u1: uc + f / 2, v0: o.v0 + f, v1: o.v1 - f });
      }
      frame.forEach(r => {
        const [min, max] = wallBox(axis, r.u0, r.u1, r.v0, r.v1, mid - 0.04, mid + 0.04);
        parts.push(box(min, max, 'metal', group));
      });
    });
    return rects;
  }

  // Keeps the candidate wall ends that lie wholly inside other groups' solids
  // (sampled on a grid): those are ends against another wall, which a zone's
  // cut-away may remove. An end in the open (an outside corner, a jamb) is
  // dropped -- it was never a section.
  function sectionEnds(parts) {
    const solids = parts.filter(p => p.kind === 'box' || p.kind === 'cladding').map(p => ({ group: p.group, b: partBounds(p) }));
    const F = [0.15, 0.5, 0.85];
    return pendingEnds.filter(cap => {
      const near = solids.filter(s => s.group !== cap.group && [0, 1, 2].every(k => s.b.min[k] < cap.max[k] && s.b.max[k] > cap.min[k]));
      if (!near.length) return false;
      return F.every(fx => F.every(fy => F.every(fz => {
        const pt = [fx, fy, fz].map((f, k) => cap.min[k] + (cap.max[k] - cap.min[k]) * f);
        return near.some(s => [0, 1, 2].every(k => pt[k] >= s.b.min[k] - 1e-6 && pt[k] <= s.b.max[k] + 1e-6));   // a point on a seam between two solids counts
      })));
    });
  }

  function wallDepth(spec) {
    return spec.layers.reduce((s, l) => s + l.t, 0);
  }

  // A deep stone frame around an opening: jambs and head standing proud of
  // the facade by `depth` and lining the reveal back to the glass, with an
  // optional projecting sill below.
  function surround(parts, spec, o, opt) {
    const { axis, outer, inward, group } = spec;
    const out = -inward, w = opt.width;
    const nIn = outer + inward * (wallDepth(spec) * 0.5 - 0.045);   // just outside the window frame
    const nOut = outer + out * opt.depth;
    const bevel = opt.bevel === undefined ? 0.012 : opt.bevel;
    const add = (u0, u1, v0, v1, n1, mat, extra) => {
      const [min, max] = wallBox(axis, u0, u1, v0, v1, nIn, n1);
      parts.push(box(min, max, mat, group, Object.assign({ bevel }, extra || null)));
    };
    // The jambs stand on the sill, so the sill reads as one stone piece: its
    // top in front of the glass, its thickness along the front, and its
    // ends sticking out past the frame on both sides.
    const sill = opt.sill;
    add(o.u0 - w, o.u0 + 0.004, o.v0, o.v1 + w, nOut, opt.mat);
    add(o.u1 - 0.004, o.u1 + w, o.v0, o.v1 + w, nOut, opt.mat);
    add(o.u0 + 0.004, o.u1 - 0.004, o.v1 - 0.004, o.v1 + w, nOut, opt.mat);
    if (sill) {
      add(o.u0 - w - 0.06, o.u1 + w + 0.06, o.v0 - sill.h, o.v0 + 0.004, nOut + out * 0.08, sill.mat,
        sill.object ? { object: sill.object } : null);
    }
  }

  function joints(parts, spec) {
    parts.push(Object.assign({ kind: 'joints', stagger: false, tone: 'dark' }, spec));
  }

  function cyl(parts, base, radius, height, mat, group, extra) {
    parts.push(Object.assign({ kind: 'cyl', base, radius, height, mat, group }, extra || {}));
  }

  // ---- the base ------------------------------------------------------------------
  function buildBase(parts) {
    parts.push(box([BASE.x0, -BASE.depth, BASE.z0], [BASE.x1, 0, BASE.z1], 'base', 'site', { bevel: 0.02 }));
  }

  // ---- the house ----------------------------------------------------------------
  let pendingEnds = [];
  function buildHouse() {
    pendingEnds = [];
    const parts = [];
    buildBase(parts);
    const kit = Furniture.createKit(parts), Q = Math.PI / 2;
    const RUG = 0.01;   // a rug's pile stays below the contact-shadow layer (showroom-scene.js), so the furniture's shadow lies on it

    // ---- plinth, entrance, terrace --------------------------------------------
    parts.push(box([GF.x0 - 0.05, 0, GF.z0 - 0.05], [GF.x1 + 0.05, FF1, GF.z1 + 0.05], 'steel-grey', 'site'));

    // Entrance: a monolithic landing and two wide Steel Grey steps with
    // floating treads over recessed risers, flanked by stone cheeks.
    const E = { x0: -4.4, x1: 0.8 };
    [[5.0, 6.2, FF1 + 0.02], [6.2, 6.6, 0.32], [6.6, 7.0, 0.17]].forEach(([z0, z1, top]) => {
      parts.push(box([E.x0, top - 0.14, z0], [E.x1, top, z1 + 0.04], 'steel-grey', 'site', { bevel: 0.015, object: 'entrance-steps' }));
      parts.push(box([E.x0 + 0.04, 0, z0], [E.x1 - 0.04, top - 0.14, z1 - 0.02], 'steel-grey', 'site'));
    });
    parts.push(box([-5.3, 0, 5.05], [-4.45, 0.9, 7.2], 'steel-grey', 'site', { bevel: 0.015 }));
    // A bed of tall grass along the steps, an olive tree on the landing.
    kit.put('site', [-4.875, 0.9, 6.125], 0, k => {
      k.rbox([-0.36, 0, -1.0], [0.36, 0.012, 1.0], 0.004, 'earth');
      k.blades([0, 0.01, 0], [0.6, 1.85], 760, 0.66, 'blade', 11);
    });
    kit.put('site', [0.3, FF1 + 0.02, 5.6], 0.4, k => k.olive(2.35, 0.62, 0.27, 0.52, 'concrete', 2.2));
    parts.push(box([0.8, 0, 5.05], [1.0, 0.95, 7.2], 'steel-grey', 'site', { bevel: 0.012 }));

    // Terrace off the living room: limestone paving on a Steel Grey podium, steps
    // down on the east, a planter and two loungers.
    parts.push(box([1.0, 0, GF.z1 + 0.05], [10, FF1, 9.5], 'steel-grey', 'site'));
    clad(parts, {
      plane: 'y', at: FF1, normal: 1, depth: 0.02, a: [1.0, 10], b: [GF.z1 + 0.05, 9.5], origin: [1.0, GF.z1],
      module: [0.9, 0.9], gap: 0.005, chamfer: 0.004, mat: 'paving', group: 'site', object: 'terrace-floor', bed: false,
    });
    [[10, 10.4, 0.3], [10.4, 10.8, 0.15]].forEach(([x0, x1, top]) => {
      parts.push(box([x0 - 0.04, top - 0.12, 6.0], [x1, top, 8.6], 'steel-grey', 'site', { bevel: 0.012 }));
      parts.push(box([x0, 0, 6.04], [x1 - 0.03, top - 0.12, 8.56], 'steel-grey', 'site'));
    });
    parts.push(box([1.4, FF1 + 0.02, 8.95], [6.2, 0.95, 9.4], 'steel-grey', 'site', { bevel: 0.012 }));
    kit.put('site', [3.8, 0.95, 9.175], 0, k => {
      k.rbox([-2.3, 0, -0.17], [2.3, 0.012, 0.17], 0.004, 'earth');
      k.blades([0, 0.01, 0], [4.5, 0.26], 1100, 0.52, 'blade', 23);
    });
    {
      const y = FF1 + 0.02;
      kit.put('site', [7.5, y, 7.35], 0, k => k.lounger());
      kit.put('site', [8.75, y, 7.35], 0, k => k.lounger());
      kit.put('site', [8.12, y, 6.6], 0, k => { k.sideTable(0.36, 0.17); k.bowl([0, 0.36, 0], 0.09, 0.06, 'clay'); });
      // A bowl of fire between two chairs.
      kit.put('site', [3.05, y, 7.35], 0, k => k.firePit(0.42));
      kit.put('site', [1.95, y, 7.2], Q + 0.1, k => k.barrel());
      kit.put('site', [4.1, y, 7.75], -Q - 0.35, k => k.barrel());
    }

    // The pergola over the terrace: a slim dark bronze frame, blades that draw stripes of shade.
    {
      const R = 'gf-roof', p = { x0: 3.95, x1: 9.75, z0: 5.54, z1: 9.12, lo: 3.0, hi: 3.16 };
      [[p.x0, p.z1], [p.x1, p.z1], [p.x1, p.z0]].forEach(([x, z]) => parts.push(box([x - 0.045, FF1 + 0.02, z - 0.045], [x + 0.045, p.lo, z + 0.045], 'bronze', R)));
      [p.z0, p.z1].forEach(z => parts.push(box([p.x0 - 0.05, p.lo, z - 0.05], [p.x1 + 0.05, p.hi, z + 0.05], 'bronze', R)));
      [p.x0, p.x1].forEach(x => parts.push(box([x - 0.05, p.lo, p.z0 + 0.05], [x + 0.05, p.hi, p.z1 - 0.05], 'bronze', R)));
      const n = 20, step = (p.x1 - p.x0) / n;
      for (let k = 1; k < n; k++) parts.push(box([p.x0 + k * step - 0.016, p.lo + 0.02, p.z0 + 0.05], [p.x0 + k * step + 0.016, p.hi - 0.01, p.z1 - 0.05], 'bronze', R));
      parts.push(box([p.x0 + 0.1, p.lo - 0.012, p.z1 - 0.012], [p.x1 - 0.1, p.lo, p.z1 + 0.012], 'lamp', R));
    }

    // ---- ground floor: limestone skin on a plaster core ---------------------------
    const gfClad = { module: [1.5, 0.75], stagger: 0.5, gap: 0.008, chamfer: 0.007 };
    const gfLayers = [{ t: 0.06, mat: 'limestone', object: true, clad: gfClad }, { t: 0.24, mat: 'plaster' }];
    const frame = { width: 0.2, depth: 0.32, mat: 'limestone-light' };
    const south = { axis: 'z', outer: GF.z1, inward: -1, u: [GF.x0, GF.x1], v: [FF1, SLAB], group: 'gf-south', layers: gfLayers, cap: true, cladOrigin: [GF.x0, FF1] };
    const slot = { u0: -6.45, u1: -6.0, v0: FF1, v1: 3.2, glass: true };
    const living = { u0: 1.2, u1: 6.6, v0: FF1, v1: 3.2, glass: true };
    // The facade object is the stone wall west of the niche.
    // The street wall stops at the niche's side walls; stone faces cover
    // those walls' ends, so no plaster shows at the opening.
    wall(parts, Object.assign({}, south, { u: [GF.x0, -3.5], openings: [slot], object: 'facade', cladTrim: [0.06, 0], coreTrim: [0.3, 0] }));
    wall(parts, Object.assign({}, south, { u: [-0.1, GF.x1], openings: [living], cladTrim: [0, 0.06], coreTrim: [0, 0.3] }));
    [[-3.5, -3.2], [-0.4, -0.1]].forEach(([x0, x1]) => parts.push(box([x0, FF1, GF.z1 - 0.06], [x1, SLAB, GF.z1], 'limestone', 'gf-south', { bevel: 0.006 })));
    surround(parts, south, slot, { width: 0.1, depth: 0.24, mat: 'metal-dark', bevel: 0 });
    surround(parts, south, living, { width: 0.32, depth: 0.46, mat: 'limestone-light' });
    // Slender stone fins on the mullions of the living-room glazing.
    [3.0, 4.8].forEach(x => parts.push(box([x - 0.075, FF1, GF.z1 - 0.1], [x + 0.075, 3.2, GF.z1 + 0.34], 'limestone-light', 'gf-south', { bevel: 0.01 })));

    // Entrance niche: 2 m deep, lined with the facade limestone in large
    // panels; its floor and the steps before it are Steel Grey.
    const nicheLayers = [{ t: 0.05, mat: 'limestone', clad: { module: [1.0, 1.5], gap: 0.006, chamfer: 0.005 } }, { t: 0.25, mat: 'plaster' }];
    // The side walls stop behind the stone faces at the street front.
    wall(parts, { axis: 'x', outer: -3.2, inward: -1, u: [3.0, GF.z1 - 0.06], v: [FF1, SLAB], group: 'gf-south', layers: nicheLayers });
    wall(parts, { axis: 'x', outer: -0.4, inward: 1, u: [3.0, GF.z1 - 0.06], v: [FF1, SLAB], group: 'gf-south', layers: nicheLayers });
    wall(parts, { axis: 'z', outer: 3.0, inward: -1, u: [-3.2, -0.4], v: [FF1, SLAB], group: 'gf-south', layers: nicheLayers,
      openings: [{ u0: -2.45, u1: -1.25, v0: FF1, v1: 3.15 }, { u0: -1.0, u1: -0.6, v0: FF1, v1: 3.15, glass: true }] });
    // The front door: fluted walnut, a long bronze pull. Curtains by the living room's glass.
    parts.push(box([-2.45, FF1 + 0.02, 2.8], [-1.25, 3.15, 2.86], 'walnut', 'gf-south'));
    kit.put('gf-south', [0, 0, 0], 0, k => {
      k.flute({ plane: 'z', at: 2.86, normal: 1, a: [-2.44, -1.26], b: [FF1 + 0.03, 3.14], pitch: 0.06, depth: 0.016 }, 'walnut');
      k.tube([[-1.42, 0.9, 2.93], [-1.42, 2.7, 2.93]], 0.016, 'bronze');
      [1.1, 2.5].forEach(y => k.tube([[-1.42, y, 2.87], [-1.42, y, 2.93]], 0.009, 'bronze'));
      k.drape([1.22, 4.6], [1.95, 4.6], FF1 + 0.03, SLAB - 0.03, 7, 0.045, 'linen', 1);
      k.drape([5.95, 4.6], [6.62, 4.6], FF1 + 0.03, SLAB - 0.03, 7, 0.045, 'linen', 2);
    });
    clad(parts, {
      plane: 'y', at: FF1, normal: 1, depth: 0.02, a: [-3.2, -0.4], b: [3.0, GF.z1], module: [1.4, 1.0],
      gap: 0.005, chamfer: 0.004, mat: 'steel-grey', group: 'site', object: 'entrance-steps', bed: false,   // with the steps: it stays when the street wall is cut away
    });
    parts.push(box([-3.15, SLAB - 0.035, 3.0], [-0.45, SLAB - 0.005, 3.1], 'lamp', 'gf-south'));

    // East and west walls own the corners' cladding; north and south own
    // none of the corner (their cladding stops at the side walls' face,
    // their cores at the side walls' inner face).
    const west = { axis: 'x', outer: GF.x0, inward: 1, u: [GF.z0, GF.z1], v: [FF1, SLAB], group: 'gf-west', layers: gfLayers, cap: true, coreTrim: [0.06, 0.06] };
    wall(parts, west);
    const kitchenWindow = { u0: 3.0, u1: 5.2, v0: 1.6, v1: 3.2, glass: true };
    const hallWindow = { u0: -5.9, u1: -3.8, v0: 0.955, v1: 3.0, glass: true };
    const north = { axis: 'z', outer: GF.z0, inward: 1, u: [GF.x0, GF.x1], v: [FF1, SLAB], group: 'gf-north', layers: gfLayers, cap: true,
      openings: [hallWindow, kitchenWindow], cladTrim: [0.06, 0.06], coreTrim: [0.3, 0.3] };
    wall(parts, north);
    surround(parts, north, hallWindow, Object.assign({ sill: { h: 0.07, mat: 'steel-grey' } }, frame));
    surround(parts, north, kitchenWindow, Object.assign({ sill: { h: 0.07, mat: 'steel-grey' } }, frame));
    const eastWindow = { u0: 0.6, u1: 4.4, v0: 1.3, v1: 3.2, glass: true };
    const east = { axis: 'x', outer: GF.x1, inward: -1, u: [GF.z0, GF.z1], v: [FF1, SLAB], group: 'gf-east', layers: gfLayers, cap: true, openings: [eastWindow], coreTrim: [0.06, 0.06] };
    wall(parts, east);
    surround(parts, east, eastWindow, Object.assign({ sill: { h: 0.07, mat: 'steel-grey' } }, frame));

    // Interior partition between the hall and the living room.
    wall(parts, { axis: 'x', outer: 0.93, inward: 1, u: [-4.7, 4.7], v: [FF1, SLAB], group: 'gf-interior', cap: true,
      layers: [{ t: 0.14, mat: 'plaster' }], openings: [{ u0: -0.2, u1: 1.0, v0: FF1, v1: 2.6 }] });

    // ---- floors ------------------------------------------------------------------
    // The living room: wide boards of warm, light oak, laid east-west in a loose
    // running bond -- a quiet ground for the stone. The hall (the owner,
    // 2026-11-08): large slabs of White Crystal, white marble with a fine
    // grey grain, cut from three consecutive slabs of one bundle; the
    // bathroom has stone too.
    const BOARD = { module: [2.1, 0.21], stagger: 0.37, gap: 0.002, chamfer: 0.0015 };
    const floor = (a, b, object) => clad(parts, Object.assign({
      plane: 'y', at: FF1, normal: 1, depth: 0.02, a, b, origin: [-6.7, -4.7],
      mat: 'wood-floor', group: 'gf-floors', object, bed: false,
    }, BOARD));
    const HALL_SLABS = ['white-crystal-M0632071', 'white-crystal-M0632072', 'white-crystal-M0632073'];
    const HALL_MODULE = [1.2, 0.93];   // a slab cut in four: 2.4 x 1.86 m
    const hallFloor = (a, b) => {
      const spec = { plane: 'y', at: FF1, normal: 1, depth: 0.02, a, b, origin: [-6.7, -4.7], module: HALL_MODULE, gap: 0.003, chamfer: 0.002, mat: 'white-crystal', group: 'gf-floors', object: 'hall-floor', bed: false };
      // Every piece from its own region of a slab: the four quarters of three slabs, turned over now and then.
      spec.photos = claddingSlabs(spec).map((r, i) => ({
        src: HALL_SLABS[i % 3],
        offset: [(Math.floor(i / 3) % 2) ? 'end' : 0, (Math.floor(i / 6) % 2) ? 'end' : 0],
        mirror: Math.floor(i / 12) % 2 === 1, rotate: Math.floor(i / 24) % 2 ? 180 : 0,
      }));
      clad(parts, spec);
    };
    hallFloor([-6.7, 0.93], [-4.7, 2.7]);
    hallFloor([-6.7, -3.5], [2.7, 4.7]);
    hallFloor([-0.1, 0.93], [2.7, 4.7]);
    floor([1.07, 6.7], [-4.7, 4.7], 'living-floor');

    // ---- hall ------------------------------------------------------------------------
    // An onyx wall (the owner, 2026-11-08): Onice Crystal Black, four consecutive slabs of one bundle
    // (M0553066-69) in a four-way bookmatch -- a mirror across the vertical joint and across the
    // horizontal one, so the bands and veins meet in the middle of the wall -- with a light cove above it.
    {
      const spec = { plane: 'z', at: -4.7, normal: 1, depth: 0.036, a: [-3.4, 0.93], b: [FF1 + 0.02, SLAB], origin: [-3.4, FF1 + 0.02], module: [4.33 / 2, (SLAB - FF1 - 0.02) / 2],
        gap: 0.003, chamfer: 0.003, mat: 'onice-crystal-black', group: 'gf-interior', object: 'hall-wall' };
      // claddingSlabs order: the lower row left to right, then the upper one.
      const cell = [
        { src: 'onice-crystal-black-M0553069', rotate: 180, mirror: true },    // lower left: turned over top to bottom
        { src: 'onice-crystal-black-M0553068', rotate: 180 },                  // lower right: turned over both ways
        { src: 'onice-crystal-black-M0553066' },                               // upper left: as it lies
        { src: 'onice-crystal-black-M0553067', mirror: true },                 // upper right: turned over left to right
      ];
      // Each piece is the part of its slab beside the wall's middle (the photo's lower right corner).
      spec.photos = claddingSlabs(spec).map((r, i) => Object.assign({ offset: ['end', 'end'] }, cell[i]));
      clad(parts, spec);
    }
    parts.push(box([-3.4, SLAB - 0.04, -4.664], [0.93, SLAB - 0.01, -4.6], 'lamp', 'gf-interior'));
    // A bench: a long walnut seat on two stone drums, a pad along it.
    kit.put('gf-interior', [-1.2, FF1 + 0.02, -4.36], 0, k => {
      [-0.95, 0.95].forEach(x => k.lathe([x, 0, 0], [[0, 0], [0.16, 0], [0.165, 0.01], [0.165, 0.36], [0, 0.36]], 'limestone-light', 48));
      k.top([0, 0.36, 0], { w: 2.7, d: 0.44, corner: 0.21 }, 0.05, 'walnut');
      k.pad([0.35, 0.41, 0], { w: 1.7, d: 0.38, corner: 0.18 }, 0.07, 0.03, 0.01, 'boucle-light');
    });
    // Window seat: a deep stone sill under the hall's north window.
    parts.push(box([-5.95, 0.9, -4.85], [-3.75, 0.96, -4.08], 'limestone-light', 'gf-interior', { bevel: 0.006, object: 'hall-sill' }));
    parts.push(box([-5.88, FF1 + 0.02, -4.7], [-3.82, 0.9, -4.16], 'walnut', 'gf-interior'));
    kit.put('gf-interior', [-5.3, 0.96, -4.43], 0, k => {
      k.pad([0, 0, 0], { w: 1.1, d: 0.5, corner: 0.09 }, 0.09, 0.035, 0.012, 'boucle-light');
      k.pillow([-0.36, 0.1, -0.1], [0.42, 0.15, 0.42], 'clay', [{ pitch: 1.15 }, { yaw: 0.35 }], 2);
      k.pillow([-0.02, 0.1, -0.12], [0.38, 0.14, 0.38], 'velvet', [{ pitch: 1.2 }, { yaw: -0.12 }], 5);
    });

    // ---- living room -------------------------------------------------------------------
    // The feature wall: Majestic, bookmatched from two consecutive slabs of
    // one bundle (M0491372 / M0491373, whose faces mirror each other), each
    // standing full height, their top edges meeting on the centre axis. A
    // showroom composition from the real slab photos, not a factory
    // bookmatch.
    clad(parts, {
      plane: 'x', at: 1.07, normal: 1, depth: 0.036, a: [1.05, 4.7], b: [FF1 + 0.02, SLAB], module: [3.65 / 2, SLAB - FF1 - 0.02],
      gap: 0.003, chamfer: 0.002, mat: 'majestic', group: 'gf-interior', object: 'living-panno',
      photos: [
        { src: 'majestic-M0491373', rotate: 270, offset: [0, 0] },       // right of the axis (seen from the room)
        { src: 'majestic-M0491372', rotate: 90, offset: ['end', 0] },    // left of the axis
      ],
    });
    // Fireplace portal on the feature wall's axis, facing the sofa, in our
    // light limestone: a stone podium carried forward as the hearth; two
    // pilasters on widened plinths, each face split by a shallow recessed
    // flute; a stone frame round a deep dark firebox (stone reveals, dark
    // back and floor); a frieze set back for a shadow line; then a stepped
    // cornice -- band, step, massive shelf -- each proud of the one below.
    // Every block has its own depth (x from the Majestic face), so light
    // and shade pick the planes out. The Majestic stays the background:
    // well over a metre and a half of it shows above, almost a metre each side.
    const FP = {
      x0: 1.106, zc: 2.875,
      W: 0.78, H: 0.62,                // the firebox opening
      frame: 0.08, pil: 0.30, flute: 0.16, frieze: 0.14,
      podium: 0.08, plinth: 0.14,
    };
    {
      const X = d => FP.x0 + d, Z = (s, h) => FP.zc + s * h;
      const y0 = FF1 + 0.02, y1 = y0 + FP.podium, yH = y1 + FP.H, yF = yH + FP.frame, yP = yF + FP.frieze;
      const w = FP.W / 2, wf = w + FP.frame, wp = wf + FP.pil;
      const fp = { object: 'living-fireplace' };
      const stone = (min, max, bevel) => parts.push(box(min, max, 'limestone-light', 'gf-interior', Object.assign(bevel ? { bevel } : {}, fp)));
      const dark = (min, max) => parts.push(box(min, max, 'poche', 'gf-interior', fp));
      // Podium under the whole portal, reaching forward as the hearth.
      stone([X(0), y0, Z(-1, 0.84)], [X(0.6), y1, Z(1, 0.84)], 0.006);
      [-1, 1].forEach(s => {
        const zIn = Z(s, wf), zOut = Z(s, wp), zFl0 = Z(s, wf + (FP.pil - FP.flute) / 2), zFl1 = Z(s, wp - (FP.pil - FP.flute) / 2);
        const lo = (a, b) => [Math.min(a, b), Math.max(a, b)];
        // Plinth: wider outward and forward than the shaft above it.
        const [pz0, pz1] = lo(zIn, Z(s, wp + 0.02));
        stone([X(0), y1, pz0], [X(0.28), y1 + FP.plinth, pz1], 0.005);
        // Shaft: two outer strips and a flute recessed 1.5 cm between them.
        [[zIn, zFl0, 0.24], [zFl0, zFl1, 0.225], [zFl1, zOut, 0.24]].forEach(([a, b, d]) => {
          const [z0, z1] = lo(a, b);
          stone([X(0), y1 + FP.plinth, z0], [X(d), yP, z1], 0.003);
        });
        // Frame jamb beside the opening, 4 cm behind the pilaster faces; its
        // inner face is the firebox's stone reveal.
        const [jz0, jz1] = lo(Z(s, w), zIn);
        stone([X(0), y1, jz0], [X(0.2), yH, jz1], 0.004);
      });
      // Frame head over the opening, then the frieze set 2 cm further back.
      stone([X(0), yH, Z(-1, wf)], [X(0.2), yF, Z(1, wf)], 0.004);
      stone([X(0), yF, Z(-1, wf)], [X(0.18), yP, Z(1, wf)], 0.003);
      // Cornice: a band proud of the pilasters, a small step, the shelf.
      stone([X(0), yP, Z(-1, wp + 0.02)], [X(0.27), yP + 0.05, Z(1, wp + 0.02)], 0.004);
      stone([X(0), yP + 0.05, Z(-1, wp + 0.03)], [X(0.3), yP + 0.07, Z(1, wp + 0.03)], 0.003);
      stone([X(0), yP + 0.07, Z(-1, wp + 0.06)], [X(0.34), yP + 0.13, Z(1, wp + 0.06)], 0.008);
      // The firebox: a dark back 14 cm behind the frame and a dark floor
      // that stops short of the frame's edge.
      dark([X(0), y1, Z(-1, w)], [X(0.06), yH, Z(1, w)]);
      dark([X(0.06), y1, Z(-1, w)], [X(0.18), y1 + 0.01, Z(1, w)]);
      // It is lit: three logs across the grate, flames of different height.
      kit.put('gf-interior', [X(0.115), y1 + 0.01, FP.zc], Q, k => {
        [[-0.24, 0.2, 0.025, 0.02], [-0.2, 0.24, 0.028, -0.02], [-0.16, 0.12, 0.068, 0]].forEach(([a, b, y, z]) => k.tube([[a, y, z - 0.012], [b, y + 0.008, z + 0.012]], 0.024, 'earth'));
        [[-0.17, 0.16], [-0.09, 0.26], [-0.01, 0.34], [0.07, 0.22], [0.14, 0.28], [0.2, 0.14]].forEach(([x, h], i) => k.lathe([x, 0.05, (i % 2) * 0.02 - 0.01], [[0, 0], [0.024, 0.015], [0.036, h * 0.28], [0.018, h * 0.68], [0, h]], 'flame', 24));
      });
    }
    // ---- furniture, as in a design project (furniture.js) --------------------------
    const F = FF1 + 0.02, G = 'gf-interior';
    const put = (x, z, yaw, make, y = F) => kit.put(G, [x, y, z], yaw, make);

    // Living room: a long curved sofa open to the fire, two barrel chairs, a pair of
    // pebble tables, a lamp on an arc over them, an olive tree where the kitchen begins.
    put(3.35, 2.75, 0.12, k => k.pad([0, 0, 0], { w: 3.9, d: 3.7, round: true, pebble: 0.05 }, RUG, 0.004, 0, 'rug'));
    put(4.82, 2.875, -Q, k => k.curvedSofa(2.55, 0.74, 0.98, 4), F);
    put(2.95, 3.02, 0.2, k => {
      k.pebbleTable(1.12, 0.82, 0.32, 'concrete');
      k.books([-0.22, 0.32, 0.06], 0.4, ['clay', 'boucle-light']);
      k.bowl([0.2, 0.32, -0.08], 0.13, 0.07, 'ceramic');
    });
    put(3.25, 2.16, 0.9, k => { k.pebbleTable(0.6, 0.54, 0.44, 'walnut', true); k.vase([0.05, 0.44, 0.02], 0.2, 0.06, 'clay', 'round'); });
    put(2.35, 0.78, 0.42, k => k.barrel('velvet', 'velvet'));
    put(3.5, 0.5, -0.2, k => k.barrel('velvet', 'velvet'));
    put(2.45, 4.25, 0, k => k.pouf(0.27, 0.36, 'leather'));
    put(5.45, 0.78, -0.62, k => k.arcLamp(2.1, 1.75));
    put(6.05, -0.55, 0, k => k.olive(2.3, 0.62, 0.27, 0.46, 'clay', 0.7));
    // On the mantel shelf, on the window sill.
    put(1.28, 2.3, 0, k => { k.vase([0, 0, 0], 0.32, 0.07, 'ceramic', 'bottle'); k.branches([0, 0.3, 0], 0.42, 1.1); }, 1.51);
    put(1.3, 3.42, 0, k => { k.vase([0, 0, 0], 0.17, 0.09, 'clay', 'round'); k.vase([0.02, 0, -0.17], 0.11, 0.05, 'concrete', 'round'); }, 1.51);
    put(6.6, 1.1, 0, k => { k.vase([0, 0, 0], 0.3, 0.1, 'ceramic', 'round'); k.branches([0, 0.28, 0], 0.4, 2.4, 'twig', 'leaf'); }, 1.31);
    put(6.6, 4.05, Q, k => k.books([0, 0, 0], 0.15, ['ink', 'boucle-light', 'leather']), 1.31);

    // Hall: an oval walnut table for six under two rings of light.
    put(-2.4, -1.4, 0, k => k.pad([0, 0, 0], { w: 3.25, d: 2.5, round: true }, RUG, 0.004, 0, 'rug-dark'));
    put(-2.4, -1.4, 0, k => {
      k.diningTable(2.35, 1.12);
      k.vase([-0.1, 0.745, 0], 0.3, 0.1, 'ceramic', 'round');
      k.branches([-0.1, 1.02, 0], 0.55, 1.7, 'twig', 'leaf');
      k.bowl([0.5, 0.745, 0.06], 0.15, 0.07, 'clay');
    });
    [-0.66, 0, 0.66].forEach((x, i) => {
      const bend = Math.abs(x) * 0.12;
      put(-2.4 + x, -1.4 - 0.72 + bend, x * 0.12, k => k.chair());
      put(-2.4 + x, -1.4 + 0.72 - bend, Math.PI - x * 0.12, k => k.chair());
    });
    put(-2.55, -1.45, 0, k => k.halo(0.62, 0, SLAB - 2.36), 2.36);
    put(-2.15, -1.3, 0, k => k.halo(0.4, 0, SLAB - 2.62), 2.62);
    put(-6.22, -4.12, 0, k => k.olive(2.35, 0.5, 0.24, 0.5, 'concrete', 1.4));
    // A console of fluted walnut on the partition, a relief above it.
    put(0.71, 2.8, -Q, k => {
      k.rbox([-0.86, 0.06, -0.2], [0.86, 0.74, 0.17], 0.012, 'walnut');
      k.flute({ plane: 'z', at: 0.17, normal: 1, a: [-0.85, 0.85], b: [0.07, 0.73], pitch: 0.05, depth: 0.016 }, 'walnut');
      k.rbox([-0.8, 0, -0.17], [0.8, 0.06, 0.12], 0.004, 'bronze');
      k.top([0, 0.74, 0], { w: 1.78, d: 0.42, corner: 0.03 }, 0.035, 'concrete');
      k.vase([-0.55, 0.775, 0], 0.42, 0.12, 'ceramic', 'tall');
      k.branches([-0.55, 1.15, 0], 0.55, 2.9);
      k.mushroom([0.58, 0.775, 0], 1.25);
      k.bowl([0.12, 0.775, 0.02], 0.14, 0.06, 'bronze');
    });
    const relief = (w, h, shapes, back = 'boucle-light') => k => {
      k.rbox([-w / 2, -h / 2, 0], [w / 2, h / 2, 0.03], 0.006, 'walnut');
      k.rbox([-w / 2 + 0.03, -h / 2 + 0.03, 0.02], [w / 2 - 0.03, h / 2 - 0.03, 0.036], 0.003, back);
      shapes.forEach(([x, y, sw, sh, mat, turn], i) => k.pad([0, 0, 0], { w: sw, d: sh, round: true, pebble: 0.06 }, 0.012 + i * 0.005, 0.005, 0, mat, [{ pitch: Q }, { roll: turn || 0 }, { move: [x, y, 0.034] }]));
    };
    put(0.93, 2.8, -Q, relief(1.2, 0.95, [[-0.22, -0.05, 0.46, 0.62, 'clay', 0.3], [0.2, 0.08, 0.5, 0.42, 'ink', -0.4], [0.05, -0.2, 0.3, 0.24, 'boucle', 0.8], [-0.02, 0.22, 0.16, 0.16, 'leather']]), 2.32);

    // ---- kitchen details -------------------------------------------------------------
    [3.0, 3.9, 4.8].forEach(x => put(x, -2.65, 0, k => {
      k.tube([[0, 0.3, 0], [0, SLAB - 2.26, 0]], 0.004, 'bronze');
      k.lathe([0, 0, 0], [[0, 0.04], [0.17, 0.012], [0.19, 0], [0.196, 0.006], [0.18, 0.09], [0.12, 0.17], [0.05, 0.21], [0.03, 0.3], [0, 0.3]], 'bronze', 48);
      k.lathe([0, -0.006, 0], [[0, 0], [0.15, 0.012], [0.155, 0.03], [0, 0.03]], 'shade', 40);
    }, 2.26));
    put(4.62, -2.72, 0, k => { k.bowl([0, 0, 0], 0.2, 0.1, 'ceramic'); [[0, 0], [0.08, 0.05], [-0.07, 0.06], [0.01, -0.08]].forEach(([x, z], i) => k.lathe([x, 0.035, z], [[0, 0], [0.03, 0.006], [0.042, 0.035], [0.03, 0.066], [0, 0.074]], i % 2 ? 'clay' : 'velvet', 24)); }, 1.35);
    put(2.62, -2.75, 0, k => { k.vase([0, 0, 0], 0.24, 0.085, 'concrete', 'round'); k.branches([0, 0.22, 0], 0.4, 0.6, 'twig', 'leaf'); }, 1.35);
    put(5.5, -4.62, 0, k => { k.pad([0, 0, 0], { w: 0.34, d: 0.5, corner: 0.06 }, 0.022, 0.006, 0, 'walnut', [{ pitch: Q - 0.08 }, { move: [0, 0.255, 0] }]); k.pad([0, 0, 0], { w: 0.28, d: 0.28, round: true }, 0.02, 0.006, 0, 'oak', [{ pitch: Q - 0.12 }, { move: [0.2, 0.145, 0.03] }]); }, 1.35);
    put(2.78, -4.5, 0, k => { k.vase([0, 0, 0], 0.24, 0.055, 'velvet', 'bottle'); k.vase([0.11, 0, 0.05], 0.17, 0.045, 'ceramic', 'bottle'); }, 1.35);

    // Wide stone sill with a thick front edge.
    parts.push(box([6.36, 1.26, 0.5], [6.86, 1.31, 4.5], 'limestone-light', 'gf-interior', { bevel: 0.006, object: 'living-sill' }));
    parts.push(box([6.36, 1.2, 0.5], [6.41, 1.26, 4.5], 'limestone-light', 'gf-interior', { object: 'living-sill' }));

    // ---- kitchen ---------------------------------------------------------------------------
    // Fronts: separate panels with 4 mm gaps on a recessed carcass, a dark
    // handle-less groove under the worktop.
    const fronts = (x0, x1, y0, y1, zFace, cols, rows, mat) => {
      const gap = 0.004, w = (x1 - x0 - gap * (cols - 1)) / cols;
      for (let c = 0; c < cols; c++) {
        const r = rows[c % rows.length], hs = r.map(h => h * (y1 - y0 - gap * (r.length - 1)));
        let y = y0;
        hs.forEach(h => {
          const a = x0 + c * (w + gap);
          parts.push(box([a, y, zFace - 0.02], [a + w, y + h, zFace], mat, 'gf-interior', { bevel: 0.002 }));
          y += h + gap;
        });
      }
    };
    parts.push(box([1.57, FF1 + 0.02, -4.7], [5.95, 0.57, -4.2], 'poche', 'gf-interior'));
    parts.push(box([1.57, 0.57, -4.7], [5.95, 1.1, -4.14], 'walnut', 'gf-interior'));
    parts.push(box([1.55, FF1 + 0.02, -4.7], [1.57, 1.31, -4.1], 'walnut', 'gf-interior', { bevel: 0.002 }));
    parts.push(box([1.57, 1.25, -4.16], [5.95, 1.31, -4.14], 'poche', 'gf-interior'));
    fronts(1.57, 5.95, 0.575, 1.25, -4.12, 7, [[0.28, 0.33, 0.39], [0.28, 0.33, 0.39], [1], [1], [1], [1], [0.28, 0.33, 0.39]], 'walnut');
    // Viscont White from two neighbouring cuts of one bundle (K0534518,
    // K0534519), every piece laid with the waves running the same way. The
    // 4.45 m worktop is longer than a 3.3 m strip: two pieces with a joint
    // beside the tall column, as it would be made. The first piece is cut
    // round an undermount sink; its pattern runs on across the cut.
    const VW18 = 'viscont-white-K0534518', VW19 = 'viscont-white-K0534519';
    const topA = { src: VW18, plane: 'y', offset: [0.02, 0.15], scale: 0.97, area: { min: [1.5, 1.31, -4.7], max: [4.8, 1.35, -4.05] } };
    const topB = { src: VW19, plane: 'y', offset: [2.05, 0.15], scale: 0.97 };
    const sink = { x0: 3.7, x1: 4.5, z0: -4.55, z1: -4.2 };
    [[1.5, sink.x0, -4.7, -4.05], [sink.x1, 4.8, -4.7, -4.05], [sink.x0, sink.x1, -4.7, sink.z0], [sink.x0, sink.x1, sink.z1, -4.05]].forEach(([x0, x1, z0, z1]) => {
      parts.push(box([x0, 1.31, z0], [x1, 1.35, z1], 'viscont-white', 'gf-interior', { bevel: 0.004, object: 'kitchen-counter', photo: topA }));
    });
    parts.push(box([1.5, 1.27, -4.09], [4.8, 1.31, -4.05], 'viscont-white', 'gf-interior', { object: 'kitchen-counter', photo: topA }));
    parts.push(box([4.8, 1.31, -4.7], [5.95, 1.35, -4.05], 'viscont-white', 'gf-interior', { bevel: 0.004, object: 'kitchen-counter', photo: topB }));
    parts.push(box([4.8, 1.27, -4.09], [5.95, 1.31, -4.05], 'viscont-white', 'gf-interior', { object: 'kitchen-counter', photo: topB }));
    // Undermount stainless sink: a deep bowl just under the stone's cut.
    const t = 0.008, bowlTop = 1.31, bowlBottom = 1.12;
    [[sink.x0 - t, sink.x0, sink.z0 - t, sink.z1 + t], [sink.x1, sink.x1 + t, sink.z0 - t, sink.z1 + t],
      [sink.x0, sink.x1, sink.z0 - t, sink.z0], [sink.x0, sink.x1, sink.z1, sink.z1 + t]].forEach(([x0, x1, z0, z1]) => {
      parts.push(box([x0, bowlBottom, z0], [x1, bowlTop, z1], 'steel', 'gf-interior'));
    });
    parts.push(box([sink.x0 - t, bowlBottom - t, sink.z0 - t], [sink.x1 + t, bowlBottom, sink.z1 + t], 'steel', 'gf-interior'));
    cyl(parts, [(sink.x0 + sink.x1) / 2, bowlBottom, (sink.z0 + sink.z1) / 2], 0.045, 0.003, 'metal-dark', 'gf-interior');
    // Gooseneck mixer in dark metal.
    const fx = (sink.x0 + sink.x1) / 2, fz = -4.62;
    cyl(parts, [fx, 1.35, fz], 0.026, 0.02, 'metal', 'gf-interior');
    cyl(parts, [fx, 1.37, fz], 0.016, 0.3, 'metal', 'gf-interior');
    const arc = [];
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI - (k / 8) * Math.PI;
      arc.push([fx, 1.67 + Math.sin(a) * 0.1, fz + 0.1 + Math.cos(a) * 0.1]);
    }
    for (let k = 0; k < 8; k++) parts.push({ kind: 'beam', from: arc[k], to: arc[k + 1], width: 0.022, height: 0.022, mat: 'metal', group: 'gf-interior' });
    parts.push({ kind: 'beam', from: [fx, 1.67, fz + 0.2], to: [fx, 1.61, fz + 0.2], width: 0.024, height: 0.024, mat: 'metal', group: 'gf-interior' });
    parts.push({ kind: 'beam', from: [fx + 0.02, 1.52, fz], to: [fx + 0.09, 1.55, fz], width: 0.012, height: 0.012, mat: 'metal', group: 'gf-interior' });
    // Glass-ceramic hob set flush into the stone: thin black glass, four
    // quiet rings, a touch strip.
    parts.push(box([1.86, 1.35, -4.6], [2.64, 1.355, -4.14], 'glass-black', 'gf-interior', { bevel: 0.002 }));
    [[2.05, -4.46, 0.1], [2.45, -4.46, 0.085], [2.05, -4.27, 0.085], [2.45, -4.27, 0.1]].forEach(([x, z, r]) => {
      cyl(parts, [x, 1.3551, z], r, 0.0006, 'hob-ring', 'gf-interior');
      cyl(parts, [x, 1.3551, z], r - 0.006, 0.0009, 'glass-black', 'gf-interior');
    });
    parts.push(box([2.14, 1.3551, -4.185], [2.36, 1.3556, -4.165], 'hob-ring', 'gf-interior'));
    [[1.5, 3.0, 2.35], [3.0, 5.2, 1.55], [5.2, 5.95, 2.35]].forEach(([x0, x1, top]) => {
      parts.push(box([x0, 1.35, -4.7], [x1, top, -4.68], 'viscont-white', 'gf-interior', { object: 'kitchen-backsplash' }));
    });
    parts.push(box([2.95, 1.55, -4.85], [5.25, 1.605, -4.62], 'viscont-white', 'gf-interior', { bevel: 0.004, object: 'kitchen-backsplash' }));
    // Wall units: a carcass with separate doors, a light strip underneath,
    // the hood's filter set into the unit over the hob.
    [[1.5, 3.0, 3], [5.2, 5.95, 1]].forEach(([x0, x1, cols]) => {
      parts.push(box([x0, 2.35, -4.7], [x1, 3.2, -4.38], 'cabinet', 'gf-interior'));
      fronts(x0 + 0.002, x1 - 0.002, 2.352, 3.198, -4.36, cols, [[1]], 'cabinet');
      parts.push(box([x0 + 0.05, 2.335, -4.46], [x1 - 0.05, 2.35, -4.41], 'lamp', 'gf-interior'));
    });
    parts.push(box([1.95, 2.338, -4.66], [2.55, 2.35, -4.47], 'steel', 'gf-interior'));
    // Tall column: a drawer, two built-in ovens with steel handles, a door.
    parts.push(box([5.95, FF1 + 0.02, -4.7], [6.7, 3.0, -4.14], 'cabinet', 'gf-interior'));
    parts.push(box([5.955, 0.575, -4.14], [6.695, 1.03, -4.12], 'cabinet', 'gf-interior', { bevel: 0.002 }));
    parts.push(box([5.955, 2.12, -4.14], [6.695, 2.995, -4.12], 'cabinet', 'gf-interior', { bevel: 0.002 }));
    [[1.05, 1.62], [1.66, 2.08]].forEach(([y0, y1]) => {
      parts.push(box([5.975, y0, -4.14], [6.675, y1, -4.115], 'glass-black', 'gf-interior', { bevel: 0.003 }));
      parts.push({ kind: 'beam', from: [6.03, y1 - 0.05, -4.09], to: [6.62, y1 - 0.05, -4.09], width: 0.016, height: 0.016, mat: 'steel', group: 'gf-interior' });
    });
    // Island with stone waterfall ends, and the raised bar on its south side.
    // The ends fold the island top's pattern down over its edges (a mitred
    // waterfall), so the stone reads as one piece turning the corner.
    const isl = { ox: 0.08, s: 0.92, len: 3.1, drop: 1.29 - (FF1 + 0.02) };
    parts.push(box([2.35, 1.29, -3.15], [5.45, 1.35, -2.15], 'viscont-white', 'gf-interior', {
      bevel: 0.005, object: 'kitchen-island', photo: { src: VW19, plane: 'y', offset: [isl.ox, 0], scale: isl.s } }));
    parts.push(box([2.35, FF1 + 0.02, -3.15], [2.41, 1.29, -2.2], 'viscont-white', 'gf-interior', {
      object: 'kitchen-island', photo: { src: VW19, plane: 'x', normal: -1, rotate: 90, mirror: true, offset: [isl.ox, 0], scale: isl.s } }));
    parts.push(box([5.39, FF1 + 0.02, -3.15], [5.45, 1.29, -2.2], 'viscont-white', 'gf-interior', {
      object: 'kitchen-island', photo: { src: VW19, plane: 'x', normal: 1, rotate: 270, mirror: true, offset: [isl.ox + (isl.len - isl.drop) * isl.s, 0], scale: isl.s } }));
    parts.push(box([2.45, FF1 + 0.02, -3.05], [5.35, 1.29, -2.25], 'walnut', 'gf-interior'));
    put(0, 0, 0, k => k.flute({ plane: 'z', at: -2.25, normal: 1, a: [2.46, 5.34], b: [F, 1.27], pitch: 0.06, depth: 0.018 }, 'walnut'), 0);   // its fluted back, behind the stools
    const bar = { src: VW18, scale: 0.92 };
    parts.push(box([2.35, 1.5, -2.15], [5.45, 1.55, -1.7], 'viscont-white', 'gf-interior', {
      bevel: 0.005, object: 'kitchen-bar', photo: Object.assign({ plane: 'y', rotate: 180, offset: [0.1, 0.05] }, bar) }));
    parts.push(box([2.35, 1.35, -2.2], [5.45, 1.5, -2.15], 'viscont-white', 'gf-interior', {
      object: 'kitchen-bar', photo: Object.assign({ plane: 'z', normal: -1, offset: [0.1, 0.55] }, bar) }));
    [[2.35, -1], [5.39, 1]].forEach(([x, normal]) => parts.push(box([x, FF1 + 0.02, -2.15], [x + 0.06, 1.5, -1.7], 'viscont-white', 'gf-interior', {
      object: 'kitchen-bar', photo: Object.assign({ plane: 'x', normal, rotate: 90, offset: [normal < 0 ? 0.1 : 1.6, 0.05] }, bar) })));
    // Bar stools: a slim bronze frame with a ring for the feet, a leather seat and a bent back.
    [3.1, 3.9, 4.7].forEach((x, i) => put(x, -1.36, Math.PI + (i - 1) * 0.12, k => k.stool(0.7)));

    // ---- staircase ------------------------------------------------------------------------
    // Treads and risers of Sahara Noir (the owner, 2026-11-08: a marble stair), black marble
    // with white and gold veins, each piece cut from its own place on a real slab -- the
    // first flight and the landing from one slab, the second flight from the next -- on a
    // smooth monolithic body, a stringer of the same stone along the open side, a glass
    // balustrade with a timber handrail, step lights in the stone wall.
    for (let i = 0; i < STAIR.risers; i++) {
      const top = stairTop(i), zFront = stairFront(i), zBack = stairBack(i);
      const object = i < 3 ? 'staircase-steps' : 'staircase';
      const first = i <= STAIR.landingAfter;
      const src = first ? 'sahara-noir-M0598743' : 'sahara-noir-M0598744', k = first ? i : i - STAIR.landingAfter - 1;
      const depth = zFront + 0.03 - zBack;
      const tread = { src, plane: 'y', offset: [(k % 2) * 1.6, Math.min(0.05 + Math.floor(k / 2) * 0.36, 1.8 - depth)], mirror: i % 3 === 2 };
      const riser = { src, plane: 'z', normal: 1, offset: [(k % 2) * 1.6 + 0.1, 0.1 + (k % 9) * 0.19], mirror: i % 3 === 1 };
      parts.push(box([STAIR.x0, top - 0.05, zBack], [STAIR.x1, top, zFront + 0.03], 'sahara-noir', 'stair', { bevel: 0.006, object, photo: tread }));
      parts.push(box([STAIR.x0, top - RISE, zFront - 0.02], [STAIR.x1, top - 0.05, zFront], 'sahara-noir', 'stair', { object, photo: riser }));
      parts.push(box([STAIR.x0 + 0.02, FF1, zBack], [STAIR.x1 - 0.02, top - 0.05, zFront - 0.02], 'walnut', 'stair'));
      // Fluted walnut under the flight, step by step; its uneven top stays behind the stringer.
      if (top - 0.06 > FF1 + 0.12) kit.put('stair', [0, 0, 0], 0, k => k.flute({ plane: 'x', at: STAIR.x1 - 0.02, normal: 1, a: [zBack, zFront], b: [FF1 + 0.02, top - 0.06], pitch: 0.075, depth: 0.028 }, 'walnut'));
      if (i % 2 === 1 && i !== STAIR.landingAfter && top < SLAB - 0.3) {
        const zc = (zFront + zBack) / 2;
        parts.push(box([-6.668, top + 0.18, zc - 0.12], [-6.655, top + 0.22, zc + 0.12], 'lamp', 'stair'));
      }
    }
    const L = STAIR.landingAfter, last = STAIR.risers - 1, xs = STAIR.x1 + 0.03;
    const flights = [
      [[stairFront(0) + STAIR.going + 0.03, FF1], [stairFront(L) + 0.03, stairTop(L)]],
      [[stairFront(L + 1) + STAIR.going + 0.03, stairTop(L)], [stairFront(last) + 0.03, stairTop(last)]],
    ];
    flights.forEach(([[z0, y0], [z1, y1]]) => {
      parts.push({ kind: 'beam', from: [xs, y0 - 0.12, z0], to: [xs, y1 - 0.12, z1], width: 0.06, height: 0.34, mat: 'sahara-noir', group: 'stair' });
      parts.push({ kind: 'beam', from: [xs + 0.005, y0 + 0.52, z0], to: [xs + 0.005, y1 + 0.52, z1], width: 0.015, height: 0.86, mat: 'glass', group: 'stair' });
      parts.push({ kind: 'beam', from: [xs + 0.005, y0 + 0.97, z0], to: [xs + 0.005, y1 + 0.97, z1], width: 0.05, height: 0.05, mat: 'walnut', group: 'stair' });
    });
    const landTop = stairTop(L), landBack = stairBack(L), landFront = stairFront(L) + 0.03;
    parts.push(box([STAIR.x1, landTop - 0.3, landBack], [STAIR.x1 + 0.06, landTop + 0.02, landFront], 'sahara-noir', 'stair', { bevel: 0.006 }));
    parts.push(box([xs - 0.003, landTop + 0.09, landBack + 0.005], [xs + 0.012, landTop + 0.95, landFront - 0.005], 'glass', 'stair'));
    parts.push(box([xs - 0.02, landTop + 0.945, landBack], [xs + 0.03, landTop + 0.995, landFront], 'walnut', 'stair'));
    // The stone wall the stair climbs along.
    clad(parts, {
      plane: 'x', at: -6.7, normal: 1, depth: 0.036, a: [STAIR_END, 4.7], b: [FF1 + 0.02, SLAB], origin: [STAIR_END, FF1 + 0.02],
      module: [1.5, 0.75], stagger: 0.5, gap: 0.005, chamfer: 0.005, mat: 'limestone', group: 'gf-interior', object: 'staircase-wall',
    });

    // ---- slabs ---------------------------------------------------------------------------------
    // Upper floor slab with the stair void; the terrace roof over the east wing.
    [
      [[UF.x0, SLAB, 3.4], [UF.x1, FF2, FRAME - 0.1]],
      [[UF.x0, SLAB, UF.z0], [UF.x1, FF2, STAIR_END]],
      [[UF.x0, SLAB, STAIR_END], [-6.664, FF2, 3.4]],   // the void's edge is flush with the stair wall's stone face
      [[-3.5, SLAB, STAIR_END], [UF.x1, FF2, 3.4]],
    ].forEach(([min, max]) => parts.push(box(min, max, 'graphite', 'uf-floor')));
    // Stone belt round the slab edge, a timber soffit with downlights under
    // the cantilever and in the entrance niche.
    // The belt is a stone fascia round the slab edge that drops 3 cm below
    // the soffit as a drip edge (its underside never shares the slab's).
    const belt = { bevel: 0.01 }, beltLow = SLAB - 0.03;
    // It stays within the upper walls' thickness (bw), so it never shows
    // inside the rooms; the timber soffit runs up to it.
    const bw = 0.2;
    parts.push(box([UF.x0 - 0.04, beltLow, UF.z0 - 0.04], [UF.x0 + bw, FF2 + 0.06, FRAME + 0.04], 'limestone-light', 'uf-floor', belt));
    parts.push(box([UF.x0 + bw, beltLow, FRAME - bw], [UF.x1 + 0.04, FF2 + 0.06, FRAME + 0.04], 'limestone-light', 'uf-floor', belt));
    parts.push(box([UF.x0 + bw, beltLow, UF.z0 - 0.04], [UF.x1 + 0.04, FF2 + 0.06, UF.z0 + bw], 'limestone-light', 'uf-floor', belt));
    parts.push(box([UF.x1 - bw, beltLow, GF.z1], [UF.x1 + 0.04, FF2 + 0.06, FRAME - bw], 'limestone-light', 'uf-floor', belt));
    // The frame's floor before the glass, stone slabs.
    clad(parts, { plane: 'y', at: FF2, normal: 1, depth: 0.02, a: [UF.x0 + bw, UF.x1 - bw], b: [UF.z1, FRAME - bw], module: [1.4, 0.8], gap: 0.005, chamfer: 0.004, mat: 'paving', group: 'uf-floor', bed: false });
    parts.push(box([UF.x0 + bw, SLAB - 0.025, GF.z1], [UF.x1 - bw, SLAB, FRAME - bw], 'walnut', 'uf-floor'));
    parts.push(box([UF.x0 + bw, SLAB - 0.025, UF.z0 + bw], [GF.x0, SLAB, GF.z1], 'walnut', 'uf-floor'));
    parts.push(box([-3.2, SLAB - 0.025, 3.0], [-0.4, SLAB, GF.z1], 'walnut', 'uf-floor'));
    const downlight = (x, z) => parts.push(box([x - 0.07, SLAB - 0.03, z - 0.07], [x + 0.07, SLAB - 0.024, z + 0.07], 'lamp', 'uf-floor'));
    [-7.4, -5.9, -4.4, 0.6, 2.1].forEach(x => downlight(x, 5.65));
    [-7.4, -4.6, -1.8, 1.0].forEach(x => downlight(x, 6.8));
    [3.55, 4.4].forEach(z => downlight(-1.8, z));
    [-3.5, -1.0, 1.5, 4.0].forEach(z => downlight(-7.75, z));

    // GF roof terrace: stone paving, a stone coping, a glass railing.
    parts.push(box([UF.x1, SLAB, GF.z0], [GF.x1, FF2, GF.z1], 'graphite', 'gf-roof'));
    clad(parts, {
      plane: 'y', at: FF2, normal: 1, depth: 0.02, a: [UF.x1, GF.x1 - 0.1], b: [GF.z0 + 0.1, GF.z1 - 0.1], module: [1.0, 1.0],
      gap: 0.005, chamfer: 0.004, mat: 'paving', group: 'gf-roof', bed: false,
    });
    parts.push(box([GF.x1 - 0.1, SLAB, GF.z0 - 0.06], [GF.x1 + 0.06, FF2 + 0.1, GF.z1 + 0.06], 'limestone-light', 'gf-roof', belt));
    parts.push(box([UF.x1, SLAB, GF.z1 - 0.1], [GF.x1 - 0.1, FF2 + 0.1, GF.z1 + 0.06], 'limestone-light', 'gf-roof', belt));
    parts.push(box([UF.x1, SLAB, GF.z0 - 0.06], [GF.x1 - 0.1, FF2 + 0.1, GF.z0 + 0.1], 'limestone-light', 'gf-roof', belt));
    // Balustrade on every open edge of the terrace (south, east, north; the
    // west edge is the upper floor's wall): frameless smoky glass panels in
    // a slim dark metal shoe that sits on the stone coping, a thin dark top
    // rail, no posts. Centred on the coping, so it never overhangs the facade.
    const rail = { c: 0.02, shoe: FF2 + 0.1, top: FF2 + 1.12 };
    const zs = GF.z1 - rail.c, zn = GF.z0 + rail.c, xe = GF.x1 - rail.c;
    const railRun = (axis, at, u0, u1, capEnds) => {
      const B = (a0, a1, y0, y1, half) => (axis === 'x'
        ? [[a0, y0, at - half], [a1, y1, at + half]]
        : [[at - half, y0, a0], [at + half, y1, a1]]);
      const push = (spec, mat) => parts.push(box(spec[0], spec[1], mat, 'gf-roof'));
      const e0 = capEnds[0], e1 = capEnds[1];
      push(B(u0 + e0 * 0.035, u1 + e1 * 0.035, rail.shoe, rail.shoe + 0.1, 0.035), 'metal-dark');
      push(B(u0 + e0 * 0.0225, u1 + e1 * 0.0225, rail.top - 0.04, rail.top, 0.0225), 'metal-dark');
      // Glass stops just short of the neighbouring run's glass at a corner.
      const g0 = u0 + (e0 ? 0.012 : 0), g1 = u1 - (e1 ? 0.012 : 0);
      const n = Math.max(1, Math.ceil((g1 - g0) / 1.6)), gap = 0.012, w = (g1 - g0 - gap * (n - 1)) / n;
      for (let k = 0; k < n; k++) {
        const a = g0 + k * (w + gap);
        push(B(a, a + w, rail.shoe + 0.04, rail.top - 0.04, 0.008), 'glass-smoke');
      }
    };
    // South and north runs own the corners (their shoe and rail run past
    // the east run's centre line); the east run stops between them.
    railRun('x', zs, UF.x1, xe, [0, 1]);
    railRun('x', zn, UF.x1, xe, [0, 1]);
    railRun('z', xe, zn, zs, [1, -1]);

    // ---- upper floor: cantilevered stone volume --------------------------------------------
    // Large limestone panels in stack bond, deep limestone window surrounds
    // with near-black stone sills, a stone cornice.
    const ufClad = { module: [0.8, 1.6], gap: 0.008, chamfer: 0.006 };
    const ufLayers = [{ t: 0.06, mat: 'limestone', clad: ufClad }, { t: 0.2, mat: 'plaster' }];
    const ufFrame = { width: 0.2, depth: 0.36, mat: 'limestone-light' };
    // Two long windows, set back inside the frame, over a parapet of fluted limestone.
    const w1 = { u0: -7.85, u1: -1.5, v0: 4.6, v1: 6.62, glass: true };
    const w2 = { u0: -0.5, u1: 2.85, v0: 4.6, v1: 6.62, glass: true };
    const ufSouth = { axis: 'z', outer: UF.z1, inward: -1, u: [UF.x0, UF.x1], v: [FF2, TOP], group: 'uf-south', layers: ufLayers, cap: true, openings: [w1, w2], cladTrim: [0.06, 0.06], coreTrim: [0.26, 0.26] };
    wall(parts, ufSouth);
    [w1, w2].forEach(o => surround(parts, ufSouth, o, Object.assign({ sill: { h: 0.08, mat: 'steel-grey', object: 'exterior-sills' } }, ufFrame)));
    [w1, w2].forEach(o => {
      const n = Math.round((o.u1 - o.u0) / 1.6);
      for (let k = 1; k < n; k++) { const x = o.u0 + (o.u1 - o.u0) * k / n; parts.push(box([x - 0.05, 4.604, UF.z1 - 0.08], [x + 0.05, 6.616, UF.z1 + 0.27], 'limestone-light', 'uf-south', { bevel: 0.01 })); }
    });
    kit.put('uf-south', [0, 0, 0], 0, k => {
      k.flute({ plane: 'z', at: UF.z1, normal: 1, a: [UF.x0 + 0.3, UF.x1 - 0.3], b: [FF2 + 0.021, 4.519], pitch: 0.12, depth: 0.055 }, 'limestone');
      [[-7.8, -7.05], [-2.15, -1.5]].forEach(([a, c], i) => k.drape([a, 6.1], [c, 6.1], FF2 + 0.03, TOP - 0.03, 7, 0.045, 'linen', i));
      [[-0.42, 0.1], [2.25, 2.85]].forEach(([a, c], i) => k.drape([a, 6.12], [c, 6.12], 4.68, TOP - 0.03, 6, 0.04, 'linen', i + 3));
    });
    const bathWindow = { u0: -3.6, u1: -1.6, v0: 4.6, v1: 6.1, glass: true };
    const terraceDoor = { u0: 1.0, u1: 4.6, v0: FF2, v1: 6.45, glass: true };   // opens onto the terrace only
    const ufEast = { axis: 'x', outer: UF.x1, inward: -1, u: [UF.z0, UF.z1], v: [FF2, TOP], group: 'uf-east', layers: ufLayers, cap: true, openings: [bathWindow, terraceDoor], coreTrim: [0.06, 0.06] };
    wall(parts, ufEast);
    surround(parts, ufEast, bathWindow, Object.assign({ sill: { h: 0.08, mat: 'steel-grey' } }, ufFrame));
    surround(parts, ufEast, terraceDoor, ufFrame);
    wall(parts, { axis: 'z', outer: UF.z0, inward: 1, u: [UF.x0, UF.x1], v: [FF2, TOP], group: 'uf-north', layers: ufLayers, cap: true, cladTrim: [0.06, 0.06], coreTrim: [0.26, 0.26] });
    const westWindow = { u0: -1.0, u1: 3.0, v0: 4.4, v1: 6.4, glass: true };
    const ufWest = { axis: 'x', outer: UF.x0, inward: 1, u: [UF.z0, UF.z1], v: [FF2, TOP], group: 'uf-west', layers: ufLayers, cap: true, openings: [westWindow], coreTrim: [0.06, 0.06] };
    wall(parts, ufWest);
    surround(parts, ufWest, westWindow, Object.assign({ sill: { h: 0.08, mat: 'steel-grey' } }, ufFrame));

    // Roof: one crisp slab the size of the frame, its sides coming down to the belt; a warm
    // walnut ceiling with a line of light before the glass; a skylight over the stair.
    {
      const x0 = UF.x0 - 0.04, x1 = UF.x1 + 0.04, z0 = UF.z0 - 0.04, z1 = FRAME + 0.04, H = TOP + 0.3, edge = { bevel: 0.012 };
      parts.push(box([UF.x0 + 0.3, TOP, UF.z0 + 0.3], [UF.x1 - 0.3, TOP + 0.2, UF.z1 - 0.3], 'graphite', 'roof'));
      parts.push(box([x0, TOP, UF.z1 - 0.3], [x1, H, z1], 'limestone-light', 'roof', edge));
      parts.push(box([x0, TOP, z0], [x1, H, UF.z0 + 0.3], 'limestone-light', 'roof', edge));
      parts.push(box([x0, TOP, UF.z0 + 0.3], [UF.x0 + 0.3, H, UF.z1 - 0.3], 'limestone-light', 'roof', edge));
      parts.push(box([UF.x1 - 0.3, TOP, UF.z0 + 0.3], [x1, H, UF.z1 - 0.3], 'limestone-light', 'roof', edge));
      [[x0, UF.x0 + 0.24], [UF.x1 - 0.24, x1]].forEach(([a, c]) => parts.push(box([a, FF2 + 0.06, UF.z1 + 0.001], [c, TOP, z1], 'limestone-light', 'roof', edge)));
      parts.push(box([UF.x0 + 0.24, TOP - 0.03, UF.z1 + 0.001], [UF.x1 - 0.24, TOP, FRAME - 0.12], 'walnut', 'roof'));
      parts.push(box([UF.x0 + 0.4, TOP - 0.042, UF.z1 + 0.5], [UF.x1 - 0.4, TOP - 0.03, UF.z1 + 0.54], 'lamp', 'roof'));
      const sky = { x0: -6.4, x1: -3.9, z0: -2.3, z1: 2.9 };
      [[sky.x0, sky.x1, sky.z0, sky.z0 + 0.08], [sky.x0, sky.x1, sky.z1 - 0.08, sky.z1], [sky.x0, sky.x0 + 0.08, sky.z0 + 0.08, sky.z1 - 0.08], [sky.x1 - 0.08, sky.x1, sky.z0 + 0.08, sky.z1 - 0.08]]
        .forEach(([a, c, d, e]) => parts.push(box([a, TOP + 0.2, d], [c, TOP + 0.42, e], 'metal-dark', 'roof')));
      parts.push(box([sky.x0 + 0.08, TOP + 0.36, sky.z0 + 0.08], [sky.x1 - 0.08, TOP + 0.38, sky.z1 - 0.08], 'glass', 'roof'));
    }

    // ---- upper floor interior ----------------------------------------------------------------
    const ufIn = { x0: UF.x0 + 0.26, x1: UF.x1 - 0.26, z0: UF.z0 + 0.26, z1: UF.z1 - 0.26 };
    [
      [[ufIn.x0, ufIn.x1], [3.4, ufIn.z1]],
      [[ufIn.x0, -6.7], [STAIR_END, 3.4]],
      [[-3.5, ufIn.x1], [-0.87, 3.4]],
      [[-3.5, -1.07], [STAIR_END, -0.87]],
      [[ufIn.x0, -1.07], [ufIn.z0, STAIR_END]],
    ].forEach(([a, b]) => clad(parts, Object.assign({
      plane: 'y', at: FF2, normal: 1, depth: 0.02, a, b, origin: [ufIn.x0, ufIn.z0],
      mat: 'wood-floor', group: 'uf-interior', bed: false,
    }, BOARD)));
    // Glass guard round the stair void.
    parts.push(box([-3.52, FF2, STAIR_END], [-3.5, FF2 + 1.0, 3.4], 'glass', 'uf-interior'));
    parts.push(box([-6.7, FF2, 3.4], [-3.5, FF2 + 1.0, 3.42], 'glass', 'uf-interior'));
    parts.push(box([-3.53, FF2 + 1.0, STAIR_END], [-3.49, FF2 + 1.04, 3.43], 'metal', 'uf-interior'));
    parts.push(box([-6.7, FF2 + 1.0, 3.39], [-3.53, FF2 + 1.04, 3.43], 'metal', 'uf-interior'));

    // ---- bathroom (upper floor, north-east corner) -------------------------------------------
    const bx1 = ufIn.x1, bz0 = ufIn.z0;
    parts.push(box([-1.07, FF2, bz0], [-0.93, TOP, -0.8], 'plaster', 'uf-interior'));
    parts.push(box([-1.07, TOP, bz0], [-0.93, TOP + 0.012, -0.8], 'poche', 'uf-interior'));
    wall(parts, { axis: 'z', outer: -0.73, inward: -1, u: [-0.93, bx1], v: [FF2, TOP], group: 'bath-south', cap: true,
      layers: [{ t: 0.14, mat: 'plaster' }], openings: [{ u0: -0.5, u1: 0.5, v0: FF2, v1: 5.9 }] });
    // The floor in large Calacatta Nova slabs (3 x 3), cut from the same
    // two slabs as the wall; the veins all run one way.
    const C09 = 'calacatta-nova-P0585309', C10 = 'calacatta-nova-P0585310';
    const tile = (src, x, rotate) => ({ src, rotate: rotate || 0, offset: [x, 0.17] });
    clad(parts, {
      plane: 'y', at: FF2, normal: 1, depth: 0.02, a: [-0.93, bx1], b: [bz0, -0.87], module: [(bx1 + 0.93) / 3, (-0.87 - bz0) / 3],
      gap: 0.003, chamfer: 0.003, mat: 'calacatta-nova', group: 'uf-interior', object: 'bath-floor', bed: false,
      photos: [
        tile(C09, 0.01), tile(C10, 1.4, 180), tile(C09, 1.4),
        tile(C10, 0.01), tile(C09, 0.7), tile(C10, 0.01, 180),
        tile(C09, 1.4, 180), tile(C10, 1.4), tile(C09, 0.01, 180),
      ],
    });
    // Calacatta Nova on the vanity wall, the panels cut from two slabs of one
    // bundle (P0585309 / P0585310): neighbouring panels are neighbouring
    // pieces of the same slab, so the soft veins run on across the joints.
    const cw = (bx1 + 0.93) / 4 * 0.97;
    const panel = (src, x, rotate) => ({ src, rotate: rotate || 0, offset: [x, 0.02], scale: 0.97 });
    clad(parts, {
      plane: 'z', at: bz0, normal: 1, depth: 0.036, a: [-0.93, bx1], b: [FF2 + 0.02, TOP], module: [(bx1 + 0.93) / 4, (TOP - FF2 - 0.02) / 2],
      gap: 0.004, chamfer: 0.004, mat: 'calacatta-nova', group: 'uf-interior', object: 'bath-wall',
      photos: [
        panel(C09, 0.04), panel(C09, 0.04 + cw), panel(C10, 0.04), panel(C10, 0.04 + cw),
        panel(C10, 0.7 + cw, 180), panel(C10, 0.7, 180), panel(C09, 0.7 + cw, 180), panel(C09, 0.7, 180),
      ],
    });
    const wf = bz0 + 0.036;   // face of the stone wall
    // Floating vanity: a thick stone counter, two stone bowls, timber drawers.
    parts.push(box([0.3, 4.55, wf], [2.9, 4.61, -4.15], 'calacatta-nova', 'uf-interior', { bevel: 0.006, object: 'bath-counter', photo: { src: C10, plane: 'y', offset: [0.15, 0.9] } }));
    parts.push(box([0.4, 4.17, wf], [2.8, 4.55, -4.2], 'walnut', 'uf-interior', { bevel: 0.006 }));
    const uput = (x, z, yaw, make, y = FF2 + 0.02) => kit.put('uf-interior', [x, y, z], yaw, make);
    uput(0, 0, 0, k => k.flute({ plane: 'z', at: -4.2, normal: 1, a: [0.41, 2.79], b: [4.18, 4.54], pitch: 0.05, depth: 0.014 }, 'walnut'), 0);
    // Two turned bowls, taps out of the wall, two round mirrors with light behind them.
    [0.95, 2.25].forEach(x => {
      uput(x, -4.42, 0, k => {
        k.lathe([0, 0, 0], [[0, 0], [0.12, 0], [0.17, 0.03], [0.215, 0.11], [0.22, 0.135], [0.205, 0.137], [0.19, 0.11], [0.13, 0.045], [0, 0.035]], 'ceramic', 56);
        k.tube([[0, 0.3, wf + 4.42], [0, 0.3, wf + 4.54], [0, 0.29, wf + 4.6], [0, 0.23, wf + 4.61]], 0.011, 'bronze', { smooth: 14 });
        k.tube([[0.12, 0.3, wf + 4.42], [0.12, 0.3, wf + 4.47]], 0.018, 'bronze');
      }, 4.61);
      uput(x, wf, 0, k => {
        k.pad([0, 0, 0], { w: 0.86, d: 0.86, round: true, seg: 72 }, 0.012, 0.004, 0, 'lamp', [{ pitch: Q }]);
        k.pad([0, 0, 0], { w: 0.82, d: 0.82, round: true, seg: 72 }, 0.016, 0.004, 0, 'mirror', [{ pitch: Q }, { move: [0, 0, 0.016] }]);
      }, 5.42);
    });
    uput(1.4, -4.44, 0, k => { k.vase([0, 0, 0], 0.2, 0.05, 'clay', 'bottle'); k.pad([0.17, 0, 0.05], { w: 0.08, d: 0.08, round: true }, 0.1, 0.01, 0, 'concrete'); }, 4.61);
    // A free-standing bath by the window, its tap from the floor; a stool with towels; the WC.
    uput(2.2, -2.15, 0, k => {
      k.form([0, 0, 0], { w: 0.82, d: 1.72, corner: 0.39 }, [[0.41, 0], [0.13, 0], [0.11, 0.015], [0.05, 0.28], [0.005, 0.54], [0, 0.57], [0.006, 0.582], [0.024, 0.585], [0.036, 0.57], [0.06, 0.45], [0.11, 0.2], [0.16, 0.14], [0.41, 0.125]], 'ceramic');
      k.tube([[-0.5, 0, 0.35], [-0.5, 0.86, 0.35], [-0.47, 0.95, 0.35], [-0.38, 0.97, 0.35], [-0.27, 0.95, 0.35], [-0.24, 0.88, 0.35]], 0.014, 'bronze', { smooth: 24 });
      k.lathe([-0.5, 0, 0.35], [[0, 0], [0.05, 0], [0.05, 0.012], [0, 0.014]], 'bronze', 28);
    });
    uput(1.3, -1.35, 0.3, k => { k.pebbleTable(0.36, 0.34, 0.42, 'oak', true); [0, 1].forEach(i => k.rbox([-0.13, 0.42 + i * 0.055, -0.1], [0.13, 0.475 + i * 0.055, 0.1], 0.025, i ? 'clay' : 'sheet')); });
    uput(-0.93, -2.42, Q, k => {
      k.form([0, 0.16, 0.3], { w: 0.37, d: 0.54, corner: 0.17 }, [[0.185, 0], [0.07, 0], [0.03, 0.06], [0, 0.2], [0.004, 0.235], [0.02, 0.245], [0.185, 0.25]], 'ceramic');
      k.rbox([-0.12, 0.92, 0], [0.12, 1.06, 0.012], 0.004, 'bronze');
    });
    // Walk-in shower: a Calacatta Nova panel, a glass screen, a rain head.
    clad(parts, {
      plane: 'x', at: -0.93, normal: 1, depth: 0.036, a: [wf, -3.0], b: [FF2 + 0.02, 6.3], module: [(-3.0 - wf) / 2, (6.3 - FF2 - 0.02) / 2],
      gap: 0.004, chamfer: 0.004, mat: 'calacatta-nova', group: 'uf-interior',
    });
    parts.push(box([0.1, FF2 + 0.02, wf], [0.112, 6.0, -3.2], 'glass', 'uf-interior'));
    parts.push(box([0.094, 6.0, wf], [0.118, 6.03, -3.2], 'metal', 'uf-interior'));
    parts.push(box([-0.85, FF2 + 0.02, -3.12], [0.0, FF2 + 0.024, -3.06], 'metal-dark', 'uf-interior'));
    parts.push({ kind: 'beam', from: [-0.89, 6.45, -3.95], to: [-0.42, 6.45, -3.95], width: 0.02, height: 0.02, mat: 'metal', group: 'uf-interior' });
    cyl(parts, [-0.42, 6.42, -3.95], 0.14, 0.015, 'metal', 'uf-interior');
    // Stone sill in the east window, on the east wall cut at sill height
    // (the wall itself is hidden in the bathroom's cut-away view).
    parts.push(box([bx1 + 0.005, FF2, bz0], [UF.x1 - 0.005, 4.55, -0.87], 'plaster', 'uf-interior'));
    parts.push(box([3.36, 4.55, bz0], [UF.x1 - 0.005, 4.562, -0.87], 'poche', 'uf-interior'));
    parts.push(box([2.95, 4.55, -3.7], [3.36, 4.605, -1.5], 'calacatta-nova', 'uf-interior', { bevel: 0.005, object: 'bath-sill' }));

    // ---- the upper floor furnished ----------------------------------------------------
    // A bedroom suite behind a partition (the bathroom is its en-suite), a
    // dressing room along the north wall, a reading corner by the west
    // window, a study and a small lounge on the south side.
    const F2 = FF2 + 0.02, U = 'uf-interior';
    const urbox = (min, max, r, mat) => parts.push({ kind: 'rbox', min, max, radius: Math.min(r, ...[0, 1, 2].map(i => (max[i] - min[i]) / 2)), mat, group: U });

    // The bedroom's partition (a door by the bathroom's door).
    wall(parts, { axis: 'x', outer: -1.07, inward: 1, u: [-0.8, ufIn.z1], v: [FF2, TOP], group: U, cap: true,
      layers: [{ t: 0.14, mat: 'plaster' }], openings: [{ u0: -0.55, u1: 0.45, v0: FF2, v1: 5.9 }] });

    // Bedroom: a wall of Panda behind the bed (a showroom object, the owner, 2026-11-08: Italian
    // marble in large format, not in pieces) -- two consecutive slabs of one bundle (P0471513,
    // P0471514), each hung on its end the whole width of its half of the wall, to 2.5 m, and
    // turned the way that makes the white band run on across the joint as one picture (a
    // bookmatch; the edges at the joint were compared on the photographs). An upholstered bed
    // against it, facing the terrace door; a stone sill in the south window.
    {
      const spec = { plane: 'x', at: -0.93, normal: 1, depth: 0.036, a: [0.8, 4.65], b: [F2, F2 + 2.5], origin: [0.8, F2],
        module: [3.85 / 2, 2.5], gap: 0.003, chamfer: 0.003, mat: 'panda', group: U, object: 'bedroom-wall' };
      // The slab at the viewer's left (the higher z) is the second one, its photo turned 90 degrees; the
      // one at the right the first, turned 270: their photographed edges meet at the joint.
      spec.photos = claddingSlabs(spec).map((r, i) => (i === 0
        ? { src: 'panda-P0471513', rotate: 270, scale: 0.93, offset: [0.115, 0] }
        : { src: 'panda-P0471514', rotate: 90, scale: 0.93, offset: [0, 0] }));
      clad(parts, spec);
    }
    parts.push(box([-0.93, 4.6, 5.96], [2.85, 4.66, 6.3], 'limestone-light', U, { bevel: 0.006, object: 'bedroom-sill' }));
    uput(0.95, 2.93, 0, k => k.pad([0, 0, 0], { w: 3.3, d: 3.75, corner: 0.5 }, RUG, 0.004, 0, 'rug'));
    uput(-0.892, 2.925, Q, k => {
      // A long headboard in upright channels of leather; the bed on a walnut platform, made up with a cover, a throw and pillows.
      for (let i = 0; i < 14; i++) k.rbox([-1.47 + i * 0.21, 0.02, 0], [-1.262 + i * 0.21, 1.12, 0.1], 0.045, 'leather');
      k.pad([0, 0.07, 1.13], { w: 2.04, d: 2.1, corner: 0.08 }, 0.15, 0.03, 0, 'walnut');
      k.rbox([-0.85, 0, 0.3], [0.85, 0.07, 1.95], 0.004, 'bronze');
      k.pad([0, 0.22, 1.12], { w: 1.84, d: 1.98, corner: 0.1 }, 0.27, 0.06, 0.012, 'sheet');
      k.cover([0, 0.525, 1.42], { w: 1.94, d: 1.44, drop: 0.29, seed: 1 }, 'sheet');
      k.cover([0, 0.553, 1.935], { w: 2.05, d: 0.56, drop: 0.31, folds: 0.01, seed: 4 }, 'clay');
      [-0.46, 0.46].forEach((x, i) => {
        k.pillow([x, 0.62, 0.24], [0.76, 0.2, 0.52], 'sheet', [{ pitch: 1.12 }], i);
        k.pillow([x * 0.96, 0.6, 0.42], [0.68, 0.18, 0.46], 'boucle-light', [{ pitch: 0.98 }], i + 2);
      });
      k.pillow([0, 0.58, 0.6], [0.8, 0.16, 0.34], 'velvet', [{ pitch: 0.95 }], 6);
    });
    [1.62, 4.23].forEach((z, i) => uput(-0.55, z, Q, k => {
      k.lathe([0, 0, 0], [[0, 0], [0.2, 0], [0.205, 0.01], [0.23, 0.03], [0.235, 0.4], [0.225, 0.41], [0, 0.41]], 'walnut', 48);
      k.lathe([0, 0.41, 0], [[0, 0], [0.235, 0], [0.243, 0.008], [0.24, 0.022], [0, 0.024]], 'concrete', 48);
      k.mushroom([0, 0.434, -0.02], 1.15);
      if (i) k.books([0.05, 0.434, 0.14], 0.3, ['ink']);
    }));
    // A bench at the foot, a chair and a lamp in the window corner, a chest under a relief.
    uput(1.72, 2.925, Q, k => {
      k.bar([[-0.7, 0.35, 0], [0.7, 0.35, 0]], 0.44, 0.2, 0.09, 'boucle', { cap: 0.1 });
      [-0.5, 0.5].forEach(x => k.lathe([x, 0, 0], [[0, 0], [0.13, 0], [0.13, 0.26], [0, 0.26]], 'walnut', 40));
    });
    uput(2.3, 5.3, Math.PI + 0.5, k => k.barrel('boucle', 'boucle-light'));
    uput(2.98, 5.72, 0, k => k.floorLamp());
    uput(1.62, 5.55, 0, k => { k.sideTable(0.46, 0.18); k.vase([0, 0.46, 0], 0.18, 0.06, 'clay', 'round'); });
    // A low fluted cabinet the whole width of the window, under the stone sill.
    uput(0, 0, 0, k => {
      k.rbox([-0.92, F2, 6.0], [2.99, 4.59, 6.236], 0.004, 'cabinet');
      k.flute({ plane: 'z', at: 6.0, normal: -1, a: [-0.91, 2.98], b: [F2 + 0.06, 4.56], pitch: 0.07, depth: 0.016 }, 'cabinet');
    }, 0);
    uput(2.9, 0.55, 0, k => { k.vase([0, 0, 0], 0.66, 0.19, 'concrete', 'round'); k.branches([0, 0.62, 0], 1.0, 2.2); });
    uput(-0.69, 5.35, Q, k => {
      k.rbox([-0.62, 0.1, -0.23], [0.62, 0.74, 0.2], 0.012, 'walnut');
      [0, 1, 2].forEach(i => k.rbox([-0.6, 0.12 + i * 0.205, 0.19], [0.6, 0.315 + i * 0.205, 0.215], 0.006, 'walnut'));
      [-0.52, 0.52].forEach(x => [-0.16, 0.14].forEach(z => k.tube([[x, 0, z], [x, 0.11, z]], 0.014, 'bronze')));
      k.vase([-0.4, 0.74, 0], 0.3, 0.09, 'ceramic', 'tall');
      k.bowl([0.3, 0.74, 0.02], 0.13, 0.06, 'bronze');
    });
    uput(-0.93, 5.35, Q, relief(0.8, 0.95, [[-0.1, 0.08, 0.36, 0.5, 'ink', 0.2], [0.12, -0.14, 0.34, 0.3, 'clay', -0.5], [0.12, 0.24, 0.14, 0.14, 'leather']]), F2 + 1.52);

    // Dressing room along the north wall: open wardrobes, clothes on rails,
    // folded stacks, a round pouf on a round rug.
    {
      const zb = ufIn.z0, zf = ufIn.z0 + 0.6, xa = -8.1, xb = -3.62, top = F2 + 2.4;
      parts.push(box([xa, F2 + 0.12, zb], [xb, top - 0.04, zb + 0.03], 'walnut', U));
      parts.push(box([xa, top - 0.04, zb], [xb, top, zf], 'walnut', U));
      parts.push(box([xa, F2, zb], [xb, F2 + 0.12, zf - 0.04], 'walnut', U));
      const bays = 4, bw = (xb - xa) / bays;
      for (let k = 0; k <= bays; k++) urbox([xa + k * bw - 0.012, F2, zb], [xa + k * bw + 0.012, top, zf], 0.004, 'walnut');
      for (let k = 0; k < bays; k++) parts.push(box([xa + k * bw + 0.05, top - 0.052, zf - 0.09], [xa + (k + 1) * bw - 0.05, top - 0.04, zf - 0.07], 'lamp', U));
      const tones = ['boucle', 'ink', 'boucle-light', 'clay', 'linen', 'velvet', 'sheet', 'leather'];
      for (let k = 0; k < bays; k++) {
        const b0 = xa + k * bw + 0.03, b1 = b0 + bw - 0.06;
        urbox([b0, F2 + 1.95, zb], [b1, F2 + 1.98, zf - 0.02], 0.004, 'walnut');
        if (k === 3) {
          // Shelves of folded things.
          [0.12, 0.5, 0.88, 1.26, 1.64].forEach((h, i) => {
            urbox([b0, F2 + h, zb], [b1, F2 + h + 0.025, zf - 0.02], 0.004, 'walnut');
            for (let s = 0; s < 3; s++) {
              const sx = b0 + 0.06 + s * (b1 - b0 - 0.12) / 3;
              urbox([sx, F2 + h + 0.025, zb + 0.08], [sx + 0.28, F2 + h + 0.1 + ((i + s) % 3) * 0.04, zf - 0.08], 0.02, tones[(i + s) % tones.length]);
            }
          });
          continue;
        }
        kit.put(U, [0, 0, 0], 0, q => q.tube([[b0, F2 + 1.86, (zb + zf) / 2], [b1, F2 + 1.86, (zb + zf) / 2]], 0.011, 'bronze'));
        const n = 9, step = (b1 - b0 - 0.1) / n;
        for (let i = 0; i < n; i++) {
          const gx = b0 + 0.05 + i * step, long = (i + k) % 3 !== 0;
          urbox([gx, F2 + (long ? 0.8 : 1.15), zb + 0.08], [gx + 0.045, F2 + 1.84, zf - 0.06], 0.018, tones[(i * 3 + k) % tones.length]);
        }
        // Shoes below.
        for (let i = 0; i < 4; i++) {
          const sx = b0 + 0.08 + i * (b1 - b0 - 0.16) / 4;
          urbox([sx, F2 + 0.12, zb + 0.15], [sx + 0.2, F2 + 0.2, zf - 0.12], 0.03, ['leather', 'ink', 'boucle-light', 'clay'][i]);
        }
      }
      // The pouf stands in the west corner, in line with the daybed along the west wall: the
      // stair arrives at z = STAIR_END between x -6.6 and -5.3, and the way on (west to the
      // reading corner, east to the sofa) stays clear (the owner, 2026-11-08: it stood right
      // in front of the top step).
      uput(-7.68, -3.6, 0, k => { k.pad([0, 0, 0], { w: 1.15, d: 1.15, round: true }, RUG, 0.004, 0, 'rug-dark'); k.pouf(0.36, 0.42, 'velvet'); });
      // A full-height mirror leaning on the stair's guard side.
      urbox([-3.6, F2, -3.9], [-3.54, F2 + 1.9, -3.2], 0.02, 'walnut');
      urbox([-3.66, F2 + 0.04, -3.86], [-3.6, F2 + 1.86, -3.24], 0.004, 'mirror');
    }

    // Reading corner by the west window: a long daybed with bolsters, a side table, a lamp.
    uput(ufIn.x0 + 0.5, 1.0, Q, k => {
      k.rbox([-1.62, 0, -0.34], [1.62, 0.1, 0.34], 0.01, 'walnut');
      k.pad([0, 0.1, 0], { w: 3.5, d: 0.9, corner: 0.16 }, 0.17, 0.06, 0, 'boucle');
      k.pad([0, 0.26, 0.02], { w: 3.42, d: 0.84, corner: 0.15 }, 0.15, 0.06, 0.02, 'boucle-light');
      [-1.52, 1.52].forEach(x => k.bar([[x, 0.52, -0.36], [x, 0.52, 0.36]], 0.22, 0.22, 0.108, 'leather', { cap: 0.05 }));
      [[-1.05, 'velvet'], [-0.55, 'boucle-light'], [0.05, 'clay'], [0.6, 'boucle-light'], [1.1, 'ink']].forEach(([x, mat], i) => k.pillow([x, 0.6, -0.26], [0.5, 0.17, 0.48], mat, [{ pitch: 1.2 }, { yaw: i % 2 ? 0.12 : -0.1 }], i));
    });
    uput(ufIn.x0 + 0.4, 3.12, 0, k => { k.sideTable(0.5, 0.2); k.mushroom([0, 0.5, 0], 1); });
    uput(ufIn.x0 + 0.45, -1.35, 0, k => k.floorLamp());
    uput(ufIn.x0 + 1.4, 1.0, 0, k => k.pad([0, 0, 0], { w: 0.8, d: 2.9, corner: 0.3 }, RUG, 0.004, 0, 'rug-dark'));

    // Study under the long window: a walnut desk on two drums, a chair, books; a tall
    // bookcase on the west wall.
    {
      uput(-6.1, 5.62, 0, k => {
        [-0.92, 0.92].forEach(x => k.lathe([x, 0, 0], [[0, 0], [0.2, 0], [0.205, 0.01], [0.205, 0.68], [0, 0.68]], 'walnut', 48));
        k.top([0, 0.68, 0], { w: 2.5, d: 0.76, corner: 0.3 }, 0.045, 'walnut');
        k.mushroom([0.85, 0.725, 0.05], 1.3);
        k.books([-0.9, 0.725, 0.02], 0.2, ['clay', 'ink', 'boucle-light']);
        k.rbox([-0.2, 0.725, -0.2], [0.22, 0.735, 0.08], 0.004, 'ink');
      });
      uput(-6.1, 4.98, 0.25, k => k.chair('leather', 'bronze'));
      const xw = ufIn.x0, bz0 = 3.55, bz1 = 5.25;
      [bz0, bz1 - 0.025].forEach(z => urbox([xw, F2, z], [xw + 0.36, F2 + 2.3, z + 0.025], 0.004, 'walnut'));
      parts.push(box([xw, F2, bz0], [xw + 0.02, F2 + 2.3, bz1], 'walnut', U));
      const bookTones = ['boucle-light', 'ink', 'clay', 'sheet', 'velvet', 'boucle', 'leather', 'sheet'];
      [0.0, 0.45, 0.9, 1.35, 1.8, 2.27].forEach((h, i) => {
        urbox([xw, F2 + h, bz0], [xw + 0.36, F2 + h + 0.025, bz1], 0.004, 'walnut');
        if (h > 2) return;
        let z = bz0 + 0.06;
        for (let k = 0; z < bz1 - 0.3; k++) {
          const t = 0.025 + ((k * 7 + i * 3) % 5) * 0.008, hb = 0.22 + ((k * 5 + i) % 4) * 0.035;
          if ((k + i) % 7 === 6) { z += 0.12; continue; }
          urbox([xw + 0.06, F2 + h + 0.025, z], [xw + 0.3, F2 + h + 0.025 + hb, z + t], 0.004, bookTones[(k + i * 2) % bookTones.length]);
          z += t + 0.003;
        }
        if (i % 2 === 0) uput(xw + 0.18, bz1 - 0.15, 0, q => q.vase([0, 0, 0], 0.2, 0.065, ['ceramic', 'clay', 'concrete'][i / 2], i ? 'round' : 'bottle'), F2 + h + 0.025);
      });
    }

    // Small lounge against the partition: a deep sofa, a round table, a rug.
    uput(-2.3, 4.85, 0, k => k.pad([0, 0, 0], { w: 2.3, d: 2.7, round: true, pebble: 0.05 }, RUG, 0.004, 0, 'rug-dark'));
    uput(-1.6, 4.85, -Q, k => k.sofa(2.3, 0.98, 2, { pillows: [[-0.72, 'ink'], [0.7, 'clay'], [-0.3, 'boucle-light', 0.4]] }));
    uput(-2.85, 4.75, 0, k => { k.pebbleTable(0.86, 0.72, 0.34, 'walnut'); k.books([-0.12, 0.34, 0.05], 0.5, ['velvet', 'boucle-light']); k.vase([0.18, 0.34, -0.1], 0.2, 0.07, 'ceramic', 'round'); });

    // ---- the roof terrace ------------------------------------------------------------
    {
      const R = 'gf-roof', y = FF2 + 0.02, on = (x, z, yaw, make) => kit.put(R, [x, y, z], yaw, make);
      // An outdoor sofa on an oak frame against the east side, a bowl of fire, two loungers, olive trees.
      on(5.35, -1.0, 0, k => k.pad([0, 0, 0], { w: 2.7, d: 3.3, round: true, pebble: 0.04 }, RUG, 0.004, 0, 'rug-dark'));
      on(6.28, -1.0, -Q, k => k.sofa(3.3, 0.98, 3, { wood: true, arm: 0.18, pillows: [[-1.15, 'clay'], [1.12, 'velvet'], [0.72, 'boucle-light', 0.4]] }));
      on(5.0, -1.0, 0, k => k.firePit(0.4));
      on(4.45, -2.75, 0.6, k => k.barrel());
      [4.35, 5.55].forEach(x => on(x, 3.0, 0, k => k.lounger()));
      on(4.95, 2.35, 0, k => k.sideTable(0.36, 0.17));
      on(6.4, -4.25, 0, k => k.olive(1.95, 0.52, 0.27, 0.5, 'concrete', 3.1));
      on(6.4, 4.3, 0, k => k.olive(1.75, 0.48, 0.26, 0.48, 'clay', 5.2));
    }

    return parts.concat(sectionEnds(parts));
  }

  // Warm light sources the renderer adds as point lights.
  const LIGHTS = [
    { position: [-1.8, 3.0, 4.1], color: '#ffc68c', intensity: 9, distance: 7, evening: 0.3 },    // entrance niche (`evening`: its share then)
    { position: [4.35, 2.05, 2.1], color: '#ffcf9e', intensity: 2.2, distance: 5 },   // the lamp over the living room's tables
    { position: [3.8, 2.2, -3.6], color: '#ffd7aa', intensity: 3, distance: 5 },    // kitchen
    { position: [1.6, 5.8, -3.9], color: '#ffd7aa', intensity: 2.5, distance: 4.5, evening: 0.6 }, // bathroom mirror
    // Lit only in the evening: the rooms behind the windows (2026-12-21).
    { position: [3.9, 3.0, 2.6], color: '#ffc78e', intensity: 4, distance: 8, night: true },     // living room
    { position: [-1.2, 5.9, 3.6], color: '#ffc386', intensity: 4, distance: 9, night: true },    // bedroom
    { position: [-2.4, 2.75, -1.4], color: '#ffc68c', intensity: 4.5, distance: 7, night: true },   // the rings over the table
    { position: [-5.6, 5.7, 0.6], color: '#ffc68c', intensity: 4, distance: 9, night: true },    // over the stair
  ];

  // Grid lines inside (lo, hi) at origin + k*step; lines that would leave a
  // sliver narrower than minPiece at either end are dropped (that piece
  // joins its neighbour, as a stone setter would cut it).
  function cuts(lo, hi, origin, step, minPiece) {
    const lines = [];
    for (let k = Math.ceil((lo - origin) / step - 1e-9); origin + k * step < hi - 1e-9; k++) {
      const x = origin + k * step;
      if (x > lo + 1e-9) lines.push(x);
    }
    while (lines.length && lines[0] - lo < minPiece) lines.shift();
    while (lines.length && hi - lines[lines.length - 1] < minPiece) lines.pop();
    return [lo].concat(lines, [hi]);
  }

  // The slabs of a cladding part as rectangles in its plane's (a, b) axes,
  // courses along b, running bond shifted by `stagger` of a module per course.
  function claddingSlabs(part) {
    const [a0, a1] = part.a, [b0, b1] = part.b;
    const [oa, ob] = part.origin, [ma, mb] = part.module;
    const bs = cuts(b0, b1, ob, mb, mb * 0.3);
    const slabs = [];
    for (let j = 0; j < bs.length - 1; j++) {
      const course = Math.floor(((bs[j] + bs[j + 1]) / 2 - ob) / mb + 1e-6);
      const shift = (((course * (part.stagger || 0)) % 1) + 1) % 1 * ma;
      const as = cuts(a0, a1, oa + shift, ma, ma * 0.3);
      for (let i = 0; i < as.length - 1; i++) slabs.push({ a0: as[i], a1: as[i + 1], b0: bs[j], b1: bs[j + 1] });
    }
    return slabs;
  }

  // Axis-aligned bounds of a part.
  function partBounds(part) {
    const b = ownBounds(part);
    return b && part.turns ? Furniture.turnBounds(b, part.turns) : b;
  }
  function ownBounds(part) {
    if (part.kind === 'rbox') return { min: part.min, max: part.max };
    if (part.kind === 'lathe') {
      const r = Math.max(...part.profile.map(q => q[0])), h = Math.max(...part.profile.map(q => q[1]));
      return { min: [part.base[0] - r, part.base[1], part.base[2] - r], max: [part.base[0] + r, part.base[1] + h, part.base[2] + r] };
    }
    if (part.kind === 'box' || part.kind === 'slats') return { min: part.min, max: part.max };
    if (part.kind === 'beam') {
      const h = Math.max(part.width, part.height) / 2;
      return {
        min: [0, 1, 2].map(i => Math.min(part.from[i], part.to[i]) - h),
        max: [0, 1, 2].map(i => Math.max(part.from[i], part.to[i]) + h),
      };
    }
    if (part.kind === 'cladding') {
      const n0 = part.at, n1 = part.at + part.normal * part.depth;
      const lo = Math.min(n0, n1), hi = Math.max(n0, n1);
      const [a0, a1] = part.a, [b0, b1] = part.b;
      if (part.plane === 'z') return { min: [a0, b0, lo], max: [a1, b1, hi] };
      if (part.plane === 'x') return { min: [lo, b0, a0], max: [hi, b1, a1] };
      return { min: [a0, lo, b0], max: [a1, hi, b1] };
    }
    if (part.kind === 'cyl') {
      const r = Math.max(part.radius, part.radiusTop || 0), [x, y, z] = part.base;
      return { min: [x - r, y, z - r], max: [x + r, y + part.height, z + r] };
    }
    return Furniture.softBounds(part);
  }

  // Joint lines as world-space segments [x1,y1,z1,x2,y2,z2], lifted 3 mm
  // off the surface so they never z-fight with it.
  function jointSegments(part) {
    const segs = [];
    const [ma, mb] = part.module;
    const off = part.at + part.normal * 0.003;
    const P = (a, b) => (part.plane === 'z' ? [a, b, off] : part.plane === 'x' ? [off, b, a] : [a, off, b]);
    const [a0, a1] = part.a, [b0, b1] = part.b;
    let course = 0;
    for (let b = b0; b < b1 - 1e-6; b += mb, course++) {
      const top = Math.min(b + mb, b1);
      if (top < b1 - 1e-6) segs.push(P(a0, top).concat(P(a1, top)));
      const shift = part.stagger && course % 2 ? ma / 2 : 0;
      for (let a = a0 + shift + ma; a < a1 - 1e-6; a += ma) segs.push(P(a, b).concat(P(a, top)));
      if (shift > 0 && a0 + shift < a1) segs.push(P(a0 + shift, b).concat(P(a0 + shift, top)));
    }
    return segs;
  }

  return {
    buildHouse, partBounds, turnPoint: Furniture.turnPoint, jointSegments, claddingSlabs, solidRects,
    LEVELS: { FF1, SLAB, FF2, TOP }, BASE, FRAME, STAIR: Object.assign({ end: STAIR_END }, STAIR), LIGHTS,
  };
});
