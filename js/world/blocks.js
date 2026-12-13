// Six glass blocks, one per service (the Igloo idea: one unique block per project). Each is a cut-out slice of a
// world: a cross-section below (soil strata with roots and stones, a pond in section, stacked planks, polished
// stone) and a small procedural scene living on top (grass in the wind, water shimmering, a sculpture turning).
// They light up when the ideas from Peter's head arrive.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SNOISE } from './glsl.js';
import { ell, sph, cap, smin, smax, perlin, sampleGrid, surfaceNets } from './sdf.js';

const DEG = Math.PI / 180;
export const BLOCK = { size: 1.7, ringR: 8, angles: [130, 150, 170, 190, 210, 230], heights: [0.15, 0.6, 0.05, 0.55, 0.1, 0.5] };
const FLOOR = -0.12;   // top of the cut slab = the ground of each little world (block-local)
const BASE = -0.8;     // bottom of the slab
const HALF = 0.76;     // slab half-width (the glass is 0.85)
const F = FLOOR.toFixed(3);
const ENV = 0.3;       // how much of the studio environment reaches inside the blocks
const TINT = {
  // same accents as the category emblems (tools/emblems.mjs)
  badesoe: '#2bbfc2', genbrugstrae: '#f0a35a', stenportal: '#e9dcc0',
  'vild-have': '#f6c533', traeterrasse: '#4fae6a', vaegmalerier: '#8fe6c4',
};

function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------------------------------------------------------------- materials */
function glassMaterial(tint, rich, U, act) {
  const m = rich
    ? new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.08, ior: 1.45,   // thin vitrine walls, not a solid block
      attenuationColor: new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.7), attenuationDistance: 6,
      clearcoat: 0.5, clearcoatRoughness: 0.03, envMapIntensity: 0.55, specularIntensity: 0.7,
    })
    // cheap glass: no diffuse at all, reflections and the rim added on top, the background dimmed only at the edges
    : new THREE.MeshStandardMaterial({ color: 0x000000, metalness: 0, roughness: 0.06, transparent: true, envMapIntensity: 1.3,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.depthWrite = false;   // so the arriving ideas and the water inside still draw over the glass
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uAct = act; sh.uniforms.uTint = { value: new THREE.Color(tint) };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uAct; uniform vec3 uTint;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float fres = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
  totalEmissiveRadiance += uTint * fres * (0.02 + 0.2 * uAct);`)
      // a point light on near-mirror glass makes a tiny, enormous highlight that blooms over the whole block
      .replace('#include <opaque_fragment>', rich ? '#include <opaque_fragment>' : `diffuseColor.a = mix(0.06, 0.55, fres);
  #include <opaque_fragment>`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directSpecular = min(reflectedLight.directSpecular * 0.05, vec3(0.35));
  #ifdef USE_CLEARCOAT
  clearcoatSpecularDirect = min(clearcoatSpecularDirect * 0.05, vec3(0.35));
  #endif
  // the studio's light panels reflected in the rounded rim read as a hard white line: keep them soft
  reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.1));
  #ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect = min(clearcoatSpecularIndirect, vec3(0.08));
  #endif`);
  };
  m.customProgramCacheKey = () => 'psk-glass-' + (rich ? 1 : 0);
  return m;
}

// object-space colour patterns; each body writes vec3 c from vec3 q
const PAT = {
  marble: `vec3 p3 = q * 3.0; float v = abs(sin((p3.x + p3.y * 1.7 + fbm3(p3 * 1.4) * 2.6) * 3.0));
    c = mix(vec3(0.74, 0.72, 0.68), vec3(0.5, 0.48, 0.44), pow(1.0 - v, 10.0) * 0.6) * (0.94 + 0.06 * snoise(p3 * 6.0));`,
  nero: `vec3 p3 = q * 2.4; float v = abs(sin((p3.x * 1.3 + p3.y * 0.6 + p3.z * 0.8 + fbm3(p3 * 1.5) * 3.2) * 2.2));
    float vein = pow(1.0 - v, 40.0) * smoothstep(-0.2, 0.5, snoise(p3 * 0.7 + 9.0));
    c = mix(vec3(0.02, 0.022, 0.022), vec3(0.55, 0.53, 0.5), vein * 0.7) * (0.85 + 0.15 * fbm3(q * 9.0));`,
  granite: `c = mix(vec3(0.2, 0.2, 0.2), vec3(0.32, 0.31, 0.3), 0.5 + 0.5 * fbm3(q * 7.0));
    c = mix(c, vec3(0.07, 0.07, 0.075), smoothstep(0.5, 0.7, snoise(q * 48.0)) * 0.85);
    c = mix(c, vec3(0.7, 0.67, 0.63), smoothstep(0.62, 0.8, snoise(q * 61.0 + 7.0)) * 0.6);
    c = mix(c, vec3(0.55, 0.38, 0.32), smoothstep(0.7, 0.85, snoise(q * 35.0 + 3.0)) * 0.5);`,
  leafTop: `float n = fbm3(q * 9.0), m = fbm3(q * 26.0 + 5.0);
    c = mix(vec3(0.16, 0.3, 0.09), vec3(0.42, 0.58, 0.2), smoothstep(-0.35, 0.45, n)) * (0.82 + 0.3 * m);`,
  leafSide: `float n = fbm3(q * 9.0), m = fbm3(q * 26.0 + 5.0);
    c = mix(vec3(0.07, 0.15, 0.05), vec3(0.24, 0.38, 0.12), smoothstep(-0.35, 0.45, n)) * (0.8 + 0.3 * m);`,
  bark: `float n = fbm3(q * vec3(38.0, 5.0, 38.0)), m = fbm3(q * 60.0);
    c = mix(vec3(0.17, 0.12, 0.09), vec3(0.36, 0.29, 0.22), 0.5 + 0.5 * n) * (0.85 + 0.25 * m);`,
  stone: `c = mix(vec3(0.3, 0.29, 0.27), vec3(0.46, 0.45, 0.41), 0.5 + 0.5 * fbm3(q * 5.0));`,
  moss: `float n = fbm3(q * 6.0); c = mix(vec3(0.05, 0.1, 0.04), vec3(0.17, 0.29, 0.09), 0.5 + 0.5 * n);
    c = mix(c, vec3(0.09, 0.07, 0.045), smoothstep(0.3, 0.7, snoise(q * 2.5)) * 0.45);
    c *= 0.85 + 0.3 * smoothstep(0.4, 0.9, snoise(q * 30.0));`,
  meadow: `float n = fbm3(q * 7.0); c = mix(vec3(0.05, 0.04, 0.025), vec3(0.11, 0.15, 0.05), 0.5 + 0.5 * n);`,
  gravel: `c = mix(vec3(0.2, 0.19, 0.17), vec3(0.44, 0.42, 0.38), 0.5 + 0.5 * snoise(q * 42.0));
    c *= 0.7 + 0.4 * smoothstep(-0.3, 0.6, snoise(q * 21.0 + 3.0));`,
  // timber with the grain running along x (planks, the bench top)
  plank: `float gl = q.z * 30.0 + fbm3(vec3(q.x * 1.2, q.y * 6.0, q.z * 6.0)) * 2.2; float rr = abs(fract(gl) - 0.5) * 2.0;
    c = mix(vec3(0.3, 0.17, 0.08), vec3(0.5, 0.32, 0.16), smoothstep(0.0, 0.9, rr)) * (0.92 + 0.08 * snoise(q * vec3(4.0, 40.0, 40.0)));`,
  // floor boards seen from above, running along z
  boards: `float L = q.x * 9.0 + 0.5; float id = floor(L), f = fract(L);
    float rr = fract(sin(id * 41.7) * 43758.5453);
    float g = sin((q.x * 9.0 + snoise(vec3(q.x * 4.0, q.z * 1.5, id)) * 0.6) * 46.0);
    c = mix(vec3(0.22, 0.13, 0.065), vec3(0.42, 0.27, 0.14), rr) * (0.88 + 0.08 * g);
    c *= 0.35 + 0.65 * smoothstep(0.0, 0.035, f) * smoothstep(1.0, 0.965, f);`,
  // stacked planks in section, the side of the carpentry slab
  planks: `float L = (${F} - q.y) * 11.0; float id = floor(L), f = fract(L);
    float rr = fract(sin(id * 78.233) * 43758.5453); float al = q.x + q.z;
    float g = sin(al * 70.0 + snoise(vec3(al * 2.0, id * 3.0, L)) * 5.0);
    c = mix(vec3(0.2, 0.11, 0.055), vec3(0.44, 0.28, 0.15), rr) * (0.86 + 0.1 * g);
    c *= 0.3 + 0.7 * smoothstep(0.0, 0.07, f) * smoothstep(1.0, 0.93, f);`,
  // soil in section: grass line, dark humus with roots, loam with stones, a clay band, gravel
  earth: `float dp = ${F} - q.y + 0.04 * fbm3(vec3(q.x * 2.0, q.y * 0.6, q.z * 2.0) * 3.0);
    c = vec3(0.04, 0.03, 0.022);
    c = mix(c, vec3(0.13, 0.085, 0.052), smoothstep(0.07, 0.11, dp));
    c = mix(c, vec3(0.3, 0.22, 0.14), smoothstep(0.3, 0.33, dp));
    c = mix(c, vec3(0.2, 0.19, 0.17), smoothstep(0.43, 0.46, dp));
    c *= 0.82 + 0.18 * snoise(q * 34.0);
    float pb = smoothstep(0.55, 0.68, snoise(q * vec3(15.0, 19.0, 15.0)));
    c = mix(c, vec3(0.46, 0.44, 0.4) * (0.75 + 0.35 * snoise(q * 80.0)), pb * smoothstep(0.12, 0.18, dp) * (0.4 + 0.6 * smoothstep(0.4, 0.46, dp)));
    float rt = 1.0 - smoothstep(0.0, 0.06, abs(snoise(vec3(q.x * 8.0 + q.z * 8.0, q.y * 2.2, q.z * 3.0))));
    c = mix(c, vec3(0.38, 0.27, 0.18), rt * (1.0 - smoothstep(0.1, 0.32, dp)) * 0.6);
    c = mix(c, vec3(0.16, 0.24, 0.08), (1.0 - smoothstep(0.0, 0.025, dp)) * 0.8);`,
};

