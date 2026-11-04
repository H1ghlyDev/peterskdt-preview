// Peter's bust (assets/peter.glb, from tools/build-bust.py) with a dissolve into ideas and back.
// Each surface point leaves when its particle does (RELEASE in glsl.js) and returns when it lands again,
// with a thin glowing edge on the moving front.
import * as THREE from 'three';
import { SNOISE, RELEASE } from './glsl.js';

export async function loadBust(url) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  let src = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
  // float positions/normals in the head frame (undo the glTF quantisation transform)
  const g = src.geometry, pos = g.attributes.position, nrm = g.attributes.normal;
  const P = new Float32Array(pos.count * 3), N = new Float32Array(pos.count * 3);
  const nm = new THREE.Matrix3().getNormalMatrix(src.matrixWorld), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(src.matrixWorld).toArray(P, i * 3);
    v.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize().toArray(N, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.computeBoundingSphere();
  return { geometry: g, material: src.material };
}

// the dissolve, shared by the bust and its fur
const DISSOLVE_PARS = /* glsl */ `
uniform float uFlight; uniform float uReform; varying vec3 vObj; float gEdge, gCore, gSkin, gFur, gBase;
${SNOISE}${RELEASE}`;
const DISSOLVE_MAIN = /* glsl */ `
  float rel = releaseAt(vObj);
  float d1 = rel - uFlight / 0.6;                    // > 0: still solid
  float d2 = (uReform - 0.4) / 0.6 - (1.0 - rel);    // > 0: already back
  if (d1 < 0.0 && d2 < 0.0) discard;
  float dd = d1 >= 0.0 ? d1 * step(0.0005, uFlight) + (1.0 - step(0.0005, uFlight)) : (d2 >= 0.0 && uReform > 0.0005 ? d2 * 0.7 + smoothstep(0.92, 1.0, uReform) : 1.0);
  gEdge = 1.0 - smoothstep(0.0, 0.04, dd);           // ember glow
  gCore = 1.0 - smoothstep(0.0, 0.008, dd);          // thin white-hot line
  gSkin = 0.0; gFur = 0.0;
  // no pedestal: the base of the bust breaks up into the dark, like the ideas leaving it
  gBase = smoothstep(-1.9, -1.05, vObj.y + 0.05 * snoise(vObj * 3.0));
  if (gBase < 0.04) discard;`;
const EMBER = /* glsl */ `#include <emissivemap_fragment>
  totalEmissiveRadiance += vec3(1.5, 0.7, 0.22) * gEdge * gEdge * 1.4 + vec3(2.4, 2.0, 1.4) * gCore * 1.8;`;

// Skin: light wraps further round the form in red than in blue (cheap subsurface scattering), only where the
// mask says skin. The photo texture's B channel is the beard/hair mask, R the skin mask; metalness is always 0.
const SKIN_DIFFUSE = /* glsl */ `
	float ndlRaw = dot( geometryNormal, directLight.direction );
	vec3 wrapd = clamp( ( vec3( ndlRaw ) + vec3( 0.28, 0.12, 0.08 ) ) / vec3( 1.28, 1.12, 1.08 ), 0.0, 1.0 );
	reflectedLight.directDiffuse += mix( irradiance, wrapd * wrapd * directLight.color, gSkin ) * BRDF_Lambert( material.diffuseColor );`;

