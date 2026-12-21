// js/showroom/showroom-scene.js
//
// One WebGL renderer and one scene for the whole house. Builds meshes from
// HouseModel parts (batched: one mesh per group + material + object, see
// showroom-geometry.js), lays real stone photographs on the pieces cut
// from them (stone-photos.js), and lights it. The house stands on a mirror of
// polished black marble under a low sky (2026-12-21, showroom-stage.js); it
// comes together out of its own slabs and opens room by room the same way,
// and a stone can be tried on any piece of it (showroom-motion.js). Two
// lights to choose from: «Утро», the default -- a near-white key and a light
// studio in the polished stones' reflections, so every stone shows its own
// colour -- and «Вечер»: dusk outside, the lamps lit, the windows glowing.
// A third, ARRIVAL, is only the dark the house comes together in.
// It exposes what the app needs: arrive, hide/show cut-away groups, try a
// stone, highlight an object, test whether a marker is hidden, render.
import * as THREE from '../../vendor/three/three.module.js';
import { createMaterials, roleTint } from './showroom-materials.js';
import { hash3, createBatch, pushBox, pushSlab, pushCylinder, pushBeam, toGeometry, pushRoundedBox, pushLathe,
  pushForm, pushSweep, pushPillow, pushCover, pushDrape, pushFlute, pushLeaves, pushBlades, turnBatch } from './showroom-geometry.js';
import { createMotion } from './showroom-motion.js';
import { createStage } from './showroom-stage.js';

// The key light's place: low enough to rake the facade and throw real shadows.
const KEY = { position: [-13, 15, 13], soft: 6 };
// The studio both lights share, for reflections and fill: a softbox overhead, light walls round it.
const STUDIO = { top: [1.6, 1.56, 1.5], mid: '#9a948b', low: '#2b2724', fill: 0.8 };
// Per look: the studio's share in the reflections, the fill, the key, the exposure, the rooms' lamps
// (`night`: the ones lit only in the evening), the glow of the window glass, and the stage round the house.
export const LOOKS = {
  morning: {
    envScale: 0.8, hemiI: 0.62, keyI: 3.1, exposure: 1.02, lamps: 1.4, night: 0, windows: 0, bloom: 0.09, bloomCut: 1.5, shade: 0.3,
    hemiColor: '#e8edf4', hemiGround: '#2a2622', keyColor: '#ffe9cb',
    skyTop: '#2f4c68', skyLow: '#83a0b4', skyGlow: '#b0895f', pool: '#4c5056', seam: '#000000',
  },
  evening: {
    envScale: 0.24, hemiI: 0.36, keyI: 0.95, exposure: 1.04, lamps: 3.3, night: 1, windows: 0.42, bloom: 0.2, bloomCut: 0.85, shade: 0.42,
    hemiColor: '#8fa3bd', hemiGround: '#2a221b', keyColor: '#a9bcd8',
    skyTop: '#070d18', skyLow: '#1c3552', skyGlow: '#5c4c30', pool: '#1c1712', seam: '#3a2210',
  },
};
const ARRIVAL = {
  envScale: 0.2, hemiI: 0.35, keyI: 2.7, exposure: 1, lamps: 0, night: 0, windows: 0, bloom: 0.15, bloomCut: 0.9, shade: 0.5,
  hemiColor: '#8fa3bd', hemiGround: '#1a1714', keyColor: '#b9c6dc',
  skyTop: '#07090d', skyLow: '#1a2029', skyGlow: '#33261b', pool: '#1c1d20', seam: '#1a1008',
};
const FLOOR = '/sayanmramor-site/assets/showroom/floor/sahara-noir-1024.webp';
const WHITE = [1, 1, 1];
// What a stone can be tried on: the stones, and the oak a stone floor would replace.
const TRIED_ON = new Set(['limestone', 'limestone-light', 'paving', 'steel-grey', 'steel-grey-honed', 'viscont-white', 'calacatta-nova', 'majestic',
  'onice-crystal-black', 'panda', 'white-crystal', 'sahara-noir', 'wood-floor']);

// A studio for reflections and fill: a large soft light overhead, softer
// walls, a dark floor -- no sky, no sun disc.
function buildEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const c = document.createElement('canvas');
  c.width = 2; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, STUDIO.mid);
  grad.addColorStop(0.5, STUDIO.mid);
  grad.addColorStop(1, STUDIO.low);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const f = STUDIO.fill;
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map, color: new THREE.Color(f, f, f) })));
  const box = new THREE.Mesh(new THREE.PlaneGeometry(46, 30), new THREE.MeshBasicMaterial({ color: new THREE.Color(...STUDIO.top), side: THREE.DoubleSide }));
  box.rotation.x = Math.PI / 2;
  box.position.set(-6, 40, 8);
  env.add(box);
  const texture = pmrem.fromScene(env, 0.06).texture;
  env.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
  pmrem.dispose();
  return texture;
}