// MeshStandard with one pattern on faces pointing up and another on the sides (object space)
function surface(top, side = top, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPat; varying vec3 vNo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = position; vNo = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPat; varying vec3 vNo;\n${SNOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  { vec3 q = vPat; vec3 c, ct;
    { ${PAT[top]} ct = c; }
    ${top === side ? 'c = ct;' : `{ ${PAT[side]} }`}
    diffuseColor.rgb *= mix(c, ct, smoothstep(0.5, 0.85, normalize(vNo).y)); }`);
  };
  m.customProgramCacheKey = () => `psk-surf-${top}-${side}`;
  return m;
}

// the cut slab every world stands on (geometry in block-local coordinates, so the strata line up)
function slab(top, side, opts, y0 = BASE, y1 = FLOOR) {
  const g = new RoundedBoxGeometry(HALF * 2, y1 - y0, HALF * 2, 3, 0.025).translate(0, (y0 + y1) / 2, 0);
  const mesh = new THREE.Mesh(g, surface(top, side, opts));
  mesh.receiveShadow = true;
  return mesh;
}

// instanced plants that sway: displacement grows with height above `base`
function swaying(material, U, amp = 0.05, base = FLOOR) {
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey?.() || '';
  material.onBeforeCompile = (sh, rd) => {
    if (prev) prev(sh, rd);                              // keep a surface() pattern if there is one
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <project_vertex>', `
  vec4 ip = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  ip = instanceMatrix * ip;
  #endif
  float hh = max(ip.y - ${base.toFixed(3)}, 0.0);
  ip.x += sin(uTime * 1.4 + ip.x * 6.0 + ip.z * 4.0) * ${amp.toFixed(3)} * hh * hh * 9.0;
  ip.z += cos(uTime * 1.1 + ip.z * 5.0) * ${(amp * 0.6).toFixed(3)} * hh * hh * 9.0;
  vec4 mvPosition = modelViewMatrix * ip;
  gl_Position = projectionMatrix * mvPosition;`);
  };
  material.customProgramCacheKey = () => `psk-sway-${amp}-${base}-${prevKey}`;
  return material;
}

function pebble(r, seed, detail = 2) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = perlin(v.x * 9 / r * 0.05 + seed, v.y * 9 / r * 0.05, v.z * 9 / r * 0.05);
    v.multiplyScalar(1 + 0.22 * n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// a tapered grass/weed blade, pivot at the root
function bladeGeometry(w, segs = 5) {
  const g = new THREE.PlaneGeometry(w, 1, 1, segs).translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * 0.92)); p.setZ(i, y * y * 0.12); }
  g.computeVertexNormals();
  return g;
}

function meshFromSDF(fn, bounds, h, extra) {
  const grid = sampleGrid(fn, bounds, h);
  const s = surfaceNets(grid, grid.f);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
  g.setIndex(new THREE.BufferAttribute(s.index, 1));
  if (extra) extra(g, s.position);
  return g;
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color(), E = new THREE.Euler();

/* ---------------------------------------------------------------- people */
// Small matte figures like the people in an architect's model: Peter (the one in the brown cap) and the customers
// who build with him. Poses are joint angles; a figure is set on the ground automatically unless it sits or swims
// (then its origin is the hips).
const FIG = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.85, emissive: 0x2a2620 });   // matte model-maker white
const FIG_CAP = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, roughness: 0.85 });
const PROP_WOOD = new THREE.MeshStandardMaterial({ color: 0xa47e55, roughness: 0.7 });
const PROP_STONE = new THREE.MeshStandardMaterial({ color: 0x8f8b84, roughness: 0.8 });
const POSE = {
  stand: {},
  talk: { shR: [-0.75, -0.15], elR: -1.1, shL: [0.05, 0.12] },
  point: { shR: [-1.45, -0.12], elR: -0.05, shL: [0.05, 0.12] },
  carry: { hipL: [-0.35, 0.03], kneeL: 0.3, hipR: [0.28, -0.03], kneeR: 0.45, shL: [-0.7, 0.1], elL: -1.2, shR: [-0.7, -0.1], elR: -1.2 },
  lift: { torso: 0.4, hipL: [-0.55, 0.06], kneeL: 0.85, hipR: [-0.55, -0.06], kneeR: 0.85, shL: [-1.15, 0.06], elL: -0.2, shR: [-1.15, -0.06], elR: -0.2 },
  kneel: { torso: 0.2, hipL: [-1.5, 0.05], kneeL: 1.55, hipR: [0.1, -0.05], kneeR: 1.55, shL: [-1.0, 0.1], elL: -0.5, shR: [-1.35, -0.1], elR: -0.35 },
  reach: { shR: [-2.75, -0.12], elR: -0.25, shL: [-0.3, 0.12], elL: -0.6 },
  paint: { shR: [-1.55, -0.05], elR: -0.6, shL: [0.05, 0.14] },
  sit: { sit: true, hipL: [-1.5, 0.08], kneeL: 1.35, hipR: [-1.5, -0.08], kneeR: 1.6, shL: [-0.35, 0.22], elL: -0.4, shR: [-0.35, -0.22], elR: -0.4 },
  swim: { lie: true, shL: [-2.9, 0.25], elL: -0.1, shR: [-0.35, -0.15], elR: -0.2, hipL: [0.15, 0.05], hipR: [-0.2, -0.05] },
};
// The body is one signed-distance surface (rounded limbs blended into the torso, no seams or joints), meshed once per
// pose and size and shared between figures. The skeleton is driven by the same joint angles as POSE.
const FIG_GEO = new Map();
function figureSkeleton(P, s) {
  const root = new THREE.Object3D();
  const node = (parent, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); parent.add(o); return o; };
  const legs = [], arms = [];
  for (const [side, hip, knee] of [[1, P.hipL, P.kneeL], [-1, P.hipR, P.kneeR]]) {
    const th = node(root, side * 0.06 * s, 0, 0, hip[0], hip[1]);
    const kn = node(th, 0, -0.245 * s, 0, knee);
    legs.push([th, kn, node(kn, 0, -0.232 * s, 0), node(kn, 0, -0.248 * s, 0.075 * s)]);
  }
  const torso = node(root, 0, 0, 0, P.torso);
  const head = node(torso, 0, 0.44 * s, 0.006 * s);
  for (const [side, sh, el] of [[1, P.shL, P.elL], [-1, P.shR, P.elR]]) {
    const up = node(torso, side * 0.1 * s, 0.315 * s, 0, sh[0], sh[1]);
    const lo = node(up, 0, -0.158 * s, 0, el);
    arms.push([up, lo, node(lo, 0, -0.142 * s, 0), node(lo, 0, -0.17 * s, 0)]);
  }
  root.updateMatrixWorld(true);
  const W = (o) => o.getWorldPosition(new THREE.Vector3());
  return { legs: legs.map((l) => l.map(W)), arms: arms.map((a) => a.map(W)), head: W(head), hands: arms.map((a) => W(a[3])) };
}
function figureGeometry(P, s, key) {
  if (FIG_GEO.has(key)) return FIG_GEO.get(key);
  const sk = figureSkeleton(P, s);
  const ct = Math.cos(P.torso), st = Math.sin(P.torso), k = 0.028 * s;
  const C = (p, a, b, r1, r2) => cap(p[0], p[1], p[2], a.x, a.y, a.z, b.x, b.y, b.z, r1 * s, r2 * s);
  const segs = [];
  for (const [hip, knee, ankle, toe] of sk.legs) segs.push([hip, knee, 0.052, 0.04], [knee, ankle, 0.039, 0.027], [ankle, toe, 0.027, 0.021]);
  for (const [sh, el, wr, hand] of sk.arms) segs.push([sh, el, 0.034, 0.027], [el, wr, 0.026, 0.02], [wr, hand, 0.023, 0.017]);
  const fn = (x, y, z) => {
    // torso, neck and head in the torso's own (possibly leaning) frame
    const ly = y * ct + z * st, lz = -y * st + z * ct;
    let d = ell(x, ly - 0.04 * s, lz, 0.1 * s, 0.08 * s, 0.07 * s);
    d = smin(d, cap(x, ly, lz * 1.35, 0, 0.07 * s, 0, 0, 0.27 * s, 0, 0.083 * s, 0.098 * s), k);
    d = smin(d, cap(x, ly, lz * 1.3, -0.095 * s, 0.305 * s, 0, 0.095 * s, 0.305 * s, 0, 0.042 * s, 0.042 * s), k);
    d = smin(d, cap(x, ly, lz, 0, 0.3 * s, 0, 0, 0.41 * s, 0.004 * s, 0.03 * s, 0.027 * s), k * 0.6);
    d = Math.min(d, ell(x, ly - 0.44 * s, lz - 0.006 * s, 0.058 * s, 0.07 * s, 0.062 * s));
    const p = [x, y, z];
    for (const [a, b, r1, r2] of segs) d = smin(d, C(p, a, b, r1, r2), k);
    return d;
  };
  const pts = [...sk.legs.flat(), ...sk.arms.flat(), sk.head];
  const lo = pts.reduce((m, v) => m.min(v), pts[0].clone()).addScalar(-0.12 * s), hi = pts.reduce((m, v) => m.max(v), pts[0].clone()).addScalar(0.12 * s);
  const g = meshFromSDF(fn, [lo.x, lo.y, lo.z, hi.x, hi.y, hi.z], 0.017 * s);
  const out = { geo: g, sk };
  FIG_GEO.set(key, out);
  return out;
}
function figure(poseName = 'stand', { h = 0.26, cap: hasCap = false, prop = null } = {}) {
  const s = h;
  const P = { torso: 0, hipL: [0, 0.03], hipR: [0, -0.03], kneeL: 0, kneeR: 0, shL: [0.05, 0.12], shR: [0.05, -0.12], elL: -0.1, elR: -0.1, ...POSE[poseName] };
  const { geo, sk } = figureGeometry(P, s, poseName + ':' + s);
  const mesh = (g, mat = FIG) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; };
  const root = new THREE.Group();
  root.add(mesh(geo));
  if (hasCap) {                                                     // Peter's cap
    const c = new THREE.Group(); c.position.copy(sk.head); c.rotation.x = P.torso;
    const dome = mesh(new THREE.SphereGeometry(0.064 * s, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), FIG_CAP); dome.position.y = 0.012 * s; dome.scale.set(1, 0.9, 1.05);
    const brim = mesh(new THREE.CylinderGeometry(0.05 * s, 0.05 * s, 0.008 * s, 18, 1, false, -Math.PI / 2, Math.PI), FIG_CAP); brim.position.set(0, 0.014 * s, 0.05 * s);
    c.add(dome, brim); root.add(c);
  }
  const [hl, hr] = sk.hands, mid = hl.clone().add(hr).multiplyScalar(0.5);
  if (prop === 'board') {                                       // a long plank carried along the body
    const p = mesh(new THREE.BoxGeometry(0.05 * s, 0.025 * s, 1.5 * s), PROP_WOOD); p.position.copy(mid).add(new THREE.Vector3(0, 0.03 * s, 0.25 * s)); root.add(p);
  } else if (prop === 'stone') {
    const p = mesh(pebble(0.11 * s, 9, 2), PROP_STONE); p.scale.set(1.3, 0.8, 1); p.position.copy(mid).add(new THREE.Vector3(0, 0.02 * s, 0.04 * s)); root.add(p);
  } else if (prop === 'brush') {
    const p = mesh(new THREE.CylinderGeometry(0.008 * s, 0.008 * s, 0.16 * s, 6).rotateX(Math.PI / 2), PROP_WOOD); p.position.copy(hr).add(new THREE.Vector3(0, 0, 0.06 * s)); root.add(p);
  } else if (prop === 'plant') {
    const p = mesh(new THREE.SphereGeometry(0.06 * s, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4f7d34, roughness: 0.8 })); p.position.copy(mid).add(new THREE.Vector3(0, -0.02 * s, 0.03 * s)); root.add(p);
  }
  const wrap = new THREE.Group(); wrap.add(root);
  wrap.userData.fig = { pose: poseName, h: s, cap: hasCap };
  wrap.userData.keep = true;                                   // not merged: swapped for a Tripo figure on load
  if (P.lie) root.rotation.x = 1.45;
  if (!P.sit && !P.lie) { geo.computeBoundingBox(); root.position.y = -geo.boundingBox.min.y; }
  return wrap;
}
// a unit cube with chipped, uneven faces: split field stone
function roughBlock(seed) {
  const g = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = perlin(v.x * 2.3 + seed, v.y * 2.3, v.z * 2.3) * 0.12 + perlin(v.x * 6 + seed, v.y * 6, v.z * 6) * 0.04;
    const len = v.length(); v.lerp(v.clone().multiplyScalar(0.62 / len), 0.22);        // knock the corners off
    v.multiplyScalar(1 + n); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('normal'); const m = mergeVertices(g); m.computeVertexNormals();
  return m;
}
// merge every static mesh of a world that shares a material into one (people, rods, planks: hundreds of draw calls -> a few)
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), groups = new Map(), drop = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.transparent) return;
    for (let p = o; p && p !== root; p = p.parent) if (p.userData.keep) return;
    const key = o.material.uuid + (o.castShadow ? 's' : '') + (o.receiveShadow ? 'r' : '');
    if (!groups.has(key)) groups.set(key, { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    groups.get(key).geos.push(g); drop.push(o);
  });
  for (const o of drop) o.parent.remove(o);
  for (const { mat, cast, recv, geos } of groups.values()) {
    const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], mat);
    m.castShadow = cast; m.receiveShadow = recv; root.add(m);
  }
}
const place = (grp, f, x, y, z, ry = 0) => { f.position.set(x, y, z); f.rotation.y = ry; grp.add(f); return f; };
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
// a cylinder between two points
function rod(a, b, r0, r1, mat, seg = 10) {
  const d = b.clone().sub(a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, seg).translate(0, len / 2, 0), mat);
  m.position.copy(a); m.quaternion.setFromUnitVectors(v3(0, 1, 0), d.normalize()); m.castShadow = true;
  return m;
}
function ladder(grp, a, b, w, rungs, mat, axis = 'x') {   // two rails from a to b (bottom to top), w apart along axis
  const off = axis === 'x' ? v3(w / 2, 0, 0) : v3(0, 0, w / 2);
  grp.add(rod(a.clone().sub(off), b.clone().sub(off), 0.009, 0.009, mat), rod(a.clone().add(off), b.clone().add(off), 0.009, 0.009, mat));
  for (let i = 1; i <= rungs; i++) {
    const p = a.clone().lerp(b, i / (rungs + 1));
    grp.add(rod(p.clone().sub(off), p.clone().add(off), 0.006, 0.006, mat, 6));
  }
}

function muralPhoto() {
  const t = new THREE.TextureLoader().load(new URL('../../assets/models/mural.webp', import.meta.url).href);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* ---------------------------------------------------------------- the six worlds */
const DIORAMA = {
  // a natural swimming pond (badesø) in section: mossy bank sloping into clear water, weed swaying underwater,
  // lily pads, reeds and a small jetty
  badesoe(U, r) {
    const grp = new THREE.Group();
    const BED = BASE + 0.16, WATER = FLOOR - 0.045;
    grp.add(slab('gravel', 'gravel', { roughness: 0.9 }, BASE, BED));
    const prof = new THREE.Shape();
    prof.moveTo(HALF, BED);
    prof.lineTo(HALF, FLOOR);
    prof.lineTo(0.26, FLOOR);
    prof.bezierCurveTo(0.08, FLOOR - 0.02, 0.1, -0.4, -0.36, BED);
    prof.lineTo(HALF, BED);
    const bank = new THREE.Mesh(new THREE.ExtrudeGeometry(prof, { depth: HALF * 2, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -HALF), surface('moss', 'earth'));
    bank.receiveShadow = true;
    grp.add(bank);
    // a natural pond is built: on the dug soil a protective fleece, then the black pond liner across the bottom, up the
    // bank and over the edge (tucked under the rim stones), then gravel on the liner. All of it shows in the cut.
    const line = [[-HALF, BED], [-0.36, BED]];
    for (let i = 1; i <= 28; i++) {
      const t = i / 28, u = 1 - t;          // the bank curve, from the bottom up
      line.push([u * u * u * -0.36 + 3 * u * u * t * 0.1 + 3 * u * t * t * 0.08 + t * t * t * 0.26, u * u * u * BED + 3 * u * u * t * -0.4 + 3 * u * t * t * (FLOOR - 0.02) + t * t * t * FLOOR]);
    }
    line.push([0.31, FLOOR]);
    const ribbon = (pts, d0, d1, mat) => {
      const a = [], b = [];
      pts.forEach(([x, y], i) => {
        const [x0, y0] = pts[Math.max(0, i - 1)], [x1, y1] = pts[Math.min(pts.length - 1, i + 1)];
        const tl = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / tl, ny = (x1 - x0) / tl;
        a.push(new THREE.Vector2(x + nx * d0, y + ny * d0)); b.push(new THREE.Vector2(x + nx * d1, y + ny * d1));
      });
      const sh = new THREE.Shape([...a, ...b.reverse()]);
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: HALF * 2 - 0.004, bevelEnabled: false }).translate(0, 0, -HALF + 0.002), mat);
      m.receiveShadow = true;
      return m;
    };
    grp.add(ribbon(line, 0.001, 0.007, new THREE.MeshStandardMaterial({ color: 0xc9c4b8, roughness: 1 })));                 // fleece
    grp.add(ribbon(line, 0.007, 0.019, new THREE.MeshStandardMaterial({ color: 0x111312, roughness: 0.38, metalness: 0 }))); // liner
    grp.add(ribbon(line.filter(([, y]) => y < WATER - 0.08), 0.019, 0.05, surface('gravel', 'gravel', { roughness: 0.9 }))); // gravel
    grp.add(ribbon([...line.filter(([, y]) => y >= WATER - 0.09), [0.36, FLOOR]], 0.019, 0.031, surface('moss', 'earth')));   // turf over the liner above the water
    // the water body: see-through, deeper = darker, ripples and caustics on top
    const water = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 - 0.012, WATER - BED, HALF * 2 - 0.012).translate(0, (WATER + BED) / 2, 0),
      new THREE.MeshStandardMaterial({ color: 0x1f7a74, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 1.2 }));
    water.material.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vNo = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vW; varying vec3 vNo;\n${SNOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  float isTop = step(0.5, vNo.y);
  float depth = clamp((${WATER.toFixed(3)} - vW.y) / ${(WATER - BED).toFixed(3)}, 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.3, depth * (1.0 - isTop));
  diffuseColor.a = mix(0.22 + 0.4 * depth, 0.5, isTop);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (vNo.y > 0.5) { vec2 p = vW.xz * 16.0; float e = 0.04;
    float h0 = snoise(vec3(p, uTime * 0.6)), hx = snoise(vec3(p + vec2(e, 0.0), uTime * 0.6)), hz = snoise(vec3(p + vec2(0.0, e), uTime * 0.6));
    normal = normalize(normal + (viewMatrix * vec4(vec3(h0 - hx, 0.0, h0 - hz) * 1.4, 0.0)).xyz); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float caus = pow(abs(snoise(vec3(vW.xz * 9.0, uTime * 0.4))), 5.0);
  float rays = smoothstep(0.55, 1.0, snoise(vec3(vW.x * 6.0 + vW.z * 6.0, vW.y * 0.8 + uTime * 0.15, 0.0))) * (1.0 - isTop);
  totalEmissiveRadiance += vec3(0.08, 0.42, 0.4) * (caus * 0.5 * isTop + rays * 0.06);`);
    };
    water.material.customProgramCacheKey = () => 'psk-water';
    water.renderOrder = 2;
    grp.add(water);
    // underwater weed and stones on the bed
    const nw = 70, weed = new THREE.InstancedMesh(bladeGeometry(0.03, 6), swaying(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), U, 0.06, BED + 0.045), nw);
    for (let i = 0; i < nw; i++) {
      const x = -0.7 + r() * 0.75, z = (r() * 2 - 1) * 0.7;
      weed.setMatrixAt(i, M4.compose(P.set(x, BED + 0.045, z), Q.setFromEuler(E.set((r() - 0.5) * 0.3, r() * 6.3, (r() - 0.5) * 0.3)), S.set(1, 0.12 + r() * 0.3, 1)));
      weed.setColorAt(i, C.setHSL(0.27 + r() * 0.08, 0.5, 0.18 + r() * 0.12));
    }
    grp.add(weed);
    const bedStones = new THREE.InstancedMesh(pebble(0.05, 11), new THREE.MeshStandardMaterial({ roughness: 0.6 }), 26);
    for (let i = 0; i < 26; i++) {
      const x = -0.72 + r() * 0.8, z = (r() * 2 - 1) * 0.72;
      bedStones.setMatrixAt(i, M4.compose(P.set(x, BED + 0.055, z), Q.setFromEuler(E.set(r(), r() * 6.3, r())), S.set(0.6 + r() * 0.8, 0.4 + r() * 0.3, 0.6 + r() * 0.7)));
      bedStones.setColorAt(i, C.setHSL(0.08, 0.05, 0.22 + r() * 0.2));
    }
    grp.add(bedStones);
    // edge stones along the bank, reeds on it, pads on the water
    const edge = new THREE.InstancedMesh(pebble(0.055, 7), new THREE.MeshStandardMaterial({ roughness: 0.55 }), 16);
    for (let i = 0; i < 16; i++) {
      const ez = -0.7 + i * 0.093 + r() * 0.03, ex = 0.22 + r() * 0.08;
      if (ez < 0.56) { edge.setMatrixAt(i, M4.makeScale(0, 0, 0)); for (let k = 0; k < 7; k++) r(); continue; }   // the shelter, the sitter's rock and the jetty stand there
      edge.setMatrixAt(i, M4.compose(P.set(ex, FLOOR + 0.022, ez), Q.setFromEuler(E.set(r(), r() * 6.3, r())), S.set(0.55 + r() * 0.3, 0.35 + r() * 0.2, 0.55 + r() * 0.25)));
      edge.setColorAt(i, C.setHSL(0.08, 0.05, 0.2 + r() * 0.14));
    }
    edge.castShadow = true;
    grp.add(edge);
    const nr = 90, reed = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.004, 0.007, 1, 5).translate(0, 0.5, 0), swaying(new THREE.MeshStandardMaterial({ roughness: 0.7 }), U, 0.03), nr);
    for (let i = 0; i < nr; i++) {
      const x = 0.3 + r() * r() * 0.4, z = -0.72 + r() * 0.62;
      reed.setMatrixAt(i, M4.compose(P.set(x, FLOOR, z), Q.setFromEuler(E.set((r() - 0.5) * 0.2, 0, (r() - 0.5) * 0.2)), S.set(1, 0.12 + r() * 0.2, 1)));
      reed.setColorAt(i, C.setHSL(0.2 + r() * 0.1, 0.35, 0.16 + r() * 0.12));
    }
    reed.castShadow = true;
    reed.userData.part = 'hero';
    grp.add(reed);
    const pad = new THREE.InstancedMesh(new THREE.CircleGeometry(0.045, 18, 0.3, 5.9).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2f6b2a, roughness: 0.45 }), 12);
    for (let i = 0; i < 12; i++) {
      pad.setMatrixAt(i, M4.compose(P.set(-0.68 + r() * 0.8, WATER + 0.002, -0.66 + r() * 0.6), Q.setFromEuler(E.set(0, r() * 6.3, 0)), S.setScalar(0.6 + r() * 0.9)));
    }
    grp.add(pad);
    // a small jetty from the bank out over the water
    const wood = surface('plank', 'plank', { roughness: 0.6 });
    const board = new THREE.BoxGeometry(0.078, 0.018, 0.3);
    for (let i = 0; i < 10; i++) {
      const b = new THREE.Mesh(board, wood);
      b.position.set(0.5 - i * 0.082, FLOOR + 0.035, 0.38);
      b.rotation.y = (r() - 0.5) * 0.03;
      b.castShadow = true;
      grp.add(b);
    }
    for (const x of [-0.25, 0.08]) for (const z of [0.27, 0.49]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, FLOOR + 0.03 - BED, 10), wood);
      post.position.set(x, (FLOOR + 0.03 + BED) / 2, z);
      grp.add(post);
    }
    // a ladder off the end of the jetty, and the people enjoying the pond they helped build
    const steel = new THREE.MeshStandardMaterial({ color: 0xc0c5c8, metalness: 0.9, roughness: 0.3 });
    ladder(grp, v3(-0.3, BED + 0.08, 0.38), v3(-0.27, FLOOR + 0.09, 0.38), 0.09, 4, steel, 'z');
    place(grp, figure('sit', { h: 0.25 }), 0.05, FLOOR + 0.0487, 0.522, 0);   // just touching the boards (checked)
    const shore = new THREE.Group(); shore.userData.part = 'hero'; shore.userData.keep = true; grp.add(shore);
    place(shore, figure('kneel', { prop: 'plant' }), 0.4, FLOOR, -0.02, -1.7);
    place(shore, figure('talk', { cap: true }), 0.55, FLOOR, -0.32, -1.3);
    return grp;
  },


  // a sculpture of reclaimed wood: an orb of weathered boards and old painted planks, built together on site
  genbrugstrae(U, r) {
    const grp = new THREE.Group();
    grp.add(slab('moss', 'earth'));
    const n = 190, R0 = 0.3, cy = FLOOR + 0.31;
    const planks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.018, 0.045), surface('plank', 'plank', { roughness: 0.82 }), n);
    const paint = [[1.6, 1.55, 1.45], [1.6, 1.55, 1.45], [1.5, 1.35, 1.15], [1.3, 1.1, 0.85], [0.55, 1.25, 1.35], [1.5, 0.6, 0.45], [1.9, 1.55, 0.7], [2.0, 1.95, 1.8], [0.8, 1.15, 0.8]];
    const dir = v3(0, 0, 0), tan = v3(0, 0, 0), up = v3(0, 0, 0), mtx = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      do { dir.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (dir.lengthSq() > 1 || dir.lengthSq() < 0.05);
      dir.normalize();
      tan.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).cross(dir).normalize();
      up.crossVectors(tan, dir).normalize();
      Q.setFromRotationMatrix(mtx.makeBasis(tan, dir, up));
      P.copy(dir).multiplyScalar(R0 + (r() - 0.5) * 0.035); P.y += cy;
      planks.setMatrixAt(i, M4.compose(P, Q, S.set(0.6 + r() * 0.75, 1, 0.8 + r() * 0.5)));
      const c = paint[Math.floor(r() * paint.length)]; planks.setColorAt(i, C.setRGB(c[0], c[1], c[2]));
    }
    planks.castShadow = true;
    planks.userData.part = 'hero';
    grp.add(planks);
    // a stack of reclaimed boards and a sawhorse
    const wood = surface('plank', 'plank', { roughness: 0.75 });
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.05), wood);
      b.position.set(-0.45 + (r() - 0.5) * 0.02, FLOOR + 0.01 + (i >> 1) * 0.021, 0.3 + (i % 2) * 0.055); b.rotation.y = 0.5 + (r() - 0.5) * 0.06;
      b.castShadow = true; grp.add(b);
    }
    const horse = new THREE.Group();
    horse.add(rod(v3(-0.06, 0, -0.03), v3(-0.05, 0.1, 0), 0.006, 0.006, PROP_WOOD), rod(v3(-0.06, 0, 0.03), v3(-0.05, 0.1, 0), 0.006, 0.006, PROP_WOOD),
      rod(v3(0.06, 0, -0.03), v3(0.05, 0.1, 0), 0.006, 0.006, PROP_WOOD), rod(v3(0.06, 0, 0.03), v3(0.05, 0.1, 0), 0.006, 0.006, PROP_WOOD));
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.03), wood); top.position.y = 0.105; horse.add(top);
    const onIt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.32), wood); onIt.position.set(0.0, 0.122, 0); horse.add(onIt);
    horse.position.set(0.46, FLOOR, 0.36); horse.rotation.y = -0.3; grp.add(horse);
    // the people: a customer brings a board, another fits one into the orb, Peter shows how
    place(grp, figure('carry', { prop: 'board' }), -0.42, FLOOR, 0.48, 0.9);
    place(grp, figure('reach', { h: 0.25 }), 0.47, FLOOR, 0.22, -2.27);       // oiling the tip of the tail
    place(grp, figure('talk', { cap: true }), 0.6, FLOOR, 0.52, -0.9);
    return grp;
  },

  // a stone portal: dry-stone pillars and an arch of shaped stones over a path of stepping stones
  stenportal(U, r, rich) {
    const grp = new THREE.Group();
    grp.add(slab('meadow', 'earth'));
    const W = 0.3, colH = 0.34, top = FLOOR + colH;
    const parts = [];
    for (const sx of [-1, 1]) {
      let y = FLOOR;
      while (y < top - 0.025) {
        const hh = 0.04 + r() * 0.028, split = r() < 0.5;
        if (split) {
          parts.push([sx * W - 0.04, y + hh / 2, 0, (r() - 0.5) * 0.08, [0.085, hh, 0.16]]);
          parts.push([sx * W + 0.045, y + hh / 2, 0, (r() - 0.5) * 0.08, [0.075, hh, 0.16]]);
        } else parts.push([sx * W + (r() - 0.5) * 0.012, y + hh / 2, 0, (r() - 0.5) * 0.06, [0.165, hh, 0.16]]);
        y += hh + 0.003;
      }
    }
    const N = 11, ri = W - 0.083, ro = ri + 0.13, rc = (ri + ro) / 2;
    for (let i = 0; i < N; i++) {
      const a = Math.PI * (i + 0.5) / N, key = i === (N >> 1);
      parts.push([Math.cos(a) * rc, top + Math.sin(a) * rc, 0, a - Math.PI / 2, [Math.PI * rc / N * 0.9 * (key ? 1.15 : 1), (ro - ri) * (key ? 1.12 : 1), 0.17]]);
    }
    const stoneMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const portal = new THREE.InstancedMesh(roughBlock(4), stoneMat, parts.length);
    portal.userData.part = 'hero'; portal.castShadow = true;
    grp.add(portal);
    const stones = new THREE.InstancedMesh(roughBlock(4), stoneMat, 24);
    let k = 0;
    parts.forEach(([x, y, z, rz, d], j) => {
      portal.setMatrixAt(j, M4.compose(P.set(x, y, z), Q.setFromEuler(E.set((r() - 0.5) * 0.06, (r() - 0.5) * 0.1, rz)), S.set(d[0] * 1.08, d[1] * 1.15, d[2])));
      portal.setColorAt(j, C.setHSL(0.07 + r() * 0.05, 0.05 + r() * 0.08, 0.26 + r() * 0.16));
    });
    // stepping stones through the portal
    for (let i = 0; i < 24; i++) {
      const z = 0.68 - i * 0.06, x = Math.sin(i * 0.5) * 0.04 + (i % 2 ? 0.035 : -0.035);
      if (i % 2 && i > 18) continue;
      stones.setMatrixAt(k, M4.compose(P.set(x, FLOOR + 0.004, z), Q.setFromEuler(E.set(0, r() * 3, 0)), S.set(0.075 + r() * 0.02, 0.012, 0.06 + r() * 0.015)));
      stones.setColorAt(k++, C.setHSL(0.08, 0.04, 0.32 + r() * 0.1));
    }
    stones.count = k; stones.castShadow = true;
    grp.add(stones);
    const n = rich ? 1500 : 800, grass = new THREE.InstancedMesh(bladeGeometry(0.016), swaying(new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }), U), n);
    let gi = 0;
    for (let i = 0; i < n * 2 && gi < n; i++) {
      const x = (r() * 2 - 1) * (HALF - 0.03), z = (r() * 2 - 1) * (HALF - 0.03);
      if (Math.abs(x) < 0.12 || (Math.abs(Math.abs(x) - W) < 0.1 && Math.abs(z) < 0.1)) continue;
      if (Math.hypot(x + 0.4, z - 0.4) < 0.2) continue;                     // trodden work patch where the stone is set
      if (Math.abs(Math.abs(x) - 0.29) < 0.14 && z > -0.22 && z < 0.15) continue;   // the pillars' footings
      grass.setMatrixAt(gi, M4.compose(P.set(x, FLOOR, z), Q.setFromEuler(E.set((r() - 0.5) * 0.5, r() * 6.3, (r() - 0.5) * 0.5)), S.set(1, 0.035 + r() * r() * 0.07, 1)));
      grass.setColorAt(gi++, C.setHSL(0.2 + r() * 0.1, 0.4 + r() * 0.3, 0.16 + r() * 0.2));
    }
    grass.count = gi; grp.add(grass);
    // the people: two customers carry a stone between them, Peter points out where it goes
    place(grp, figure('kneel'), -0.46, FLOOR, 0.3, 1.2);                     // setting a stone at the foot of the arch
    const st = new THREE.Mesh(roughBlock(13), PROP_STONE); st.scale.set(0.1, 0.06, 0.09); st.position.set(-0.36, FLOOR + 0.03, 0.36); st.castShadow = true; grp.add(st);
    place(grp, figure('carry'), -0.25, FLOOR, 0.55, 2.2);
    place(grp, figure('point', { cap: true }), 0.45, FLOOR, 0.38, -2.3);
    return grp;
  },

  // a wild garden: tall grass and flowers, butterflies, bees and an insect hotel; roots in the soil below
  'vild-have'(U, r, rich) {
    const grp = new THREE.Group();
    grp.add(slab('meadow', 'earth'));
    const n = rich ? 2800 : 1400, grass = new THREE.InstancedMesh(bladeGeometry(0.016), swaying(new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }), U), n);
    // a mown corner at the front-left where people stand, and a clearing at the front-right for the deadwood
    const clear = (x, z) => (z > 0.16 && x < 0.12) || (x > 0.08 && z > -0.1);
    const PUDDLE = [0.53, 0.46];
    const crowd = [[-0.32, 0.36], [-0.05, 0.52], [-0.5, 0.1]];              // where the people stand: nothing grows through them
    const free = (x, z, d) => crowd.every(([a, c]) => Math.hypot(x - a, z - c) > d);
    const spot = () => { let x, z; do { x = (r() * 2 - 1) * (HALF - 0.03); z = (r() * 2 - 1) * (HALF - 0.03); } while (clear(x, z) && r() < 0.92); return P.set(x, FLOOR, z); };
    for (let i = 0; i < n; i++) {
      do spot(); while (!free(P.x, P.z, 0.06) || Math.hypot(P.x - PUDDLE[0], P.z - PUDDLE[1]) < 0.2);
      E.set((r() - 0.5) * 0.5, r() * 6.3, (r() - 0.5) * 0.5);
      grass.setMatrixAt(i, M4.compose(P, Q.setFromEuler(E), S.set(1, 0.05 + r() * r() * 0.13, 1)));
      grass.setColorAt(i, C.setHSL(0.2 + r() * 0.1, 0.4 + r() * 0.3, 0.16 + r() * 0.2));
    }
    grass.castShadow = true;
    grp.add(grass);
    // flower heads: a five-lobed disc with a darker/yellow centre; stems to match
    const head = new THREE.CircleGeometry(1, 20);
    const hp = head.attributes.position, hcol = new Float32Array(hp.count * 3);
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i), y = hp.getY(i), a = Math.atan2(y, x), rr = Math.hypot(x, y);
      const k = rr > 0.01 ? 0.55 + 0.45 * Math.abs(Math.cos(a * 2.5)) : 0;
      hp.setXY(i, x * k, y * k);
      const ctr = rr < 0.01;
      hcol.set(ctr ? [1, 0.78, 0.2] : [1, 1, 1], i * 3);
    }
    head.setAttribute('color', new THREE.BufferAttribute(hcol, 3));
    head.rotateX(-Math.PI / 2).scale(0.034, 1, 0.034);
    const nf = rich ? 220 : 120;
    const heads = new THREE.InstancedMesh(head, swaying(new THREE.MeshStandardMaterial({ roughness: 0.55, vertexColors: true, side: THREE.DoubleSide }), U), nf);
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0025, 0.0035, 1, 4).translate(0, 0.5, 0), swaying(new THREE.MeshStandardMaterial({ color: 0x3d5a22, roughness: 0.7 }), U), nf);
    const hues = [[0.13, 0.95, 0.55], [0.12, 0.05, 0.95], [0.12, 0.05, 0.95], [0.62, 0.7, 0.55], [0.99, 0.8, 0.5], [0.8, 0.45, 0.65]];
    for (let i = 0; i < nf; i++) {
      do spot(); while (!free(P.x, P.z, 0.14) || (P.x > 0.04 && P.z > -0.14));
      const hgt = 0.07 + r() * 0.13;
      stems.setMatrixAt(i, M4.compose(P, Q.identity(), S.set(1, hgt, 1)));
      P.y = FLOOR + hgt;
      heads.setMatrixAt(i, M4.compose(P, Q.setFromEuler(E.set((r() - 0.5) * 0.7, r() * 6.3, (r() - 0.5) * 0.7)), S.setScalar(0.7 + r() * 0.7)));
      const h = hues[Math.floor(r() * hues.length)];
      heads.setColorAt(i, C.setHSL(h[0], h[1], h[2]));
    }
    grp.add(stems, heads);
    // a puddle in the clearing, beside the fallen trunk and the boulder (Tripo models, see MODELS)
    const blob = (R, seed) => {
      const sh = new THREE.Shape(), N = 40;
      for (let i = 0; i <= N; i++) {
        const t = (i % N) / N * Math.PI * 2, rr = R * (1 + 0.32 * Math.sin(t * 2 + seed) * Math.cos(t * 3 - seed * 0.7) + 0.12 * Math.sin(t * 7 + seed * 2));
        const px = Math.cos(t) * rr * 1.35, py = Math.sin(t) * rr * 0.85;
        if (i) sh.lineTo(px, py); else sh.moveTo(px, py);
      }
      return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
    };
    const mud = new THREE.Mesh(blob(0.135, 1.7), new THREE.MeshStandardMaterial({ color: 0x2c2518, roughness: 0.95 }));
    mud.position.set(PUDDLE[0], FLOOR + 0.003, PUDDLE[1]); mud.receiveShadow = true;
    const pool = new THREE.Mesh(blob(0.11, 1.7), new THREE.MeshStandardMaterial({ color: 0x2f5a58, roughness: 0.08, metalness: 0.2, envMapIntensity: 3 }));
    pool.position.set(PUDDLE[0], FLOOR + 0.0055, PUDDLE[1]);
    grp.add(mud, pool);
    // butterflies and bees
    const wingGeo = new THREE.CircleGeometry(0.024, 12).scale(1, 0.75, 1).rotateX(-Math.PI / 2).translate(0.022, 0, 0);
    const bodyGeo = new THREE.CapsuleGeometry(0.0035, 0.022, 2, 6).rotateX(Math.PI / 2), bodyM = new THREE.MeshStandardMaterial({ color: 0x1a1a1a });
    const bfs = [];
    [0xf6c533, 0xf3efe6, 0xf0a35a, 0x6fb7e6, 0xf6c533, 0xf3efe6, 0xe9a6c4, 0xf0a35a].forEach((col, i) => {
      const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, side: THREE.DoubleSide });
      const b = new THREE.Group(), wl = new THREE.Group(), wr = new THREE.Group();
      wl.add(new THREE.Mesh(wingGeo, m)); wr.add(new THREE.Mesh(wingGeo, m)); wr.scale.x = -1;
      b.add(wl, wr, new THREE.Mesh(bodyGeo, bodyM)); b.userData.keep = true; grp.add(b);
      bfs.push({ b, wl, wr, ph: r() * 6.3, sp: 0.35 + r() * 0.35, cx: (r() - 0.5) * 0.8, cz: (r() - 0.5) * 0.8, y: FLOOR + 0.2 + r() * 0.16 });
    });
    const nb = 16, bees = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.006, 0.01, 2, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2b630, roughness: 0.5 }), nb);
    const beeC = Array.from({ length: nb }, () => [(r() - 0.5) * 1.2, FLOOR + 0.12 + r() * 0.1, (r() - 0.5) * 1.2, r() * 6.3, 2 + r() * 2]);
    grp.add(bees);
    // the people: a customer plants, a child points at a butterfly, Peter tells what grows here
    place(grp, figure('kneel', { prop: 'plant' }), crowd[0][0], FLOOR, crowd[0][1], 0.5);
    place(grp, figure('point', { h: 0.17 }), crowd[1][0], FLOOR, crowd[1][1], -0.5);
    place(grp, figure('talk', { cap: true }), crowd[2][0], FLOOR, crowd[2][1], 1.1);
    grp.userData.tick = (t) => {
      for (const f of bfs) {
        const a = t * f.sp + f.ph;
        f.b.position.set(f.cx + Math.sin(a * 0.9) * 0.24, f.y + Math.sin(a * 2.3) * 0.04, f.cz + Math.sin(a * 0.6 + 1.3) * 0.24);
        f.b.rotation.y = Math.atan2(Math.cos(a * 0.9) * 0.9, Math.cos(a * 0.6 + 1.3) * 0.6);
        const flap = 0.15 + 1.05 * Math.abs(Math.sin(t * 13 + f.ph * 3));
        f.wl.rotation.z = flap; f.wr.rotation.z = -flap;
      }
      beeC.forEach(([x, y, z, ph, sp], i) => {
        const a = t * sp + ph;
        bees.setMatrixAt(i, M4.compose(P.set(x + Math.cos(a) * 0.04, y + Math.sin(a * 1.7) * 0.015, z + Math.sin(a) * 0.04), Q.setFromEuler(E.set(0, -a, 0)), S.set(1, 1, 1)));
      });
      bees.instanceMatrix.needsUpdate = true;
    };
    return grp;
  },


  // wooden decks: a treetop deck around an old tree, stairs up, and a low terrace at its foot
  traeterrasse(U, r, rich) {
    const grp = new THREE.Group();
    grp.add(slab('meadow', 'earth'));
    // an old tree: trunk with a root flare and branches in one smooth surface, a full crown of clustered foliage
    // (kept well under the glass lid), and a fringe of single leaves so its outline is soft
    const TX = 0.24, TZ = -0.27, top = FLOOR + 0.36;
    const br = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.4 + r() * 0.4, y0 = FLOOR + 0.24 + r() * 0.1;
      br.push([v3(TX, y0, TZ), v3(TX + Math.cos(a) * (0.13 + r() * 0.06), y0 + 0.12 + r() * 0.06, TZ + Math.sin(a) * (0.11 + r() * 0.05))]);
    }
    const treeWood = meshFromSDF((x, y, z) => {
      let d = cap(x, y, z, TX, FLOOR - 0.03, TZ, TX - 0.01, top, TZ - 0.01, 0.05, 0.026);
      d = smin(d, ell(x - TX, y - FLOOR, z - TZ, 0.09, 0.05, 0.08), 0.05);                                    // root flare
      for (const [a, b] of br) d = smin(d, cap(x, y, z, a.x, a.y, a.z, b.x, b.y, b.z, 0.02, 0.009), 0.03);
      return d + 0.003 * perlin(x * 60, y * 12, z * 60);
    }, [TX - 0.26, FLOOR - 0.05, TZ - 0.24, TX + 0.26, FLOOR + 0.56, TZ + 0.24], 0.008);
    const trunk = new THREE.Mesh(treeWood, surface('bark', 'bark', { roughness: 0.95 }));
    trunk.userData.part = 'tree'; trunk.userData.keep = true;
    trunk.castShadow = trunk.receiveShadow = true;
    grp.add(trunk);
    const blobs = br.map(([, b]) => [b.x, b.y + 0.03, b.z, 0.1 + r() * 0.03]).concat([[TX, top + 0.1, TZ, 0.14], [TX + 0.02, top + 0.02, TZ + 0.08, 0.11]]);
    const crownGeo = meshFromSDF((x, y, z) => {
      let d = 1e9;
      for (const [cx, cy, cz, rr] of blobs) d = smin(d, sph(x - cx, (y - cy) * 1.25, z - cz, rr), 0.08);
      return d + 0.022 * perlin(x * 15, y * 15, z * 15) + 0.01 * perlin(x * 34 + 3, y * 34, z * 34);
    }, [TX - 0.4, FLOOR + 0.22, TZ - 0.36, TX + 0.4, FLOOR + 0.72, TZ + 0.36], 0.01);
    const crown = new THREE.Mesh(crownGeo, swaying(surface('leafTop', 'leafSide', { roughness: 0.85 }), U, 0.004));
    crown.castShadow = true; crown.receiveShadow = true;
    crown.userData.keep = true; crown.userData.part = 'tree';
    grp.add(crown);
    const cp = crownGeo.attributes.position, cn = crownGeo.attributes.normal;
    const nl = rich ? 1400 : 700, leaves = new THREE.InstancedMesh(new THREE.CircleGeometry(0.016, 6).scale(1, 0.6, 1),
      swaying(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), U, 0.004), nl);
    const nrm = v3(0, 0, 0);
    for (let i = 0; i < nl; i++) {
      const j = Math.floor(r() * cp.count);
      nrm.fromBufferAttribute(cn, j);
      P.fromBufferAttribute(cp, j).addScaledVector(nrm, 0.006 + r() * 0.012);
      leaves.setMatrixAt(i, M4.compose(P, Q.setFromEuler(E.set(r() * 6.3, r() * 6.3, r() * 6.3)), S.setScalar(0.7 + r() * 0.7)));
      leaves.setColorAt(i, C.setHSL(0.24 + r() * 0.06, 0.45 + r() * 0.15, 0.2 + r() * 0.2 + 0.12 * Math.max(nrm.y, 0)));
    }
    leaves.castShadow = true; leaves.userData.part = 'tree'; grp.add(leaves);
    // the treehouse deck, its stairs, the low terrace and the people on them (replaced by Peter's terrace model)
    const hg = new THREE.Group(); hg.userData.part = 'hero'; hg.userData.keep = true; grp.add(hg);
    // the treetop deck
    const deckY = FLOOR + 0.3, cx = 0.08, cz = -0.1, dw = 0.62, dd = 0.5;
    const boards = surface('boards', 'plank', { roughness: 0.6 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.025, dd), boards); deck.position.set(cx, deckY, cz); deck.castShadow = deck.receiveShadow = true; hg.add(deck);
    const wood = surface('plank', 'plank', { roughness: 0.6 });
    for (const [px, pz] of [[cx - dw / 2 + 0.03, cz - dd / 2 + 0.03], [cx - dw / 2 + 0.03, cz + dd / 2 - 0.03], [cx + dw / 2 - 0.03, cz + dd / 2 - 0.03]])
      hg.add(rod(v3(px, FLOOR, pz), v3(px, deckY, pz), 0.018, 0.018, wood, 8));
    // railing on three sides, open at the stairs (front-left)
    const railH = 0.1, edges = [[[cx - dw / 2, cz - dd / 2], [cx + dw / 2, cz - dd / 2]], [[cx + dw / 2, cz - dd / 2], [cx + dw / 2, cz + dd / 2]], [[cx - dw / 2, cz - dd / 2], [cx - dw / 2, cz + dd / 2]], [[cx - 0.02, cz + dd / 2], [cx + dw / 2, cz + dd / 2]]];
    for (const [[x0, z0], [x1, z1]] of edges) {
      const L = Math.hypot(x1 - x0, z1 - z0), np = Math.max(2, Math.round(L / 0.1));
      for (let i = 0; i <= np; i++) { const t = i / np; hg.add(rod(v3(x0 + (x1 - x0) * t, deckY, z0 + (z1 - z0) * t), v3(x0 + (x1 - x0) * t, deckY + railH, z0 + (z1 - z0) * t), 0.006, 0.006, wood, 6)); }
      hg.add(rod(v3(x0, deckY + railH, z0), v3(x1, deckY + railH, z1), 0.008, 0.008, wood, 6));
    }
    // stairs down to the front-left
    const sx = cx - dw / 2 + 0.12, nS = 7;
    for (let i = 0; i < nS; i++) {
      const t = (i + 1) / (nS + 1), st = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.014, 0.05), boards);
      st.position.set(sx, deckY - t * (deckY - FLOOR), cz + dd / 2 + t * 0.32); st.castShadow = true; hg.add(st);
    }
    for (const ox of [-0.09, 0.09]) hg.add(rod(v3(sx + ox, FLOOR, cz + dd / 2 + 0.34), v3(sx + ox, deckY, cz + dd / 2), 0.008, 0.008, wood, 6));
    // a low terrace at the tree's foot
    const low = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.26), boards); low.position.set(0.4, FLOOR + 0.015, 0.42); low.receiveShadow = true; hg.add(low);
    // the people: one sits on the deck edge, one looks out over the rail, Peter carries a board up, a customer on the terrace
    place(hg, figure('sit', { h: 0.25 }), cx + 0.18, deckY + 0.024, cz + dd / 2 - 0.02, 0);
    place(hg, figure('talk', { h: 0.25 }), cx + 0.02, deckY + 0.012, cz - 0.08, 0.6);
    place(hg, figure('carry', { cap: true, prop: 'board' }), sx, FLOOR + 0.13, cz + dd / 2 + 0.17, Math.PI);
    place(hg, figure('point'), 0.42, FLOOR + 0.03, 0.44, -2.6);
    return grp;
  },

  // murals: a wall being painted together - the left part done, the right still sketched on primer
  vaegmalerier(U, r) {
    const grp = new THREE.Group();
    grp.add(slab('gravel', 'earth', { roughness: 0.9 }));
    const wallW = 1.0, wallH = 0.6, wz = -0.42;          // Peter's own deer mural (assets/models/mural.webp) on the wall
    const plaster = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.9 });
    const mural = new THREE.MeshStandardMaterial({ map: muralPhoto(), roughness: 0.85 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(wallW, wallH, 0.08), [plaster, plaster, plaster, plaster, mural, plaster]);
    wall.position.set(0, FLOOR + wallH / 2, wz); wall.castShadow = wall.receiveShadow = true; grp.add(wall);
    const capStone = new THREE.Mesh(new THREE.BoxGeometry(wallW + 0.04, 0.025, 0.11), new THREE.MeshStandardMaterial({ color: 0x8a857c, roughness: 0.8 }));
    capStone.position.set(0, FLOOR + wallH + 0.012, wz); grp.add(capStone);
    // drop cloth, a painter's trestle platform, paint pots
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.3, 24, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xece6da, roughness: 0.95 }));
    const cp = cloth.geometry.attributes.position; for (let i = 0; i < cp.count; i++) cp.setY(i, 0.006 * Math.sin(cp.getX(i) * 40) * Math.cos(cp.getZ(i) * 30) + 0.006);
    cloth.geometry.computeVertexNormals(); cloth.position.set(0.12, FLOOR, wz + 0.22); cloth.receiveShadow = true; grp.add(cloth);
    const alu = new THREE.MeshStandardMaterial({ color: 0xb8bcbf, metalness: 0.8, roughness: 0.35 });
    const deckY = FLOOR + 0.2, deckZ = wz + 0.135;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.012, 0.09), surface('plank', 'plank', { roughness: 0.75 }));
    deck.position.set(0.36, deckY - 0.006, deckZ); deck.castShadow = deck.receiveShadow = true; grp.add(deck);
    for (const tx of [0.23, 0.49]) for (const s of [-1, 1]) {
      grp.add(rod(v3(tx - 0.012, FLOOR, deckZ + s * 0.055), v3(tx - 0.012, deckY - 0.012, deckZ + s * 0.012), 0.005, 0.005, alu));
      grp.add(rod(v3(tx + 0.012, FLOOR, deckZ + s * 0.055), v3(tx + 0.012, deckY - 0.012, deckZ + s * 0.012), 0.005, 0.005, alu));
    }
    for (const tx of [0.23, 0.49]) grp.add(rod(v3(tx - 0.02, deckY - 0.014, deckZ), v3(tx + 0.02, deckY - 0.014, deckZ), 0.006, 0.006, alu, 6));
    const pots = [['#f6c533'], ['#2bbfc2'], ['#2f7d4f'], ['#8fe6c4']];
    pots.forEach(([c], i) => {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.026, 0.05, 16), alu); pot.position.set(-0.3 + i * 0.07 + (r() - 0.5) * 0.02, FLOOR + 0.025, wz + 0.2 + (i % 2) * 0.05); grp.add(pot);
      const paintTop = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 })); paintTop.position.set(pot.position.x, FLOOR + 0.051, pot.position.z); grp.add(paintTop);
    });
    // the people: one paints high from the ladder, a child paints low, Peter and a customer step back to look
    place(grp, figure('reach', { h: 0.25, prop: 'brush' }), 0.36, deckY, deckZ, Math.PI);   // up on the platform
    place(grp, figure('kneel', { h: 0.18, prop: 'brush' }), -0.05, FLOOR + 0.012, wz + 0.17, Math.PI);
    place(grp, figure('point', { cap: true }), -0.3, FLOOR, 0.45, 2.75);
    place(grp, figure('stand'), -0.45, FLOOR, 0.42, 2.9);
    return grp;
  },
};