function patchSkin(sh) {
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment
      .replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', SKIN_DIFFUSE))
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  #ifdef USE_METALNESSMAP
  gSkin = texelMetalness.r; gFur = texelMetalness.b;
  #endif
  metalnessFactor = 0.0;`);
}

// Eyes: inside the eye openings (G channel of the occlusion texture) the surface takes the normal of a virtual
// cornea sphere and turns glossy and wet, so the scene's lights put real catchlights in his eyes.
// Sphere centres measured by tools/facefit/masks.py (bake/eyes.json), head frame.
const EYES = [[-0.3083, -0.2193, 0.9086], [0.3492, -0.1941, 0.9111]];

export function bustMaterial(src, U) {
  const m = src.clone();
  m.envMapIntensity = 0.5;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlight = U.uFlight;
    sh.uniforms.uReform = U.uReform;
    sh.uniforms.uEye0 = { value: new THREE.Vector3(...EYES[0]) };
    sh.uniforms.uEye1 = { value: new THREE.Vector3(...EYES[1]) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vCorneaN; uniform vec3 uEye0, uEye1;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vObj = position;
  vec3 eyeC = distance(position, uEye0) < distance(position, uEye1) ? uEye0 : uEye1;
  vCorneaN = normalMatrix * normalize(position - eyeC);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${DISSOLVE_PARS}\nvarying vec3 vCorneaN; float gEye = 0.0;`)
      .replace('void main() {', `void main() {${DISSOLVE_MAIN}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  #ifdef USE_AOMAP
  gEye = smoothstep(0.15, 0.85, texture2D(aoMap, vAoMapUv).g);
  #endif
  normal = normalize(mix(normal, normalize(vCorneaN), gEye));          // wet, curved cornea
  roughnessFactor = mix(roughnessFactor, 0.06, gEye);`)
      .replace('#include <emissivemap_fragment>', EMBER)
      .replace('#include <opaque_fragment>', `outgoingLight *= gBase * gBase;   // all light fades out towards the base
  #include <opaque_fragment>`)
      // catchlight: a soft daylight window in front of him, low enough to reach under the brim, mirrored in the
      // wet cornea (world-fixed, so it stays put while the camera moves). Bright enough to catch a little bloom.
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  if (gEye > 0.0) {
    vec3 rv = reflect(-normalize(vViewPosition), normal);                 // view space, away from the eye
    vec3 win = normalize((viewMatrix * vec4(normalize(vec3(0.3, 0.13, 1.0)), 0.0)).xyz);
    float c = dot(rv, win);
    float spot = smoothstep(0.994, 0.9978, c);                             // the window
    float halo = smoothstep(0.965, 0.995, c) * 0.14;                       // its soft spill
    totalEmissiveRadiance += vec3(1.0, 0.98, 0.95) * (spot * 3.2 + halo) * gEye;
  }`)
      // hair and beard are matte and barely reflect the studio; skin keeps a soft sheen
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  #ifdef USE_METALNESSMAP
  radiance *= (1.0 - 0.9 * gFur) * (1.0 + 1.5 * gEye);               // the room reflects in the eyes
  #endif`);
    patchSkin(sh);
  };
  m.customProgramCacheKey = () => 'psk-bust-skin';
  return m;
}

