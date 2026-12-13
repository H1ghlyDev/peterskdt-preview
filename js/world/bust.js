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
uniform float uFlight; uniform float uReform; uniform float uDay; varying vec3 vObj; float gEdge, gCore, gSkin, gFur, gBase;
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
  #ifdef FULL_FIGURE
  gBase = 1.0;                                       // standing on the ground: nothing to hide
  #else
  #ifndef BASE_Y0
  #define BASE_Y0 -1.95
  #define BASE_Y1 -1.52
  #endif
  gBase = smoothstep(BASE_Y0, BASE_Y1, vObj.y + 0.05 * snoise(vObj * 3.0));
  if (gBase < mix(0.04, 0.3, uDay)) discard;        // by day the cut sits where the collar is already haze
  #endif`;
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
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.04, 0.95, 1.12), gSkin);   // the warm site light turned his pink skin orange-yellow; this keeps it his colour
  #endif
  metalnessFactor = 0.0;`);
}

// Eyes: inside the eye openings (G channel of the occlusion texture) the surface takes the normal of a virtual
// cornea sphere and turns glossy and wet, so the scene's lights put real catchlights in his eyes.
// Iris centres from a limbus circle fit in the front photo (MediaPipe's iris points sat 1-1.5 mm off the pupil),
// sphere centres one cornea radius behind them along the gaze. Head frame.
const EYES = [[-0.3241, -0.2036, 0.9055], [0.3457, -0.1819, 0.9154]];
const IRIS = [[-0.3294, -0.2314, 1.0293], [0.3295, -0.2096, 1.0369]];

// His photographs, projected. tools/facefit/views.py calibrated five of Peter's photos to the head; each fragment takes
// the photos whose camera is closest to the viewer (weighted by how well that photo sees this point, per vertex), so at
// the hero angles the head shows the real photographs: his own eyes, skin, beard and light. Where no photo is close in
// angle (the back, the top of the cap) the lit, baked texture stays. ?nophoto shows the baked head alone.
export async function loadViews(jsonUrl, atlasUrl) {
  const [json, tex] = await Promise.all([fetch(jsonUrl).then((r) => r.json()), new THREE.TextureLoader().loadAsync(atlasUrl)]);
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
  return { tex, views: json.views };
}
const PHOTO_PARS = (n) => /* glsl */ `
uniform sampler2D uViews; uniform mat4 uVM[${n}]; uniform vec3 uVC[${n}]; uniform vec4 uVB[${n}]; uniform vec3 uCamObj;
uniform float uPhoto, uExposure, uGhost; varying vec3 vVis0; varying vec2 vVis1;
// the colour the frame's ACES tone mapping (three's ACESFilmicToneMapping in the OutputPass) turns back into c
vec3 untone(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  vec3 y = clamp(inverse(OUT) * clamp(c, 0.0, 0.98), 0.0, 0.98);
  vec3 A = y * 0.983729 - 1.0, B = y * 0.4329510 - 0.0245786, C = y * 0.238081 + 0.000090537;
  vec3 v = (-B - sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
  return max(inverse(IN) * v * (0.6 / uExposure), 0.0);
}`;
const PHOTO_MAIN = (n) => /* glsl */ `
  {
    float iw[${n}]; iw[0] = vVis0.x; iw[1] = vVis0.y; iw[2] = vVis0.z; iw[3] = vVis1.x; iw[4] = vVis1.y;
    vec3 vd = normalize(uCamObj - vObj);
    // one photo per eye: blending two photos means two gazes, which would double the iris
    float dI = min(distance(vObj, uIris0), distance(vObj, uIris1));
    float sharp = mix(220.0, 36.0, smoothstep(0.1, 0.24, dI));
    vec4 col[${n}]; float base[${n}], ang[${n}], pres[${n}]; float amax = 0.0, amaxAll = 0.0, gate = 0.0;
    for (int i = 0; i < ${n}; i++) {
      vec4 q = uVM[i] * vec4(vObj, 1.0), b = uVB[i];
      vec2 uv = q.xy / max(q.w, 1e-5);
      float inb = step(1e-5, q.w) * step(b.x, uv.x) * step(b.y, uv.y) * step(uv.x, b.z) * step(uv.y, b.w);   // no branches: mipmaps need uniform flow
      col[i] = texture2D(uViews, clamp(uv, b.xy, b.zw));
      ang[i] = max(dot(vd, normalize(uVC[i] - vObj)), 0.0);
      base[i] = inb * iw[i] * col[i].a;
      pres[i] = inb * col[i].a;                          // he is in this photo at this point, seen or hidden
      if (base[i] > 0.02) amax = max(amax, ang[i]);
      if (pres[i] > 0.5) amaxAll = max(amaxAll, ang[i]);
      gate = max(gate, base[i]);
    }
    // thin slivers the viewer sees edge-on just past the nearest photo's occlusion edge (the rim of the ear, the crease in
    // front of it, the neck behind the lobe) take the nearest photo's pixel there, the edge in front of them, instead of
    // a photo from far off: the side photos light his ear ~1.6x brighter, so those slivers read as bright pink threads
    float fac = dot(nonPerturbedNormal, normalize(vViewPosition));
    float ghost = 0.05 * gate * (1.0 - smoothstep(0.55, 0.8, fac)) * uGhost;
    float aref = ghost > 0.0 ? max(amax, amaxAll) : amax;
    // weights relative to the nearest photo, so they never underflow; coverage fades only where every photo is far off
    vec3 acc = vec3(0.0); float ws = 0.0, cov = 0.0;
    for (int i = 0; i < ${n}; i++) {
      float w = (base[i] + ghost * pres[i] * (1.0 - iw[i])) * pow(clamp(ang[i] / max(aref, 1e-3), 0.0, 1.0), sharp);
      acc += col[i].rgb * w; ws += w;
      cov = max(cov, base[i] * smoothstep(0.5, 0.82, ang[i]));   // full within ~35 deg of a photo that sees the point
    }
    vec3 fade = mix(gBase * gBase, 1.0, uDay) * mix(vec3(0.86, 0.87, 0.9), vec3(1.0), uDay);   // a touch dimmer and cooler at night
    vec3 ember = vec3(1.5, 0.7, 0.22) * gEdge * gEdge * 1.4 + vec3(2.4, 2.0, 1.4) * gCore * 1.8;   // the dissolve still burns
    // where no photo reaches (the strips of neck behind the ear lobe and under the jaw, the back of the head) the baked
    // colour is shown the way a photo shows it, softly lit from his front-left, not re-lit by the scene's rim and key:
    // otherwise those strips read as dark seams with a bright edge next to the photographed skin
    vec3 nW = inverseTransformDirection(normal, viewMatrix);
    float occ = 1.0;
    #ifdef USE_AOMAP
    occ = texture2D(aoMap, vAoMapUv).r;                  // the crease behind the ear and under the lobe sits in shadow
    #endif
    vec3 fb = untone(diffuseColor.rgb * mix(0.72, 1.05, max(dot(nW, normalize(vec3(0.6, 0.35, 0.72))), 0.0)) * mix(0.35, 1.0, occ * occ)) * fade;
    vec3 ph = ws > 1e-20 ? untone(acc / ws) * fade : fb;
    #ifdef USE_FOG
    fb = mix(fb, fogColor * 0.86, uDay * (1.0 - gBase * gBase));
    ph = mix(ph, fogColor * 0.86, uDay * (1.0 - gBase * gBase));
    #endif
    vec3 rest = mix(gl_FragColor.rgb, fb + ember, smoothstep(0.05, 0.3, max(gSkin, gFur)) * uPhoto);   // the cap stays lit
    gl_FragColor.rgb = mix(rest, ph + ember, smoothstep(0.0, 0.3, cov) * uPhoto);
  }`;

export function bustMaterial(src, U, views = null) {
  const m = src.clone();
  const nV = views ? views.views.length : 0;
  m.vertexColors = false;
  m.userData.camObj = { value: new THREE.Vector3(0, 0, 10) };   // the camera in head space, set by scene.js each frame
  m.envMapIntensity = 0.5;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlight = U.uFlight;
    sh.uniforms.uDay = U.uDay;
    sh.uniforms.uReform = U.uReform;
    sh.uniforms.uEye0 = { value: new THREE.Vector3(...EYES[0]) };
    sh.uniforms.uEye1 = { value: new THREE.Vector3(...EYES[1]) };
    sh.uniforms.uIris0 = { value: new THREE.Vector3(...IRIS[0]) };
    sh.uniforms.uIris1 = { value: new THREE.Vector3(...IRIS[1]) };
    if (nV) {
      sh.uniforms.uViews = { value: views.tex };
      sh.uniforms.uVM = { value: views.views.map((v) => new THREE.Matrix4().fromArray(v.m)) };
      sh.uniforms.uVC = { value: views.views.map((v) => new THREE.Vector3(...v.c)) };
      sh.uniforms.uVB = { value: views.views.map((v) => new THREE.Vector4(...v.cell)) };
      sh.uniforms.uCamObj = m.userData.camObj;
      sh.uniforms.uPhoto = { value: /[?&]nophoto/.test(location.search) ? 0 : 1 };
      sh.uniforms.uGhost = { value: /[?&]noghost/.test(location.search) ? 0 : 1 };
      sh.uniforms.uExposure = { value: 1.05 };   // renderer.toneMappingExposure in scene.js
    }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vCorneaN; uniform vec3 uEye0, uEye1;' +
        (nV ? '\nattribute vec3 _vis0; attribute vec2 _vis1; varying vec3 vVis0; varying vec2 vVis1;' : ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>${nV ? '\n  vVis0 = _vis0; vVis1 = _vis1;' : ''}
  vObj = position;
  vec3 eyeC = distance(position, uEye0) < distance(position, uEye1) ? uEye0 : uEye1;
  vCorneaN = normalMatrix * normalize(position - eyeC);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${DISSOLVE_PARS}\nvarying vec3 vCorneaN; float gEye = 0.0; uniform vec3 uEye0, uEye1, uIris0, uIris1;${nV ? PHOTO_PARS(nV) : ''}`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>${nV ? PHOTO_MAIN(nV) : ''}`)
      .replace('void main() {', `void main() {${DISSOLVE_MAIN}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(mix(nonPerturbedNormal, normal, mix(1.0, 0.32, max(gSkin, gFur))));   // pores, not crumples: the photo relief was 3-9x real skin (the cap keeps its weave)
  {
    float dE = min(distance(vObj, uIris0), distance(vObj, uIris1));
    normal = normalize(mix(nonPerturbedNormal, normal, 0.25 + 0.75 * smoothstep(0.12, 0.3, dE)));   // soft lids, no embossed lash line
  }
  #ifdef USE_AOMAP
  gEye = smoothstep(0.35, 0.9, texture2D(aoMap, vAoMapUv).g);          // tight: no gloss on the lash line
  #endif
  {
    bool e0 = distance(vObj, uEye0) < distance(vObj, uEye1);
    vec3 ec = e0 ? uEye0 : uEye1, ip = e0 ? uIris0 : uIris1;
    float iris = smoothstep(0.89, 0.91, dot(normalize(vObj - ec), normalize(ip - ec))) * gEye;
    float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb *= mix(1.0, (0.06 + 0.15 * max(lum - 0.06, 0.0)) / max(lum, 1e-4), iris * step(0.06, lum));  // the photo's own catchlight out
    diffuseColor.rgb *= 1.0 + 0.6 * smoothstep(0.87, 0.89, dot(normalize(vObj - ec), normalize(ip - ec))) * gEye;   // lift the iris, the pupil stays dark
    diffuseColor.rgb *= mix(1.0, mix(1.0, 0.7, smoothstep(0.0, 0.045, vObj.y - ip.y)), gEye);                     // the upper lid shades the eye
  }
  normal = normalize(mix(normal, normalize(vCorneaN), gEye));          // wet, curved cornea
  roughnessFactor = mix(roughnessFactor, 0.06, gEye);`)
      .replace('#include <emissivemap_fragment>', EMBER)
      .replace('#include <opaque_fragment>', `outgoingLight *= mix(gBase * gBase, 1.0, uDay);   // by night all light fades out towards the base
  #ifdef USE_FOG
  outgoingLight = mix(outgoingLight, fogColor * 0.86, uDay * (1.0 - gBase * gBase));   // by day it fades into the haze
  #endif
  #include <opaque_fragment>`)
      // catchlight: a soft daylight window in front of him, low enough to reach under the brim, mirrored in the
      // wet cornea (world-fixed, so it stays put while the camera moves). Bright enough to catch a little bloom.
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  if (gEye > 0.0) {
    vec3 rv = reflect(-normalize(vViewPosition), normal);                 // view space, away from the eye
    vec3 win = normalize((viewMatrix * vec4(normalize(vec3(0.3, 0.0, 1.0)), 0.0)).xyz);
    float c = dot(rv, win);
    float spot = smoothstep(0.994, 0.9978, c);                             // the window
    float halo = smoothstep(0.965, 0.995, c) * 0.14;                       // its soft spill
    totalEmissiveRadiance += vec3(1.0, 0.98, 0.95) * (spot * 3.2 + halo) * gEye;
  }`)
      // hair and beard are matte and barely reflect the studio; skin keeps a soft sheen
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  #ifdef USE_METALNESSMAP
  radiance *= (1.0 - 0.9 * gFur) * (1.0 - gEye);   // no room in the eyes: it veiled the iris grey
  #endif`);
    patchSkin(sh);
  };
  m.customProgramCacheKey = () => 'psk-bust-skin' + (nV ? '-photos' + nV : '');
  return m;
}

