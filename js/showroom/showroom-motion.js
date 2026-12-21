// js/showroom/showroom-motion.js
//
// What moves in the house itself (2026-12-21), all of it in the vertex and
// fragment shaders, so a thousand pieces cost what one does:
//   - the house comes together out of its own slabs, and a wall a room opens
//     through leaves the same way it came, piece by piece;
//   - a stone tried on a piece spreads over it from the point pressed.
// Every vertex knows its piece (`aPart`: the piece's centre, its visibility
// group and its turn within the group); every group has one number, how far
// it is built (0 away, 1 in place). At 1 the shader does nothing.
import * as THREE from '../../vendor/three/three.module.js';

export const MAX_GROUPS = 20;

const PART_PARS = `
attribute vec4 aPart;
uniform vec4 uGroups[${MAX_GROUPS}];
float srHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void srAssemble(inout vec3 p, inout vec3 n) {
  vec4 g = uGroups[int(aPart.w)];
  if (g.x >= 1.0) return;
  float t = clamp(g.x * 2.3 - fract(aPart.w) * 1.3, 0.0, 1.0);
  float k = pow(1.0 - t, 3.0);
  float h = srHash(aPart.xyz);
  float a = k * g.w * (h - 0.5) * 3.2, b = k * g.w * (fract(h * 7.31) - 0.5) * 1.6;
  mat3 turn = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a)) * mat3(1.0, 0.0, 0.0, 0.0, cos(b), sin(b), 0.0, -sin(b), cos(b));
  vec2 away = normalize(aPart.xz + vec2(h - 0.45, 0.35 - h));
  p = aPart.xyz + turn * (p - aPart.xyz) * smoothstep(0.0, 0.3, t) + vec3(away.x * g.y, g.z * (0.55 + 0.9 * h), away.y * g.y) * k;
  n = turn * n;
}`;

const SWAP_FRAG_PARS = `
varying vec3 vSrPos;
varying vec3 vSrNormal;
uniform sampler2D uSwapFrom;
uniform sampler2D uSwapTo;
uniform vec4 uSwap;        // a stone was there, a stone comes, how far the front is (m), the stone's roughness
uniform vec3 uSwapAt;
vec3 srStone(sampler2D stone) {
  vec3 a = abs(vSrNormal);
  vec2 uv = a.y > a.x && a.y > a.z ? vec2(vSrPos.x, -vSrPos.z) : a.x > a.z ? vSrPos.zy : vSrPos.xy;
  return texture2D(stone, uv / vec2(2.9, 1.7) + 0.13).rgb;
}`;

