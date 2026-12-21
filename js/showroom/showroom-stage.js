// js/showroom/showroom-stage.js
//
// What the house stands in (2026-12-21): a floor of polished Sahara Noir
// that mirrors it, a sky with a band of light along the horizon, and the
// last pass over the picture -- a soft bloom round whatever is bright, a
// vignette, a trace of grain (it also keeps the sky free of bands).
// Three levels of quality: a device that cannot keep up loses resolution
// first, then the mirror and the bloom, never the house.
import * as THREE from '../../vendor/three/three.module.js';

const SKY_GLSL = `
uniform vec3 uSkyTop; uniform vec3 uSkyLow; uniform vec3 uSkyGlow;
vec3 srSky(vec3 d) {
  float h = max(d.y, 0.0);
  float toward = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(vec2(-0.55, -0.83)));   // the light stands behind the house
  vec3 c = mix(uSkyLow, uSkyTop, 1.0 - exp(-h * 4.2));
  return c + uSkyGlow * exp(-h * 7.0) * (0.12 + 0.88 * pow(toward, 3.0));
}`;

export function createStage(renderer, { floorUrl, base, onChange }) {
  const FLOOR_Y = -base.depth;   // the base stands on the floor
  const group = new THREE.Group();
  const sky = { uSkyTop: { value: new THREE.Color() }, uSkyLow: { value: new THREE.Color() }, uSkyGlow: { value: new THREE.Color() } };

  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: sky,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = 0.0; }',
    fragmentShader: SKY_GLSL + 'varying vec3 vDir; void main() { gl_FragColor = vec4(srSky(normalize(vDir)), 1.0); }',
  }));
  dome.frustumCulled = false;
  dome.renderOrder = -10;

  const blank = new THREE.DataTexture(new Uint8Array([20, 19, 18, 255]), 1, 1);
  blank.colorSpace = THREE.SRGBColorSpace;
  blank.needsUpdate = true;
  const mirrorTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const floorUniforms = Object.assign({
    tMirror: { value: mirrorTarget.texture }, uMirror: { value: new THREE.Matrix4() }, uMirrorOn: { value: 1 }, uTexel: { value: new THREE.Vector2() },
    tStone: { value: blank }, uBase: { value: new THREE.Vector4(base.x0, base.x1, base.z0, base.z1) },
    uPool: { value: new THREE.Color() }, uSeam: { value: new THREE.Color() },
  }, sky);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(170, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: floorUniforms,
    vertexShader: `uniform mat4 uMirror; varying vec4 vMirror; varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vMirror = uMirror * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: SKY_GLSL + `
      uniform sampler2D tMirror; uniform sampler2D tStone; uniform float uMirrorOn; uniform vec2 uTexel; uniform vec4 uBase; uniform vec3 uPool; uniform vec3 uSeam;
      varying vec4 vMirror; varying vec3 vW;
      void main() {
        vec3 v = normalize(vW - cameraPosition);
        float far = length(vW.xz);
        vec3 stone = texture2D(tStone, vW.xz / vec2(6.4, 3.9)).rgb;
        float vein = dot(stone, vec3(0.333));
        vec2 q = max(vec2(uBase.x - vW.x, uBase.z - vW.z), vec2(vW.x - uBase.y, vW.z - uBase.w));
        float edge = length(max(q, 0.0));                                   // metres from the base
        vec3 up = reflect(v, vec3(0.0, 1.0, 0.0));
        vec3 mirror = srSky(up);
        if (uMirrorOn > 0.5) {
          vec2 uv = vMirror.xy / vMirror.w;
          uv += (vein - 0.02) * 0.012;                                      // the veins catch the light a little differently
          float soft = 1.0 + min(edge, 14.0) * 0.32;                        // sharp at the foot, softer further out
          vec3 sum = vec3(0.0);
          float lod = log2(soft);                                           // blurred copies of the mirror, made by the GPU itself
          for (int i = -2; i <= 2; i++) sum += min(textureLod(tMirror, uv + vec2(0.0, float(i)) * uTexel * soft * 0.9, lod).rgb, vec3(3.0));
          mirror = sum / 5.0;
        }
        float fresnel = 0.16 + 0.74 * pow(1.0 - clamp(-v.y, 0.0, 1.0), 3.2);
        float pool = exp(-far * far / 420.0);
        float contact = 1.0 - 0.75 * exp(-edge * 1.7);
        vec3 col = stone * uPool * pool * contact + mirror * fresnel * (0.86 + vein * 0.5);
        col += uSeam * exp(-edge * 2.6);
        gl_FragColor = vec4(mix(col, srSky(vec3(v.x, 0.0, v.z)), smoothstep(45.0, 160.0, far)), 1.0);
      }`,
  }));
  floor.position.y = FLOOR_Y;
  floor.renderOrder = -5;
  group.add(dome, floor);

  new THREE.TextureLoader().load(floorUrl, t => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    floorUniforms.tStone.value = t;
    onChange();
  });

  // ---- the mirror: the scene from under the floor ----------------------------------
  const mirrorCam = new THREE.PerspectiveCamera();
  const normal = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(0, FLOOR_Y - 0.03, 0);   // a hair lower: the base keeps its underside
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), turn = new THREE.Matrix4();
  function drawMirror(scene, camera) {
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    turn.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(turn).add(eye);
    mirrorCam.position.set(eye.x, 2 * FLOOR_Y - eye.y, eye.z);
    mirrorCam.up.set(0, 1, 0).applyMatrix4(turn).reflect(normal);
    mirrorCam.lookAt(look.x, 2 * FLOOR_Y - look.y, look.z);
    mirrorCam.far = camera.far;
    mirrorCam.updateMatrixWorld();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    floorUniforms.uMirror.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    // Nothing below the floor: the near plane lies in it.
    plane.setFromNormalAndCoplanarPoint(normal, at).applyMatrix4(mirrorCam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = mirrorCam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w;
    floor.visible = false;
    renderer.setRenderTarget(mirrorTarget);
    renderer.clear();
    renderer.render(scene, mirrorCam);
    floor.visible = true;
  }

  // ---- the last pass ------------------------------------------------------------------
  const screen = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  screen.add(quad);
  const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const pass = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial(Object.assign({ uniforms, vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false }, extra));
  const down = pass({ map: { value: null }, texel: { value: new THREE.Vector2() }, cut: { value: 0 } }, `
    uniform sampler2D map; uniform vec2 texel; uniform float cut; varying vec2 vUv;
    vec3 at(vec2 o) { return min(texture2D(map, vUv + o * texel).rgb, vec3(12.0)); }
    void main() {
      vec3 c = at(vec2(0.0)) * 4.0 + at(vec2(-1.0)) + at(vec2(1.0)) + at(vec2(1.0, -1.0)) + at(vec2(-1.0, 1.0));
      c /= 8.0;
      if (cut > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(cut * 0.7, cut * 1.6, l); }
      gl_FragColor = vec4(c, 1.0);
    }`);
  const up = pass({ map: { value: null }, texel: { value: new THREE.Vector2() } }, `
    uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
    vec3 at(float x, float y) { return texture2D(map, vUv + vec2(x, y) * texel).rgb; }
    void main() { gl_FragColor = vec4((at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0) + (at(-0.5, 0.5) + at(0.5, 0.5) + at(-0.5, -0.5) + at(0.5, -0.5)) * 2.0) / 12.0, 1.0); }`,
  { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const last = pass({ map: { value: null }, glow: { value: null }, bloom: { value: 0 }, shade: { value: 0.4 } }, `
    uniform sampler2D map; uniform sampler2D glow; uniform float bloom; uniform float shade; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(map, vUv).rgb;
      if (bloom > 0.0) c += texture2D(glow, vUv).rgb * bloom;
      vec2 d = vUv - 0.5;
      c *= 1.0 - shade * smoothstep(0.12, 0.62, dot(d, d) * 1.5);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
    }`);
  const half = { type: THREE.HalfFloatType, depthBuffer: false };
  const picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const glows = [0, 1, 2, 3, 4].map(() => new THREE.WebGLRenderTarget(4, 4, half));
  const draw = (material, target, clear = true) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.autoClear = clear;
    renderer.render(screen, flat);
    renderer.autoClear = true;
  };
  function drawBloom() {
    let from = picture;
    glows.forEach((g, i) => {
      down.uniforms.map.value = from.texture;
      down.uniforms.texel.value.set(1 / from.width, 1 / from.height);
      down.uniforms.cut.value = i === 0 ? level.cut : 0;
      draw(down, g);
      from = g;
    });
    for (let i = glows.length - 1; i > 0; i--) {
      up.uniforms.map.value = glows[i].texture;
      up.uniforms.texel.value.set(1 / glows[i].width, 1 / glows[i].height);
      draw(up, glows[i - 1], false);
    }
  }

  const LEVELS = [
    { ratio: 1.75, mirror: 0.6, bloom: true },
    { ratio: 1.25, mirror: 0.4, bloom: true },
    { ratio: 1, mirror: 0, bloom: false },
  ];
  const level = { index: 0, cut: 1 };
  let bloom = 0, size = [4, 4];
  function resize(width, height) {
    size = [width, height];
    const L = LEVELS[level.index];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, L.ratio));
    renderer.setSize(width, height, false);
    const w = renderer.domElement.width, h = renderer.domElement.height;
    picture.setSize(w, h);
    glows.forEach((g, i) => g.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    if (L.mirror) mirrorTarget.setSize(Math.max(2, Math.round(w * L.mirror)), Math.max(2, Math.round(h * L.mirror)));
    floorUniforms.uMirrorOn.value = L.mirror ? 1 : 0;
    floorUniforms.uTexel.value.set(1 / mirrorTarget.width, 1 / mirrorTarget.height);
  }
  // One level down; false when there is nothing left to give up.
  function lower() {
    if (level.index >= LEVELS.length - 1) return false;
    level.index++;
    resize(...size);
    return true;
  }

  // The look's own share: `s` holds colours and numbers already mixed for this moment.
  function paint(s) {
    sky.uSkyTop.value.copy(s.skyTop); sky.uSkyLow.value.copy(s.skyLow); sky.uSkyGlow.value.copy(s.skyGlow);
    floorUniforms.uPool.value.copy(s.pool); floorUniforms.uSeam.value.copy(s.seam);
    bloom = s.bloom; level.cut = s.bloomCut; last.uniforms.shade.value = s.shade;
  }

  function render(scene, camera) {
    const L = LEVELS[level.index];
    if (L.mirror) drawMirror(scene, camera);
    renderer.setRenderTarget(picture);
    renderer.clear();
    renderer.render(scene, camera);
    const glowing = L.bloom && bloom > 0;
    if (glowing) drawBloom();
    last.uniforms.map.value = picture.texture;
    last.uniforms.glow.value = glows[0].texture;
    last.uniforms.bloom.value = glowing ? bloom : 0;
    draw(last, null);
  }

  function dispose() {
    [picture, mirrorTarget, ...glows].forEach(t => t.dispose());
    [down, up, last, dome.material, floor.material].forEach(m => m.dispose());
    [quad.geometry, dome.geometry, floor.geometry].forEach(g => g.dispose());
    floorUniforms.tStone.value.dispose();
  }

  return { group, picture, resize, lower, paint, render, dispose, level: () => level.index };
}