// Peter as one of his own sculptures (assets/peter-sculpt.glb): a bust of him built from reclaimed-wood slats in the
// technique of his plover "Præstekrave", smiling, made with Tripo from his photos and the plover, then turned, scaled and
// placed on the fitted head (tools/facefit/sculpt/place_smile.py). Its own PBR textures, matte like oiled wood, with the same
// dissolve, ember edge and fade into the dark at the base as the photographed bust.
export function texturedMaterial(src, U, minRough = 0.78, defines = null) {
  const m = src.clone();
  if (defines) m.defines = { ...(m.defines || {}), ...defines };
  m.userData.camObj = { value: new THREE.Vector3(0, 0, 10) };
  m.envMapIntensity = 0.6;
  m.metalness = 0;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlight = U.uFlight;
    sh.uniforms.uDay = U.uDay;
    sh.uniforms.uReform = U.uReform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${DISSOLVE_PARS}`)
      .replace('void main() {', `void main() {${DISSOLVE_MAIN}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n  roughnessFactor = max(roughnessFactor, ${minRough.toFixed(2)});   // skin and wood, not glaze`)
      .replace('#include <emissivemap_fragment>', EMBER)
      .replace('#include <opaque_fragment>', `outgoingLight *= mix(gBase * gBase, 1.0, uDay);
  #ifdef USE_FOG
  outgoingLight = mix(outgoingLight, fogColor * 0.86, uDay * (1.0 - gBase * gBase));
  #endif
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'psk-textured-3-' + minRough.toFixed(2) + (defines ? JSON.stringify(defines) : '');
  return m;
}

// Peter, photoreal (assets/peter-human.glb): a Tripo head fitted to the outlines and landmarks of his photos, with his
// photos baked onto the face (tools/facefit/human5). Its metallic-roughness texture carries masks: R = skin,
// G = roughness (the eyes stay wet), B = beard (read by furShells for a soft beard edge).
// Skin gets the red-wrapped diffuse of the photographed bust; and because the texture IS photographs, lit once already
// by soft daylight, part of the frame shows the texture's own colours (through the inverse of the frame's tone
// mapping) and the rest is lit by the scene: fully re-lit, ACES washed his skin pale and flattened the beard.
// Debug: ?nomix (scene light only), ?nosss, ?notint.
export const UNTONE_H = /* glsl */ `
uniform float uExposure;
vec3 untoneH(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  vec3 y = clamp(inverse(OUT) * clamp(c, 0.0, 0.98), 0.0, 0.98);
  vec3 A = y * 0.983729 - 1.0, B = y * 0.4329510 - 0.0245786, C = y * 0.238081 + 0.000090537;
  vec3 v = (-B - sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
  return max(inverse(IN) * v * (0.6 / uExposure), 0.0);
}`;
export function humanMaterial(src, U) {
  const q = location.search, off = (k) => new RegExp('[?&]' + k).test(q);
  const mixN = off('nomix') ? 0 : 0.22, mixD = off('nomix') ? 0 : 0.5;
  const tint = off('notint') ? 'vec3(1.0)' : 'vec3(1.02, 0.975, 1.05)';
  const m = src.clone();
  m.userData.camObj = { value: new THREE.Vector3(0, 0, 10) };   // scene.js writes the camera here each frame
  m.envMapIntensity = 0.45;
  m.metalness = 0;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlight = U.uFlight;
    sh.uniforms.uDay = U.uDay;
    sh.uniforms.uReform = U.uReform;
    sh.uniforms.uExposure = { value: 1.05 };   // renderer.toneMappingExposure in scene.js
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${DISSOLVE_PARS}${UNTONE_H}\nfloat gEyeH = 0.0;`)
      .replace('void main() {', `void main() {${DISSOLVE_MAIN}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  #ifdef USE_ROUGHNESSMAP
  gSkin = texelRoughness.r${off('nosss') ? ' * 0.0' : ''}; gFur = texelRoughness.b;
  gEyeH = texelRoughness.r * (1.0 - smoothstep(0.12, 0.3, texelRoughness.g));   // Tripo's roughness map marks the wet eyes
  diffuseColor.rgb *= mix(vec3(1.0), ${tint}, texelRoughness.r * (1.0 - gFur));   // the warm key light pushes pink skin towards orange
  #endif
  roughnessFactor = mix(max(roughnessFactor, 0.6), 0.42, gEyeH);   // skin and cloth, not glaze; the eyes a little wet (his real catchlights are in the photo texture; glossier sparkled along the lashes)`)
      .replace('#include <emissivemap_fragment>', EMBER)
      .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight - totalEmissiveRadiance, untoneH(diffuseColor.rgb), mix(${mixN.toFixed(2)}, ${mixD.toFixed(2)}, uDay)) + totalEmissiveRadiance;
  outgoingLight *= mix(gBase * gBase, 1.0, uDay);
  #ifdef USE_FOG
  outgoingLight = mix(outgoingLight, fogColor * 0.86, uDay * (1.0 - gBase * gBase));
  #endif
  #include <opaque_fragment>`);
    if (!off('nosss')) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment
      .replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', SKIN_DIFFUSE));
  };
  m.customProgramCacheKey = () => 'psk-human-2' + (off('nomix') ? 'a' : '') + (off('nosss') ? 'b' : '') + (off('notint') ? 'c' : '');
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
    sh.uniforms.uDay = U.uDay;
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
varying float vLayer; varying vec2 vFurUv; varying float vGraze; float gA = 1.0;
float fh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('void main() {', `void main() {${DISSOLVE_MAIN}`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
  {
    float fmask = texture2D(metalnessMap, vFurUv).b;
    float strands = 0.55 * fn(vFurUv * 2600.0) + 0.45 * fn(vFurUv * 900.0 + 7.0);      // fine strands in clumps
    float keep = smoothstep(vLayer - 0.25, vLayer + 0.05, strands * smoothstep(0.2, 0.75, fmask));
    float a = 0.8 * keep * smoothstep(0.6, 0.95, vGraze) * (1.0 - vLayer * 0.5) * mix(1.0, 0.45, uDay);   // the silhouette only
    if (a < 0.02) discard;
    diffuseColor.a = a; gA = a;
  }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb *= 0.95 + 0.2 * vLayer;             // a little lighter at the tips`)
      .replace('#include <emissivemap_fragment>', EMBER)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = 0.75;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = 0.0;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a = gA;   // the strand coverage, so the fringe is soft');
  };
  m.customProgramCacheKey = () => 'psk-fur3-' + layers;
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

// Peter as a photo relief (?real): his real photo on a depth-displaced cut-out, shown with its own colours (no CG
// lighting: untoneH undoes the tone mapping), with the same dissolve, ember edge and waist fade as the 3D figures.
export function photoMaterial(src, U, defines = null) {
  // soft cut-out edge (wisps of hair): blended, but still writing depth (one height field facing the camera)
  const m = new THREE.MeshBasicMaterial({ map: src.map, alphaTest: 0.03, transparent: true, depthWrite: true });
  m.userData.camObj = { value: new THREE.Vector3(0, 0, 10) };   // scene.js writes the camera here each frame
  if (defines) m.defines = { ...defines };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlight = U.uFlight; sh.uniforms.uDay = U.uDay; sh.uniforms.uReform = U.uReform;
    sh.uniforms.uExposure = { value: 1.05 };
    sh.uniforms.uBackdrop = U.uBackdrop || { value: 0 };   // photo behind him (?hero=photo): his waist fades to see-through, not to dark
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${DISSOLVE_PARS}${UNTONE_H}\nuniform float uBackdrop;`)
      .replace('void main() {', `void main() {${DISSOLVE_MAIN}`)
      .replace('#include <opaque_fragment>', `outgoingLight = min(untoneH(diffuseColor.rgb) * 0.97, vec3(mix(0.62, 2.0, uDay)))   // white logo under the bloom threshold at night
    + vec3(1.5, 0.7, 0.22) * gEdge * gEdge * 1.4 + vec3(2.4, 2.0, 1.4) * gCore * 1.8;
  outgoingLight *= mix(mix(gBase * gBase, 1.0, uDay), 1.0, uBackdrop);
  #ifdef USE_FOG
  outgoingLight = mix(outgoingLight, fogColor * 0.86, uDay * (1.0 - gBase * gBase) * (1.0 - uBackdrop));
  #endif
  diffuseColor.a *= mix(1.0, gBase * gBase, uBackdrop);
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'psk-photo-relief-' + (defines ? JSON.stringify(defines) : '');
  return m;
}