// Beard, moustache and the hair under the cap get a soft fringe: shells of the surface pushed out along the normal
// (and a little down, hair hangs), each drawing a clumpy, thinning layer of strands. Opacity is strongest at grazing
// angles, so the front keeps the photographed beard and the silhouette turns from a cut-out edge into fuzz.
// Written with alpha-to-coverage, so the MSAA buffer resolves it smoothly.
export function furShells(geometry, src, U, layers = 6, length = 0.035) {
  const map = src.metalnessMap;
  if (!map || !map.image || layers < 1) return null;
  const cw = 512, ch = 512;
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(map.image, 0, 0, cw, ch);
  const px = cx.getImageData(0, 0, cw, ch).data;
  const uv = geometry.attributes.uv, idx = geometry.index.array, keep = [];
  // glTF textures are not flipped: uv (0,0) is the top-left pixel
  const fur = (u, v) => px[(Math.min(ch - 1, Math.max(0, Math.floor(v * ch))) * cw + Math.min(cw - 1, Math.max(0, Math.floor(u * cw)))) * 4 + 2] / 255;
  for (let t = 0; t < idx.length; t += 3) {
    let f = 0, su = 0, sv = 0;
    for (let k = 0; k < 3; k++) { const u = uv.getX(idx[t + k]), v = uv.getY(idx[t + k]); f = Math.max(f, fur(u, v)); su += u; sv += v; }
    f = Math.max(f, fur(su / 3, sv / 3));
    if (f > 0.35) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, geometry.attributes[k]);
  g.setIndex(keep);
  g.boundingSphere = geometry.boundingSphere;
  const m = src.clone();
  m.envMapIntensity = 0.25;
  m.normalMap = null;
  m.alphaToCoverage = true;
  m.transparent = false;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlight = U.uFlight;
    sh.uniforms.uReform = U.uReform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vObj; varying float vLayer; varying vec2 vFurUv; varying float vGraze; uniform sampler2D metalnessMap;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vObj = position;
  vLayer = (float(gl_InstanceID) + 1.0) / ${layers.toFixed(1)};
  vFurUv = uv;
  float fm = texture2D(metalnessMap, uv).b;
  float len = ${length.toFixed(4)} * smoothstep(0.2, 0.7, fm);
  transformed += normalize(objectNormal) * vLayer * len;
  transformed.y -= vLayer * vLayer * len * 0.6;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec3 nV = normalize(normalMatrix * objectNormal);
  vGraze = 1.0 - abs(dot(nV, normalize(-mvPosition.xyz)));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${DISSOLVE_PARS}
varying float vLayer; varying vec2 vFurUv; varying float vGraze;
float fh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('void main() {', `void main() {${DISSOLVE_MAIN}`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
  {
    float fmask = texture2D(metalnessMap, vFurUv).b;
    float strands = 0.55 * fn(vFurUv * 2600.0) + 0.45 * fn(vFurUv * 900.0 + 7.0);      // fine strands in clumps
    float keep = smoothstep(vLayer - 0.25, vLayer + 0.05, strands * smoothstep(0.2, 0.75, fmask));
    float a = 0.8 * keep * smoothstep(0.6, 0.95, vGraze) * (1.0 - vLayer * 0.5);   // the silhouette only
    if (a < 0.02) discard;
    diffuseColor.a = a;
  }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb *= 0.95 + 0.2 * vLayer;             // a little lighter at the tips`)
      .replace('#include <emissivemap_fragment>', EMBER)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = 0.75;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = 0.0;');
  };
  m.customProgramCacheKey = () => 'psk-fur2-' + layers;
  const mesh = new THREE.InstancedMesh(g, m, layers);
  const id = new THREE.Matrix4();
  for (let i = 0; i < layers; i++) mesh.setMatrixAt(i, id);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

// Area-weighted random points on the surface: position, normal, uv.
export function sampleSurface(geometry, count, rand = Math.random) {
  const pos = geometry.attributes.position, nrm = geometry.attributes.normal, uv = geometry.attributes.uv;
  const idx = geometry.index.array, tris = idx.length / 3;
  const cum = new Float64Array(tris);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let total = 0;
  for (let t = 0; t < tris; t++) {
    a.fromBufferAttribute(pos, idx[t * 3]); b.fromBufferAttribute(pos, idx[t * 3 + 1]); c.fromBufferAttribute(pos, idx[t * 3 + 2]);
    total += b.sub(a).cross(c.sub(a)).length() * 0.5;
    cum[t] = total;
  }
  const P = new Float32Array(count * 3), N = new Float32Array(count * 3), UV = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const r = rand() * total;
    let lo = 0, hi = tris - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
    let u = rand(), v = rand();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v, i0 = idx[lo * 3], i1 = idx[lo * 3 + 1], i2 = idx[lo * 3 + 2];
    for (let k = 0; k < 3; k++) {
      P[i * 3 + k] = pos.array[i0 * 3 + k] * w + pos.array[i1 * 3 + k] * u + pos.array[i2 * 3 + k] * v;
      N[i * 3 + k] = nrm.array[i0 * 3 + k] * w + nrm.array[i1 * 3 + k] * u + nrm.array[i2 * 3 + k] * v;
    }
    for (let k = 0; k < 2; k++) UV[i * 2 + k] = uv.getComponent(i0, k) * w + uv.getComponent(i1, k) * u + uv.getComponent(i2, k) * v;
  }
  return { P, N, UV };
}