/* ---------------------------------------------------------------- the blocks */
// Models made with Tripo from Peter's photos of his own work (assets/models/<slug>.glb). They replace the
// procedural centrepiece tagged userData.part = 'hero'; size = target height (block-local), at = where the base
// sits, rotY = turn towards the camera. Worlds without an entry stay procedural.
const MODELS = {
  // Peter's shelter with the curved bench and fire pit, on the bank of the pond
  badesoe: { width: 0.95, at: [0.34, FLOOR, -0.3], rotY: -0.55, after(grp) {
    const sp = pebble(0.05, 21, 4); sp.deleteAttribute('normal'); sp.deleteAttribute('uv'); const sg = mergeVertices(sp); sg.computeVertexNormals();   // smooth
    const seat = new THREE.Mesh(sg, PROP_STONE); seat.scale.set(1.15, 0.95, 1.05); seat.position.set(0.35, FLOOR + 0.045, 0.118); seat.castShadow = seat.receiveShadow = true; grp.add(seat);
    place(grp, figure('sit', { h: 0.24 }), 0.31, FLOOR + 0.0955, 0.15, -0.9);   // on a rock at the water's edge
    place(grp, figure('talk', { cap: true }), 0.58, FLOOR, 0.38, -2.2);
  } },
  genbrugstrae: { height: 0.5, at: [0.02, FLOOR, -0.06], rotY: -0.5 },
  // deadwood instead of an insect hotel (Peter's wish): a fallen trunk with branches, a boulder, and a puddle in the world itself
  'vild-have': [{ file: 'deadwood', replace: 'none', width: 0.6, at: [0.43, FLOOR, 0.13], rotY: 1.25 },
    { file: 'boulder', replace: 'none', height: 0.15, at: [0.2, FLOOR, 0.47], rotY: 0.6 }],
  stenportal: { height: 0.62, at: [0, FLOOR, -0.02], rotY: 0 },
  traeterrasse: [{ width: 1.0, at: [-0.08, FLOOR, 0.14], rotY: 0.35, after(grp) {
    place(grp, figure('carry', { prop: 'board' }), 0.64, FLOOR, 0.3, -2.4);
    place(grp, figure('point', { cap: true }), -0.55, FLOOR, 0.58, 2.6);
    place(grp, figure('talk'), 0.42, FLOOR, -0.05, -1.2);
  } }, { file: 'tree', replace: 'tree', height: 0.66, at: [0.3, FLOOR, -0.32], rotY: 0.4, sway: 0.012 }],
};
// The cast: realistic figures made with Tripo (assets/models/people/<name>.glb), standing in for the maquette poses.
// hf = the model's height as a share of a standing person's (sitting/kneeling/reaching models differ); seat = for
// sitters, where the seat is as a share of the model's height (the figure's origin is its hips).
const CAST = {
  peter: { hf: 1.0 }, woman: { hf: 1.0 }, carrier: { hf: 1.04 }, kneeler: { hf: 0.66 },
  sitter: { hf: 0.74, seat: 0.36 }, painter: { hf: 1.22 },
};
const POSE_CAST = { point: 'woman', talk: 'woman', stand: 'woman', carry: 'carrier', lift: 'carrier', kneel: 'kneeler', sit: 'sitter', reach: 'painter', paint: 'painter' };