// A slight, deterministic difference in tone between neighbouring stones:
// lightness +-amount, a touch warmer or cooler.
function tint(amount, x, y, z) {
  if (!amount) return WHITE;
  const l = 1 + (hash3(x, y, z) - 0.5) * 2 * amount;
  const w = (hash3(z + 3.1, x - 1.7, y + 0.3) - 0.5) * amount * 0.6;
  return [l * (1 + w), l, l * (1 - w)];
}

function uvOffset(x, y, z) {
  return [hash3(y - 5.3, z, x) * 4, hash3(x + 2.9, y, z - 7.1) * 4];
}

// How long one light takes to flow into the other.
const LOOK_FADE_MS = 1400;
const smooth = t => t * t * (3 - 2 * t);

// `onChange`: something about the picture changed (a photo arrived, the cut-away
// moved) -- the view asks the markers about occlusion again. `onRedraw`: only a
// new frame is wanted (the light flowing from one look to the other).
export function createShowroomScene(canvas, { House, Photos, zones = [], look = 'morning', onChange, onRedraw = onChange }) {
  let current = LOOKS[look] ? look : 'morning';
  const mixed = L => Object.fromEntries(Object.entries(L).map(([k, v]) => [k, typeof v === 'string' ? new THREE.Color(v) : v]));
  const LOOK = LOOKS[current];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LOOK.exposure;
  renderer.shadowMap.enabled = true;
  // Soft, blurred shadows (VSM). The house is static: shadows -- and their
  // blur -- are recomputed only when the cut-away changes.
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  // One studio for both lights: the evening takes less of it (every material's envMapIntensity),
  // which can flow from one to the other without a step.
  const studio = buildEnvironment(renderer);
  scene.environment = studio;

  const materials = createMaterials({
    Photos, anisotropy: renderer.capabilities.getMaxAnisotropy(), onChange,
    upload: texture => renderer.initTexture(texture),
  });

  // Light: a soft fill, a near-white key high over the model's front left
  // (short, soft shadows; every stone in its own colour), and the rooms'
  // own warm lamps.
  const hemi = new THREE.HemisphereLight(LOOK.hemiColor, LOOK.hemiGround, LOOK.hemiI);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(LOOK.keyColor, LOOK.keyI);
  sun.position.set(...KEY.position);
  sun.target.position.set(0, 1, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 16, bottom: -16, near: 1, far: 70 });
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = KEY.soft;
  sun.shadow.blurSamples = 16;
  scene.add(sun, sun.target);
  const lamps = (House.LIGHTS || []).map(l => {
    // Half-way to white: a warm lamp must not turn a white marble yellow (the owner, 2026-11-08).
    const light = new THREE.PointLight(new THREE.Color(l.color).lerp(new THREE.Color('#ffffff'), 0.45), l.intensity * LOOK.lamps, l.distance, 2);
    light.position.set(...l.position);
    light.userData.base = l.intensity;
    light.userData.night = !!l.night;
    light.userData.evening = l.evening === undefined ? 1 : l.evening;
    scene.add(light);
    return light;
  });

  // The other light flows in over LOOK_FADE_MS: the fill, the key, the lamps, the exposure and
  // the strength of the studio's reflections all move from where they stand to the other look's,
  // every frame a little (a press in mid-flow starts from where everything is, so it never
  // jumps). Colours and strengths only: no shader changes and the shadows stay as they are.
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shown = mixed(LOOK);
  let fade = null;       // { from, to, start }
  let reflecting = null; // the materials that take the studio's light
  function reflectors() {
    if (!reflecting) {
      reflecting = new Set();
      scene.traverse(o => {
        [].concat(o.material || []).forEach(m => {
          if (m.envMapIntensity === undefined) return;
          if (m.userData.envBase === undefined) m.userData.envBase = m.envMapIntensity;
          reflecting.add(m);
        });
      });
    }
    return reflecting;
  }
  const panes = new Set();   // the window glass, lit from inside in the evening
  // Only while the house is whole: from inside a room a window shows the dusk.
  const glowPanes = () => panes.forEach(m => { m.emissiveIntensity = shown.windows * motion.built('roof'); });
  function paintLook() {
    hemi.color.copy(shown.hemiColor); hemi.groundColor.copy(shown.hemiGround); hemi.intensity = shown.hemiI;
    sun.color.copy(shown.keyColor); sun.intensity = shown.keyI;
    lamps.forEach(light => { light.intensity = light.userData.base * shown.lamps * (light.userData.night ? shown.night : 1 + (light.userData.evening - 1) * shown.night); });
    renderer.toneMappingExposure = shown.exposure;
    reflectors().forEach(m => { m.envMapIntensity = m.userData.envBase * shown.envScale; });
    glowPanes();
    stage.paint(shown);
  }
  function lookStep(now) {
    if (!fade) return;
    const t = Math.min(1, Math.max(0, (now - fade.start) / fade.duration)), k = smooth(t), { from, to } = fade;
    Object.keys(to).forEach(key => {
      if (to[key].isColor) shown[key].copy(from[key]).lerp(to[key], k); else shown[key] = from[key] + (to[key] - from[key]) * k;
    });
    paintLook();
    onRedraw();
    if (t < 1) requestAnimationFrame(lookStep); else fade = null;
  }
  function flowTo(L, duration) {
    const to = mixed(L), running = !!fade;
    if (reducedMotion || !duration) {
      fade = null;
      Object.assign(shown, to);
      paintLook();
      onRedraw();
      return;
    }
    const from = Object.fromEntries(Object.entries(shown).map(([k, v]) => [k, v.isColor ? v.clone() : v]));
    fade = { from, to, start: performance.now(), duration };
    if (!running) requestAnimationFrame(lookStep);
  }
  let dark = false;   // the house is coming together: the chosen light comes up at the end (lightUp)
  function setLook(name) {
    if (!LOOKS[name] || name === current) return;
    current = name;
    if (!dark) flowTo(LOOKS[name], LOOK_FADE_MS);
  }
  function lightUp(duration) {
    if (!dark) return;
    dark = false;
    flowTo(LOOKS[current], duration);
  }

  // ---- house -----------------------------------------------------------------
  const motion = createMotion({ onVisible: (name, on) => {
    const g = groups.get(name);
    if (g) g.visible = on;
  } });
  const groups = new Map();
  const groupOf = name => {
    if (!groups.has(name)) {
      const g = new THREE.Group();
      g.name = name;
      groups.set(name, g);
      scene.add(g);
    }
    return groups.get(name);
  };
  const batches = new Map();
  // The stone the facade is clad in covers every outside wall: a stone tried on it goes all the way round.
  const skinOf = part => part.object || (part.mat === 'limestone' && part.kind === 'cladding' && /^(gf|uf)-(south|north|east|west)$/.test(part.group) ? 'facade' : null);
  // One batch per group + material + object + the slab photo it is cut from.
  const batchFor = (part, src) => {
    const key = part.group + '|' + part.mat + '|' + (part.object || '') + '|' + (src || '');
    if (!batches.has(key)) batches.set(key, Object.assign(createBatch(), { group: part.group, mat: part.mat, object: part.object || null, skin: skinOf(part), src: src || null }));
    return batches.get(key);
  };
  const clampTo = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const jointBuckets = new Map();

  function boxStyle(part) {
    const c = [0, 1, 2].map(i => (part.min[i] + part.max[i]) / 2);
    const style = { bevel: part.bevel || 0, color: tint(roleTint(part.mat) * 0.6, c[0], c[1], c[2]), uvOffset: uvOffset(c[0], c[1], c[2]) };
    if (part.photo && Photos) {
      // A piece cut from a real slab: its face shows the slab region at true
      // scale; a face turned away from it (a thin edge) folds the pattern
      // over the arris -- the stone continues round the corner, as on a
      // mitred edge -- instead of smearing one row of the photo.
      // `area`: the whole piece the photo is laid on, when this box is one
      // part of it (a worktop cut round a sink), so the pattern runs on.
      const spec = part.photo, mn = spec.area ? spec.area.min : part.min, mx = spec.area ? spec.area.max : part.max;
      const plane = spec.plane || 'y', normal = spec.normal || 1;
      const d = [0, 1, 2].map(i => mx[i] - mn[i]);
      // u/v directions on the photo face, its normal, its origin, and each
      // point's depth below that face.
      const frame = plane === 'y' ? { w: d[0], h: d[2], U: [1, 0, 0], V: [0, 0, -1], N: [0, 1, 0], o: [mn[0], 0, mx[2]], depth: q => mx[1] - q[1] }
        : plane === 'x' ? { w: d[2], h: d[1], U: [0, 0, -normal], V: [0, 1, 0], N: [normal, 0, 0], o: [0, mn[1], normal > 0 ? mx[2] : mn[2]], depth: q => (normal > 0 ? mx[0] - q[0] : q[0] - mn[0]) }
          : { w: d[0], h: d[1], U: [normal, 0, 0], V: [0, 1, 0], N: [0, 0, normal], o: [normal > 0 ? mn[0] : mx[0], mn[1], 0], depth: q => (normal > 0 ? mx[2] - q[2] : q[2] - mn[2]) };
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const map = Photos.photoMap(spec, frame.w, frame.h);
      style.color = WHITE;
      style.uvOffset = [0, 0];
      style.uvOf = (q, n) => {
        const rel = [q[0] - frame.o[0], q[1] - frame.o[1], q[2] - frame.o[2]];
        let u = clampTo(dot(rel, frame.U), 0, frame.w), v = clampTo(dot(rel, frame.V), 0, frame.h);
        if (Math.abs(dot(n, frame.N)) < 0.5) {
          const depth = frame.depth(q);
          u += depth * dot(n, frame.U);
          v += depth * dot(n, frame.V);
        }
        return map.uv(u, v);
      };
    }
    return style;
  }

  // The slab photo on one cladding slab (rect in its plane's a/b axes).
  function slabPhotoUV(part, spec, rect) {
    const w = rect.a1 - rect.a0, h = rect.b1 - rect.b0, map = Photos.photoMap(spec, w, h);
    const ab = q => (part.plane === 'z' ? [q[0], q[1]] : part.plane === 'x' ? [q[2], q[1]] : [q[0], q[2]]);
    return q => {
      const [a, b] = ab(q);
      let u = part.plane === 'x' ? (part.normal > 0 ? rect.a1 - a : a - rect.a0) : part.plane === 'z' ? (part.normal > 0 ? a - rect.a0 : rect.a1 - a) : a - rect.a0;
      let v = part.plane === 'y' ? rect.b1 - b : b - rect.b0;
      return map.uv(clampTo(u, 0, w), clampTo(v, 0, h));
    };
  }

  const SOFT = { form: pushForm, sweep: pushSweep, pillow: pushPillow, cover: pushCover, drape: pushDrape, flute: pushFlute, leaves: pushLeaves, blades: pushBlades };
  const parts = House.buildHouse();
  // What can stand between the camera and a marker: every part with its bounds and, where the bounds
  // are not its very shape, its own triangles in the batch it went into (isOccluded).
  const SEEN_THROUGH = new Set(['glass', 'glass-smoke', 'lamp', 'leaf', 'blade', 'twig', 'flame']);
  const solids = [];
  parts.forEach(part => {
    const whole = part.kind !== 'cladding' && part.kind !== 'joints';   // written into one batch as one piece
    const target = whole ? batchFor(part, part.kind === 'box' && part.photo ? part.photo.src : undefined) : null, from = whole ? target.pos.length / 3 : 0;
    if (SOFT[part.kind]) {
      SOFT[part.kind](target, part, { color: WHITE, uvOffset: part.kind === 'sweep' || part.kind === 'form' ? uvOffset(...(part.at || part.path[0])) : [0, 0] });
    } else if (part.kind === 'rbox') {
      pushRoundedBox(batchFor(part), part.min, part.max, part.radius, { color: WHITE, uvOffset: [0, 0] });
    } else if (part.kind === 'lathe') {
      pushLathe(batchFor(part), part.base, part.profile, part.segments || 40, { color: WHITE, uvOffset: [0, 0] });
    } else if (part.kind === 'box') {
      pushBox(batchFor(part, part.photo && part.photo.src), part.min, part.max, boxStyle(part));
    } else if (part.kind === 'cladding') {
      const amount = roleTint(part.mat);
      const n0 = part.at, n1 = part.at + part.normal * part.depth, g = part.gap / 2;
      House.claddingSlabs(part).forEach((s, i) => {
        const ca = (s.a0 + s.a1) / 2, cb = (s.b0 + s.b1) / 2;
        const spec = part.photos && Photos ? part.photos[i] : null;
        const b = batchFor(part, spec && spec.src);
        const style = spec
          ? { color: WHITE, uvOffset: [0, 0], uvOf: slabPhotoUV(part, spec, s) }
          : { color: tint(amount, ca, cb, n1), uvOffset: uvOffset(ca, cb, n0) };
        // Joints: half a gap off each slab edge, except at the surface's own border.
        const a0 = s.a0 + (s.a0 > part.a[0] + 1e-6 ? g : 0), a1 = s.a1 - (s.a1 < part.a[1] - 1e-6 ? g : 0);
        const b0 = s.b0 + (s.b0 > part.b[0] + 1e-6 ? g : 0), b1 = s.b1 - (s.b1 < part.b[1] - 1e-6 ? g : 0);
        pushSlab(b, part.plane, a0, a1, b0, b1, n0, n1, part.chamfer, style);
        const lo = [0, 0, 0], hi = [0, 0, 0], [ia, ib, ic] = part.plane === 'z' ? [0, 1, 2] : part.plane === 'x' ? [2, 1, 0] : [0, 2, 1];
        lo[ia] = a0; hi[ia] = a1; lo[ib] = b0; hi[ib] = b1; lo[ic] = n0; hi[ic] = n1;
        motion.stamp(b, part.group, lo, hi);
        solids.push({ group: part.group, object: part.object, min: lo, max: hi });
      });
    } else if (part.kind === 'slats') {
      // A row of vertical fins: each one a thin box across the run.
      const b = batchFor(part), along = part.axis === 'x' ? 0 : 2;
      const len = part.max[along] - part.min[along];
      const count = Math.max(1, Math.floor((len - part.width) / part.pitch) + 1);
      const start = part.min[along] + (len - (count - 1) * part.pitch - part.width) / 2;
      for (let k = 0; k < count; k++) {
        const min = part.min.slice(), max = part.max.slice();
        min[along] = start + k * part.pitch;
        max[along] = min[along] + part.width;
        pushBox(b, min, max, { color: WHITE, uvOffset: [0, 0] });
        motion.stamp(b, part.group, min, max);
      }
    } else if (part.kind === 'beam') {
      pushBeam(batchFor(part), part.from, part.to, part.width, part.height, { color: WHITE, uvOffset: [0, 0] });
    } else if (part.kind === 'cyl') {
      const r = part.radius, rt = part.radiusTop === undefined ? r : part.radiusTop;
      pushCylinder(batchFor(part), part.base, r, rt, part.height, Math.max(rt, r) > 0.1 ? 32 : 16, { color: WHITE, uvOffset: [0, 0] });
    } else if (part.kind === 'joints') {
      const key = part.group + '|' + part.tone;
      if (!jointBuckets.has(key)) jointBuckets.set(key, { group: part.group, tone: part.tone, segs: [] });
      House.jointSegments(part).forEach(s => jointBuckets.get(key).segs.push(...s));
    }
    if (whole) {
      if (part.turns) turnBatch(target, from, part.turns, House.turnPoint);
      const bb = House.partBounds(part);
      motion.stamp(target, part.group, bb.min, bb.max, part.piece);
      if (!SEEN_THROUGH.has(part.mat)) {
        const plain = (part.kind === 'box' || part.kind === 'rbox') && !part.turns;
        solids.push({ group: part.group, object: part.object, min: bb.min, max: bb.max, batch: plain ? null : target, from, to: target.pos.length / 3 });
      }
    }
  });

  const settled = [];   // the joints and contact shadows: only once their floor or wall is in place
  batches.forEach(b => {
    // Window glass glows in the evening, a balustrade does not: a material of its own.
    const isPane = b.mat === 'glass' && /^(gf|uf)-(south|north|east|west)$/.test(b.group);
    const material = isPane ? materials.forObject('glass', 'window') : b.skin ? materials.forObject(b.mat, b.skin, b.src) : materials.get(b.mat, b.src);
    const mesh = new THREE.Mesh(toGeometry(b), material);
    b.mesh = mesh;
    b.pos = b.nrm = b.uv = b.col = b.part = null;   // the geometry has its own copy
    motion.dress(mesh, !!b.skin && TRIED_ON.has(b.mat));
    if (isPane) { material.emissive.set('#ffb469'); material.emissiveIntensity = 0; panes.add(material); }
    const isGlass = b.mat === 'glass' || b.mat === 'glass-smoke', isLamp = b.mat === 'lamp' || b.mat === 'flame';
    mesh.castShadow = !isGlass && !isLamp;
    mesh.receiveShadow = !isGlass && !isLamp;
    mesh.userData.role = b.mat;
    groupOf(b.group).add(mesh);
  });
  jointBuckets.forEach(({ group, tone, segs }) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    const lines = new THREE.LineSegments(geometry, materials.joints[tone]);
    groupOf(group).add(lines);
    settled.push({ group, node: lines });
  });

  // ---- soft contact shadows -------------------------------------------------------
  // What a soft sky does in a photograph of a model: the floor darkens
  // gently under furniture and along the walls. Baked once (the house is
  // static): an orthographic camera looks up from just above each floor,
  // records how close anything above is (within `reach`), the result is
  // blurred, and a transparent layer lies on the floor. No cost per frame.
  function bakeContactShadows() {
    const LEVELS = [
      { y: 0.004, area: [House.BASE.x0, House.BASE.x1, House.BASE.z0, House.BASE.z1], reach: 0.7, group: 'site', strength: 0.55 },
      { y: 3.77 + 0.013, area: [3.5, 7, -5, 5], reach: 0.55, group: 'gf-roof', strength: 0.55 },
      { y: 0.47 + 0.013, area: [-7, 7, -5, 5], reach: 0.55, group: 'gf-floors', strength: 0.62 },
      { y: 3.77 + 0.013, area: [-8.5, 3.5, -5, 6.5], reach: 0.55, group: 'uf-interior', strength: 0.55 },
    ];
    const SIZE = 1024;
    const depthMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main() { float a = 1.0 - gl_FragCoord.z; gl_FragColor = vec4(a * a, 0.0, 0.0, 1.0); }',
    });
    const blurMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform vec2 dir; varying vec2 vUv;
        void main() {
          float w[7]; w[0] = 0.1995; w[1] = 0.1760; w[2] = 0.1210; w[3] = 0.0648; w[4] = 0.0270; w[5] = 0.0088; w[6] = 0.0022;
          float s = texture2D(map, vUv).r * w[0];
          for (int i = 1; i < 7; i++) { s += texture2D(map, vUv + dir * float(i)).r * w[i]; s += texture2D(map, vUv - dir * float(i)).r * w[i]; }
          gl_FragColor = vec4(s, 0.0, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    const quadScene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat);
    quad.frustumCulled = false;
    quadScene.add(quad);
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    const hiddenLines = [];
    scene.traverse(o => { if (o.isLineSegments && o.visible) { o.visible = false; hiddenLines.push(o); } });
    const oldBg = scene.background, oldTarget = renderer.getRenderTarget();
    const clear = new THREE.Color(); renderer.getClearColor(clear); const clearA = renderer.getClearAlpha();
    const shadowAuto = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    scene.background = null;
    scene.overrideMaterial = depthMat;
    renderer.setClearColor(0x000000, 1);
    const layers = [];
    LEVELS.forEach(L => {
      const [x0, x1, z0, z1] = L.area, w = x1 - x0, d = z1 - z0;
      const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0, L.reach);
      cam.position.set((x0 + x1) / 2, L.y, (z0 + z1) / 2);
      cam.up.set(0, 0, 1);
      cam.lookAt(cam.position.x, L.y + 1, cam.position.z);
      cam.updateMatrixWorld();
      const a = new THREE.WebGLRenderTarget(SIZE, Math.round(SIZE * d / w), opts), b = a.clone();
      // Only what stands whenever this floor is in view casts on it: a wall a
      // zone cuts away while showing the floor leaves no shadow behind.
      const skip = new Set();
      zones.filter(z => !z.hide.includes(L.group)).forEach(z => z.hide.forEach(g => skip.add(g)));
      const shown = [];
      groups.forEach((g, name) => { if (skip.has(name) && g.visible) { g.visible = false; shown.push(g); } });
      // Seen from below, a wall standing on the floor is edge-on and leaves no
      // trace: whatever stands on (or through) this floor is drawn as its
      // footprint, touching it.
      const foot = [];
      parts.forEach(part => {
        const round = part.kind === 'lathe' || part.kind === 'form' && part.round;
        if (part.kind !== 'box' && part.kind !== 'rbox' && part.kind !== 'cladding' && part.kind !== 'form' && !round) return;
        if (part.mat === 'glass' || part.mat === 'glass-smoke' || part.mat === 'lamp' || skip.has(part.group)) return;
        const bb = House.partBounds(part);
        if (!bb) return;
        if (!(bb.min[1] < L.y + 0.02 && bb.max[1] > L.y + 0.03)) return;
        const fx0 = bb.min[0], fx1 = bb.max[0], fz0 = bb.min[2], fz1 = bb.max[2], fy = L.y + 0.0005;
        if (fx1 - fx0 < 1e-4 || fz1 - fz0 < 1e-4) return;
        if (round) {   // a drum, a pot, a table's foot
          const at = k => [(fx0 + fx1) / 2 + Math.cos(k * Math.PI / 8) * (fx1 - fx0) / 2, fy, (fz0 + fz1) / 2 + Math.sin(k * Math.PI / 8) * (fz1 - fz0) / 2];
          for (let k = 0; k < 16; k++) foot.push((fx0 + fx1) / 2, fy, (fz0 + fz1) / 2, ...at(k), ...at(k + 1));
          return;
        }
        foot.push(fx0, fy, fz0, fx1, fy, fz0, fx1, fy, fz1, fx0, fy, fz0, fx1, fy, fz1, fx0, fy, fz1);
      });
      const footGeo = new THREE.BufferGeometry();
      footGeo.setAttribute('position', new THREE.Float32BufferAttribute(foot, 3));
      const footMesh = new THREE.Mesh(footGeo, depthMat);
      footMesh.frustumCulled = false;
      scene.add(footMesh);
      renderer.setRenderTarget(a);
      renderer.clear();
      renderer.render(scene, cam);
      scene.remove(footMesh);
      footGeo.dispose();
      shown.forEach(g => { g.visible = true; });
      scene.overrideMaterial = null;
      // Two passes each way: a wide soft one, then a finer one.
      [[3.2, 3.2], [1.2, 1.2]].forEach(([sx]) => {
        blurMat.uniforms.map.value = a.texture; blurMat.uniforms.dir.value.set(sx / a.width, 0);
        renderer.setRenderTarget(b); renderer.render(quadScene, quadCam);
        blurMat.uniforms.map.value = b.texture; blurMat.uniforms.dir.value.set(0, sx / a.height);
        renderer.setRenderTarget(a); renderer.render(quadScene, quadCam);
      });
      scene.overrideMaterial = depthMat;
      b.dispose();
      const viewProj = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const layer = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        uniforms: { map: { value: a.texture }, viewProj: { value: viewProj }, color: { value: new THREE.Color('#2a2118') }, strength: { value: L.strength } },
        vertexShader: 'uniform mat4 viewProj; varying vec2 vUv; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vec4 p = viewProj * w; vUv = p.xy / p.w * 0.5 + 0.5; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: 'uniform sampler2D map; uniform vec3 color; uniform float strength; varying vec2 vUv; void main() { float a = texture2D(map, vUv).r; gl_FragColor = vec4(color, clamp(a * strength * 1.6, 0.0, strength)); }',
      }));
      layer.position.set((x0 + x1) / 2, L.y + 0.001, (z0 + z1) / 2);
      layer.renderOrder = 1;
      layer.userData.role = 'contact';
      groupOf(L.group).add(layer);
      settled.push({ group: L.group, node: layer });
      layers.push(layer);
    });
    scene.overrideMaterial = null;
    scene.background = oldBg;
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(clear, clearA);
    renderer.shadowMap.enabled = shadowAuto;
    renderer.shadowMap.needsUpdate = true;
    hiddenLines.forEach(o => { o.visible = true; });
    depthMat.dispose(); blurMat.dispose(); quad.geometry.dispose();
    return layers;
  }
  bakeContactShadows();
  const stage = createStage(renderer, { floorUrl: FLOOR, base: House.BASE, onChange: () => onRedraw() });
  scene.add(stage.group);

  // ---- visibility, highlight, occlusion ----------------------------------------------
  const settle = () => settled.forEach(({ group, node }) => { node.visible = motion.built(group) >= 1; });
  function setHiddenGroups(hidden, { animate = false } = {}) {
    motion.setAway(hidden, { animate: animate && !reducedMotion });
    settle();
    glowPanes();
    renderer.shadowMap.needsUpdate = true;
  }
  // The house comes together in the dark, then the chosen light comes up. Returns how long, ms.
  function arrive(hidden, pace) {
    dark = true;
    flowTo(ARRIVAL, 0);
    const length = motion.arrive(hidden, pace, performance.now());
    settle();
    return length;
  }

  // The pieces on their way; true while any still is. Their shadows follow, a little less often than the picture.
  let shadowsAt = 0;
  function update(now) {
    const moving = motion.update(now), waving = waveStep(now);
    if (moving || shadowsAt) {
      if (!moving || (now - shadowsAt > 70 && stage.level() < 2)) { renderer.shadowMap.needsUpdate = true; shadowsAt = moving ? now : 0; }
      settle();
      glowPanes();
      if (!moving && onChange) onChange();
    }
    return moving || waving;
  }

  // ---- a stone tried on -------------------------------------------------------------
  // The photograph is laid at true scale over the whole piece, mirrored slab by slab (a bookmatch),
  // and spreads from the point `at`; null brings the house's own stone back.
  const tried = new Map();      // object -> stone url or null
  const stones = new Map();     // url -> promise of a texture
  const waves = new Map();      // object -> { mats, start, reach }
  function stoneTexture(url) {
    if (!stones.has(url)) {
      stones.set(url, new THREE.TextureLoader().loadAsync(url).then(t => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        renderer.initTexture(t);
        return t;
      }).catch(e => { stones.delete(url); throw e; }));
    }
    return stones.get(url);
  }
  function endWave(id) {
    const w = waves.get(id);
    if (!w) return;
    w.mats.forEach(m => {
      const u = m.userData.swap;
      u.uSwapFrom.value = u.uSwapTo.value;
      u.uSwap.value.x = u.uSwap.value.y;
      u.uSwap.value.z = 0;
    });
    waves.delete(id);
  }
  function waveStep(now) {
    waves.forEach((w, id) => {
      const t = Math.min(1, Math.max(0, (now - w.start) / w.duration));
      w.mats.forEach(m => { m.userData.swap.uSwap.value.z = (1 - Math.pow(1 - t, 1.7)) * w.reach; });
      if (t >= 1) endWave(id);
    });
    return waves.size > 0;
  }
  function tryStone(id, url, at) {
    if ((tried.get(id) || null) === (url || null)) return Promise.resolve();
    tried.set(id, url || null);
    return (url ? stoneTexture(url) : Promise.resolve(null)).then(texture => {
      if ((tried.get(id) || null) !== (url || null)) return;   // another stone was chosen while this one loaded
      endWave(id);
      const mats = materials.objectMaterials(id).filter(m => m.userData.swap);
      let reach = 1;
      scene.traverse(o => {
        if (!o.isMesh || !mats.includes(o.material)) return;
        const b = o.geometry.boundingBox;
        reach = Math.max(reach, Math.hypot(...['x', 'y', 'z'].map((k, i) => Math.max(Math.abs(b.min[k] - at[i]), Math.abs(b.max[k] - at[i])))));
      });
      mats.forEach(m => {
        const u = m.userData.swap;
        u.uSwapTo.value = texture;
        u.uSwap.value.y = texture ? 1 : 0;
        u.uSwap.value.z = 0.001;
        u.uSwapAt.value.set(...at);
      });
      waves.set(id, { mats, start: performance.now(), reach: reach + 0.8, duration: reducedMotion ? 1 : Math.min(2400, 900 + reach * 130) });
      onRedraw();
    });
  }

  let highlighted = null;
  function setHighlight(objectId) {
    if (highlighted) materials.objectMaterials(highlighted).forEach(m => { m.emissive.set('#000000'); });
    highlighted = objectId;
    // A faint warm lift -- enough to say "this one", never enough to change
    // how the stone itself reads.
    if (objectId) materials.objectMaterials(objectId).forEach(m => { m.emissive.set('#2a2016'); m.emissiveIntensity = 0.2; });
  }

  const ray = new THREE.Ray(), corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], met = new THREE.Vector3();
  // Is the anchor of `objectId` hidden behind another surface? Bounds first, triangles only of the
  // few parts whose bounds the line of sight goes through: a fraction of a millisecond.
  function isOccluded(camera, anchor, objectId) {
    const o = camera.position.toArray(), d = anchor.map((v, i) => v - o[i]), dist = Math.hypot(...d), far = 1 - 0.12 / dist;
    const crosses = p => {
      let t0 = 0, t1 = far;
      for (let i = 0; i < 3; i++) {
        const a = (p.min[i] - o[i]) / d[i], b = (p.max[i] - o[i]) / d[i];
        t0 = Math.max(t0, Math.min(a, b));
        t1 = Math.min(t1, Math.max(a, b));
      }
      return t0 < t1;
    };
    ray.origin.copy(camera.position);
    ray.direction.set(...d).normalize();
    return solids.some(p => {
      if (p.object === objectId || !groupOf(p.group).visible || !crosses(p)) return false;
      if (!p.batch) return true;
      const pos = p.batch.mesh.geometry.attributes.position;
      for (let i = p.from; i < p.to; i += 3) {
        corner.forEach((v, k) => v.fromBufferAttribute(pos, i + k));
        if (ray.intersectTriangle(corner[0], corner[1], corner[2], false, met) && met.distanceTo(ray.origin) < dist - 0.12) return true;
      }
      return false;
    });
  }

  function resize(width, height) {
    stage.resize(width, height);
  }

  // Ready for a first frame once the procedural textures are painted and
  // every material's shader is compiled -- both off the main thread where
  // the browser can (workers; KHR_parallel_shader_compile), so the page
  // does not freeze on the first render. Nothing is drawn before that.
  // While the painters finish, one draw (still under the loading cover)
  // compiles what compile() cannot reach -- the shadow pass, the mirror, the
  // last pass -- and renders the shadow map. Everything is drawn into the
  // stage's own picture, so that is what the shaders are compiled for.
  function warmUp() {
    const camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 400);
    camera.position.set(16, 6, 23);
    camera.lookAt(0, 2, 1);
    stage.render(scene, camera);
  }
  let isReady = false;
  renderer.setRenderTarget(stage.picture);
  const ready = Promise.all([materials.ready, renderer.compileAsync(scene, new THREE.PerspectiveCamera()).then(warmUp)])
    .then(() => { isReady = true; });

  function render(camera) {
    if (!isReady) return;
    stage.render(scene, camera);
  }

  function dispose() {
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    materials.dispose();
    stage.dispose();
    motion.dispose();
    stones.forEach(p => p.then(t => t.dispose(), () => {}));
    studio.dispose();
    renderer.dispose();
  }

  paintLook();
  return {
    renderer, scene, ready, setHiddenGroups, setHighlight, isOccluded, resize, render, update, arrive, lightUp, hurry: () => motion.hurry(performance.now()), tryStone, lower: stage.lower, dispose, setLook, look: () => current,
    loadPhotos: materials.loadPhotos, groupNames: () => Array.from(groups.keys()),
  };
}