// The assembly, on any material; with `swap`, the stone tried on as well.
// One function each, so materials share their compiled programs; what
// differs between them is read from `this`.
let groupUniform = null;
function assembled(shader) {
  shader.uniforms.uGroups = groupUniform;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + PART_PARS)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 srP = position; srAssemble(srP, objectNormal);')
    .replace('#include <begin_vertex>', 'vec3 transformed = srP;');
}
function assembledSwap(shader) {
  assembled(shader);
  Object.assign(shader.uniforms, this.userData.swap);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSrPos;\nvarying vec3 vSrNormal;')
    .replace('vec3 transformed = srP;', 'vec3 transformed = srP;\nvSrPos = position; vSrNormal = normal;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + SWAP_FRAG_PARS)
    .replace('#include <map_fragment>', `#include <map_fragment>
      float srOn = 0.0, srEdge = 0.0;
      if (uSwap.x + uSwap.y > 0.0 || uSwap.z > 0.0) {
        float srD = distance(vSrPos, uSwapAt) + (sin(vSrPos.x * 7.0 + vSrPos.y * 5.0) + sin(vSrPos.z * 8.0 - vSrPos.y * 6.0)) * 0.05;
        float srM = 1.0 - smoothstep(uSwap.z - 0.12, uSwap.z, srD);
        vec3 srBefore = uSwap.x > 0.5 ? srStone(uSwapFrom) : diffuseColor.rgb;
        vec3 srAfter = uSwap.y > 0.5 ? srStone(uSwapTo) : diffuseColor.rgb;
        diffuseColor.rgb = mix(srBefore, srAfter, srM);
        srOn = mix(uSwap.x, uSwap.y, srM);
        srEdge = smoothstep(uSwap.z - 0.5, uSwap.z - 0.06, srD) * srM;
      }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, uSwap.w, srOn);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * srEdge * 0.9;');
}
function assembledDepth(shader) {
  shader.uniforms.uGroups = groupUniform;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + PART_PARS)
    .replace('#include <begin_vertex>', 'vec3 transformed = position; vec3 srN = vec3(0.0, 1.0, 0.0); srAssemble(transformed, srN);');
}

// How a group's pieces come and go: metres outwards, metres up, how much they turn.
const WAYS = {
  site: [2.5, 0.6, 0.35], 'gf-floors': [3, 1.2, 0.3], stair: [0.3, 3, 0.2], roof: [1.5, 7, 0.35],
  'gf-interior': [0, 2.4, 0], 'uf-interior': [0, 3, 0], 'gf-roof': [3, 5, 0.5], 'uf-floor': [2, 4, 0.3],
};
const WALL_WAY = [4.2, 3.6, 0.9];
// The order they come in: seconds after the first.
const ARRIVE = {
  site: 0, 'gf-floors': 0.3, 'gf-west': 0.6, 'gf-north': 0.7, 'gf-east': 0.85, 'gf-south': 1.0, stair: 1.0, 'gf-interior': 1.2,
  'uf-floor': 1.35, 'gf-roof': 1.5, 'uf-west': 1.6, 'uf-north': 1.7, 'uf-east': 1.85, 'uf-south': 2.0, 'bath-south': 1.8, 'uf-interior': 2.1, roof: 2.6,
};
const LAST = Math.max(...Object.values(ARRIVE));

const easeIO = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// `onVisible(name, on)`: a group begins to be seen, or is gone.
export function createMotion({ onVisible }) {
  const values = Array.from({ length: MAX_GROUPS }, () => new THREE.Vector4(1, 0, 0, 0));
  groupUniform = { value: values };
  const index = new Map();    // group name -> its number
  const moves = new Map();    // group name -> { from, to, start, duration }
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = assembledDepth;

  function indexOf(name) {
    if (!index.has(name)) {
      if (index.size >= MAX_GROUPS) throw new Error('too many groups');
      const [out, lift, turn] = WAYS[name] || WALL_WAY;
      values[index.size].set(1, out, lift, turn);
      index.set(name, index.size);
    }
    return index.get(name);
  }
  const built = name => values[indexOf(name)].x;

  // The pieces' numbers for everything a batch gained since the last call.
  function stamp(batch, group, min, max, piece) {
    if (!batch.part) batch.part = [];
    const c = [0, 1, 2].map(i => (min[i] + max[i]) / 2);
    // Furniture travels as whole things: a piece with its own middle, the rest by the spot of the floor it is over.
    if (piece) { c[0] = piece[0]; c[1] = piece[1]; c[2] = piece[2]; } else if (/interior/.test(group)) { c[0] = Math.round(c[0] / 1.6) * 1.6; c[2] = Math.round(c[2] / 1.6) * 1.6; c[1] = group === 'gf-interior' ? 0.5 : 3.8; }
    const low = group.startsWith('uf') || group === 'gf-roof' || group === 'bath-south' ? 3.7 : 0.3;
    const h = Math.abs(Math.sin(c[0] * 12.9 + c[1] * 78.2 + c[2] * 37.7) * 43758.5) % 1;
    const turn = Math.min(0.98, Math.max(0, ((c[1] - low) / 3.2) * 0.62 + h * 0.34));   // from the bottom up, not quite in rows
    const w = indexOf(group) + turn;
    for (let n = batch.part.length / 4; n < batch.pos.length / 3; n++) batch.part.push(c[0], c[1], c[2], w);
  }

  function dress(mesh, swappable) {
    const m = mesh.material;
    if (!m.userData.dressed) {
      m.userData.dressed = true;
      if (swappable) {
        m.userData.swap = { uSwapFrom: { value: null }, uSwapTo: { value: null }, uSwap: { value: new THREE.Vector4(0, 0, 0, 0.22) }, uSwapAt: { value: new THREE.Vector3() } };
        m.onBeforeCompile = assembledSwap;
      } else m.onBeforeCompile = assembled;
      // Both names end in the same patched chunks: the key keeps their programs apart.
      m.customProgramCacheKey = () => (swappable ? 'sr-swap' : 'sr-part');
    }
    mesh.customDepthMaterial = depth;
    mesh.geometry.boundingSphere.radius += 9;   // still in the picture while its pieces are on their way
  }

  function move(name, to, delay, duration, now) {
    const from = built(name);
    const running = moves.get(name);
    if ((running ? running.to : from) === to) return;
    if (to > 0) onVisible(name, true);
    moves.set(name, { from, to, start: now + delay, duration });
  }

  // Which groups are away from now on. At once, or each in its turn: the top leaves first and comes back last.
  function setAway(hidden, { animate = false, now = performance.now() } = {}) {
    index.forEach((i, name) => {
      const to = hidden.includes(name) ? 0 : 1;
      if (!animate) { moves.delete(name); values[i].x = to; onVisible(name, to === 1); return; }
      const order = ARRIVE[name] / LAST;
      move(name, to, (to ? order : 1 - order) * 420, to ? 1150 : 950, now);
    });
  }

  // The house comes together from nothing. `pace`: 1 the whole show, less -- quicker.
  function arrive(hidden, pace, now) {
    index.forEach((i, name) => {
      moves.delete(name);
      values[i].x = 0;
      onVisible(name, false);
      if (!hidden.includes(name)) move(name, 1, ARRIVE[name] * 1000 * pace, 1700 * pace, now);
    });
    return (LAST * 1000 + 1700) * pace;
  }

  // Whatever is still on its way gets there now.
  function hurry(now) {
    moves.forEach((m, name) => { if (m.to === 1) moves.set(name, { from: built(name), to: 1, start: now, duration: 450 }); });
  }

  function update(now) {
    moves.forEach((m, name) => {
      const t = Math.min(1, Math.max(0, (now - m.start) / m.duration));
      values[indexOf(name)].x = m.from + (m.to - m.from) * easeIO(t);
      if (t < 1) return;
      moves.delete(name);
      if (m.to === 0) onVisible(name, false);
    });
    return moves.size > 0;
  }

  return { indexOf, built, stamp, dress, setAway, arrive, hurry, update, dispose: () => depth.dispose() };
}