// a model's crown moving in the wind: the top of the mesh drifts, the base stays put (mesh space, so it works on
// quantized meshopt positions too)
function swayModel(m, amp, U) {
  m.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    const { min, max } = o.geometry.boundingBox, h = max.y - min.y, key = `psk-msway-${amp}-${min.y.toFixed(4)}-${h.toFixed(4)}`;
    o.material.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  float hh = clamp((transformed.y - ${min.y.toFixed(4)}) / ${h.toFixed(4)} - 0.3, 0.0, 1.0);
  float sw = hh * hh * ${(amp * h).toFixed(5)};
  transformed.x += sin(uTime * 1.3 + (transformed.x * 6.0 + transformed.z * 4.0) / ${h.toFixed(4)}) * sw;
  transformed.z += cos(uTime * 1.0 + transformed.z * 5.0 / ${h.toFixed(4)}) * sw * 0.6;`);
    };
    o.material.customProgramCacheKey = () => key;
  });
}

// Peter's præstekrave (plover) sculpture lost its beak in the 3D scan: find the head from the model's own shape (the
// top of the body, on the side it leans towards) and give it the real bird's beak, orange with a black tip.
function addBeak(piv) {
  piv.updateMatrixWorld(true);
  const pts = [], v = new THREE.Vector3();
  piv.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += step) pts.push(piv.worldToLocal(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)).clone());
  });
  if (pts.length < 50) return;
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const H = maxY - minY, body = new THREE.Vector3(), head = new THREE.Vector3();
  const top = pts.filter((p) => p.y > maxY - 0.24 * H);
  pts.forEach((p) => body.add(p)); body.divideScalar(pts.length);
  top.forEach((p) => head.add(p)); head.divideScalar(top.length);
  const dir = new THREE.Vector3(head.x - body.x, 0, head.z - body.z);
  if (dir.lengthSq() < 1e-8) return;
  dir.normalize();
  // the front of the head at eye/beak height, and how wide the head is
  const face = pts.filter((p) => p.y > maxY - 0.27 * H && p.y < maxY - 0.15 * H);
  let front = -Infinity, frontP = null;
  for (const p of face) { const d = p.dot(dir); if (d > front) { front = d; frontP = p; } }
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  let wMin = Infinity, wMax = -Infinity;
  for (const p of top) { const d = p.dot(side); wMin = Math.min(wMin, d); wMax = Math.max(wMax, d); }
  const L = (wMax - wMin) * 0.66, R = L * 0.3;   // big enough to read from the normal viewing distance, not only up close
  const beak = new THREE.Group();
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, envMapIntensity: ENV });
  const base = new THREE.Mesh(new THREE.ConeGeometry(R, L * 0.62, 18, 1, true).translate(0, L * 0.31, 0), mat(0xe58a2e));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(R * 0.4, L * 0.4, 18).translate(0, L * 0.62 + L * 0.2 - 0.002, 0), mat(0x17120e));
  base.castShadow = tip.castShadow = true;
  beak.add(base, tip);
  beak.position.set(frontP.x, frontP.y, frontP.z).addScaledVector(dir, -L * 0.22);   // rooted a little inside the head
  beak.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().add(new THREE.Vector3(0, -0.18, 0)).normalize());
  piv.add(beak);
}

async function loadModels(blocks, U, lite = false) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')]);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const cache = new Map();
  const load = (file) => {
    // weak machines and phones get the simplified copies (~1/3 of the triangles, 1K textures: assets/models/lite)
    if (!cache.has(file)) cache.set(file, loader.loadAsync(new URL(`../../assets/models/${lite ? 'lite/' : ''}${file}.glb`, import.meta.url).href).then((g) => {
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.envMapIntensity = ENV; } });
      return g.scene;
    }, () => null));
    return cache.get(file);
  };
  const fit = (m, cfg) => {
    const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const k = cfg.width ? cfg.width / Math.max(size.x, size.z) : cfg.height / size.y;
    const pivot = new THREE.Group();
    m.position.set(-c.x, -box.min.y, -c.z);
    pivot.add(m);
    pivot.scale.setScalar(k);
    pivot.position.set(...cfg.at);
    pivot.rotation.y = cfg.rotY || 0;
    return pivot;
  };
  // 1) the works: replace the procedural piece(s) tagged with the entry's `replace` (default 'hero')
  await Promise.all(blocks.map(async (b) => {
    for (const cfg of [].concat(MODELS[b.idea.slug] || [])) {
      const src = await load(cfg.file || b.idea.slug);
      if (!src) { console.warn('[PSK] model unavailable, keeping the procedural one:', cfg.file || b.idea.slug); continue; }
      const old = [];
      b.scene.traverse((o) => { if (o.userData.part === (cfg.replace || 'hero')) old.push(o); });
      for (const o of old) o.parent.remove(o);
      const m = src.clone();
      if (cfg.sway) swayModel(m, cfg.sway, U);
      const piv = fit(m, cfg); piv.userData.model = cfg.file || b.idea.slug;
      b.scene.add(piv);
      if (b.idea.slug === 'genbrugstrae') addBeak(piv);
      cfg.after?.(b.scene);
    }
  }));
  // 2) the people
  const figs = [];
  for (const b of blocks) b.scene.traverse((o) => { if (o.userData.fig) figs.push(o); });
  await Promise.all(figs.map(async (f) => {
    const { pose, h, cap: isPeter } = f.userData.fig;
    const name = isPeter ? 'peter' : POSE_CAST[pose];
    const src = name && await load(`people/${name}`);
    if (!src) return;                                          // keep the maquette figure
    const cfg = CAST[name], m = src.clone();
    const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const k = (h * cfg.hf) / size.y;
    const pivot = new THREE.Group();
    m.position.set(-c.x, -box.min.y - (cfg.seat ? cfg.seat * size.y : 0), -c.z);
    pivot.add(m); pivot.scale.setScalar(k);
    f.clear(); f.add(pivot); f.userData.fig.model = name;
  }));
}

const texLoader = new THREE.TextureLoader();
function emblemTex(slug) {
  const t = texLoader.load(new URL(`../../assets/emblems/${slug}.svg`, import.meta.url).href);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createBlocks({ ideas, rich, U }) {
  const group = new THREE.Group();
  const glassGeo = new RoundedBoxGeometry(BLOCK.size, BLOCK.size, BLOCK.size, 6, 0.1);
  const blocks = ideas.map((idea, i) => {
    const a = BLOCK.angles[i] * DEG;
    const pos = new THREE.Vector3(Math.sin(a) * BLOCK.ringR, BLOCK.heights[i], Math.cos(a) * BLOCK.ringR);
    const tint = TINT[idea.slug] || '#ffffff';
    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = Math.atan2(-pos.x, -pos.z) + (i % 2 ? 0.3 : -0.3);   // face the centre, slightly turned
    const act = { value: 0 };
    const glass = new THREE.Mesh(glassGeo, glassMaterial(tint, rich, U, act));
    glass.renderOrder = 1;
    const make = DIORAMA[idea.slug] || DIORAMA.badesoe;
    const scene = make(U, rng(1000 + i * 77), rich);
    mergeStatic(scene);
    const seen = new Set();
    scene.traverse((o) => { const m = o.material; if (m && !seen.has(m)) { seen.add(m); m.envMapIntensity = (m.envMapIntensity ?? 1) * ENV; } });
    // a vitrine light from above and in front, warm with a touch of the block's colour
    const light = new THREE.SpotLight(new THREE.Color(tint).lerp(new THREE.Color(0xfff1df), 0.75), 0, 4.5, 0.62, 0.85, 2);
    light.position.set(0.5, 1.75, 1.3);
    light.target.position.set(0, FLOOR + 0.15, 0);
    // the light lives on a rig that is never hidden: a hidden light changes the light count, and that
    // recompiles every shader on the page (seconds of freeze on Windows/D3D)
    const rig = new THREE.Group();
    rig.position.copy(pos);
    rig.rotation.copy(g.rotation);
    rig.add(light, light.target);
    // the category's emblem etched into the front of the glass, over the soil section; it lights up with the block
    const etch = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({
      map: emblemTex(idea.slug), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    etch.position.set(0, (BASE + FLOOR) / 2 - 0.02, BLOCK.size / 2 + 0.004);
    etch.renderOrder = 3;
    g.add(scene, glass, etch);
    group.add(g, rig);
    return { idea, i, group: g, rig, etch, pos, tint: new THREE.Color(tint), act, light, scene, hover: 0, glow: 0 };
  });
  function update(time, focusOf, activeOf, dt, appearOf) {
    for (const b of blocks) {
      const focus = focusOf(b.i);
      const ap = appearOf(b.i);
      b.group.visible = ap > 0.001;
      b.group.scale.setScalar(Math.max(0.001, ap < 1 ? 1 + 1.9 * Math.pow(ap - 1, 3) + 0.9 * Math.pow(ap - 1, 2) : 1));  // ease-out with a slight settle
      b.glow += (activeOf(b.i) * (0.6 + 0.4 * focus) + b.hover * 0.3 - b.glow) * Math.min(1, dt * 4);
      b.act.value = b.glow;
      b.etch.material.opacity = 0.28 + 0.5 * b.glow;
      b.light.intensity = b.group.visible ? (0.15 + b.glow) * 3.2 * Math.min(1, ap * 1.5) : 0;
      b.scene.userData.tick?.(time);
      b.group.position.y = b.rig.position.y = b.pos.y + Math.sin(time * 0.6 + b.i * 1.3) * 0.05;  // breathing
    }
  }
  return { group, blocks, update, modelsReady: loadModels(blocks, U, !rich) };
}
