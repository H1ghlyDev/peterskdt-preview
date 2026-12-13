// "Sindet" — Peter's bust dissolves into ideas that stream into six glass blocks, one per service, each a small
// living world; the camera glides past them, then the ideas fly home and the bust re-forms.
// One persistent canvas, scroll-scrubbed and damped (see the web-3d-experiences skill).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { onFrame } from './ticker.js';
import { getTheme, onTheme } from './theme.js';
import { loadBust, loadViews, bustMaterial, texturedMaterial, humanMaterial, photoMaterial, sampleSurface, furShells, UNTONE_H } from './world/bust.js';
import { createIdeaParticles } from './world/particles.js';
import { createBlocks, BLOCK } from './world/blocks.js';
import { createAtmosphere, FOG } from './world/atmosphere.js';
import { createPost } from './world/post.js';

const DEG = Math.PI / 180;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const range = (x, a, b) => clamp01((x - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;

// stage timeline (p = 0..1 through the pinned section, ~10 screens of scroll): long, unhurried stretches so
// nothing has to happen fast; the tour gives each world about 3/4 of a screen
export const T = { flight: [0.07, 0.36], tour: [0.4, 0.78], reform: [0.83, 0.965] };

// camera journey: [p, position, look-at]
const at = (az, r, y) => new THREE.Vector3(Math.sin(az * DEG) * r, y, Math.cos(az * DEG) * r);
// Peter from the waist up (cap at 1.25, waist at -2.5, fading into the dark there) unless a head variant is asked for
const FIGURE = !/[?&](photo|sculpt|head)/.test(location.search);
const REAL = FIGURE && !/[?&]styl/.test(location.search);   // default: Peter's real photo as a relief; keep the camera near its front (a relief has depth from one side only)
const INTRO = [
  ...(FIGURE ? [
    [0.0, at(-8, 9.9, 0.85), new THREE.Vector3(0, -0.45, 0)],        // Peter from the waist up, eye level, a few steps away
    [0.08, at(REAL ? -7 : -4, 8.5, 0.9), new THREE.Vector3(0, -0.1, 0)],
    [0.16, at(REAL ? -4 : 10, 8.4, 1.4), new THREE.Vector3(0, 0.35, -1.0)],      // his head bursts into ideas first, they rise
  ] : [
    [0.0, at(-8, 9.6, 0.35), new THREE.Vector3(0, -0.25, 0)],
    [0.08, at(-4, 7.8, 0.5), new THREE.Vector3(0, 0.05, 0)],
    [0.16, at(10, 7.8, 1.5), new THREE.Vector3(0, 0.45, -1.0)],      // the head comes apart, ideas rise
  ]),
  [0.24, at(24, 9.8, 3.6), new THREE.Vector3(-1.2, 1.2, -4)],     // pull back and up: rivers of light to the blocks
  [0.32, at(60, 5.0, 2.4), at(128, 7.2, 0.25)],                     // round towards the first world, already facing it
];
// tour: hover a little above each block and look down into its world
const TOUR = BLOCK.angles.map((a, i) => [T.tour[0] + (i * (T.tour[1] - T.tour[0])) / (BLOCK.angles.length - 1),
  at(a, 3.0, BLOCK.heights[i] + 1.45), at(a, BLOCK.ringR, BLOCK.heights[i] - 0.12)]);
const KEYS = [
  ...INTRO, ...TOUR,
  [0.835, at(246, 5.2, 2.9), at(222, 7.6, 0.3)],                     // rise away from the last world
  [0.91, at(298, 9.4, 2.0), new THREE.Vector3(-0.6, 0.25, -1.6)],      // swing out and back: the ideas come home
  ...(FIGURE ? [
    [0.965, at(REAL ? 344 : 338, 11.8, 1.0), new THREE.Vector3(0, -0.3, -1.6)],
    [1.0, at(-6, 12.8, 0.6), new THREE.Vector3(0, -0.5, -2.2)],    // he is whole again
  ] : [
    [0.965, at(338, 11.2, 1.4), new THREE.Vector3(0, 0.1, -1.6)],
    [1.0, at(-6, 12, 1.25), new THREE.Vector3(0, 0.0, -2.2)],
  ]),
];
const camPos = new THREE.CatmullRomCurve3(KEYS.map((k) => k[1]), false, 'centripetal');
const camLook = new THREE.CatmullRomCurve3(KEYS.map((k) => k[2]), false, 'centripetal');
camPos.arcLengthDivisions = 4000;
// The camera moves by distance along its path, eased through the keys with a monotone cubic (Fritsch-Carlson):
// its speed never jumps at a key, and it comes to a gentle stop over each world (and at both ends).
// the camera only comes to rest at the two ends: through the worlds it keeps moving with the scroll (a stop at every
// world felt like the page holding and ignoring the wheel); settling on a world is the auto-centre's job (main.js)
const STOP = new Set([0, KEYS.length - 1]);
// composed frames the scroll glides into when the reader stops (Igloo-style auto-centre, main.js): Peter whole,
// his head bursting under the second caption, each world, Peter whole again
export const REST = [...new Set([0, 0.19, ...TOUR.map((k) => k[0]), 1])].sort((x, y) => x - y);
const KS = (() => {
  const len = camPos.getLengths(camPos.arcLengthDivisions), total = len[len.length - 1];
  const p = KEYS.map((k) => k[0]);
  const s = KEYS.map((_, i) => len[Math.round((i / (KEYS.length - 1)) * camPos.arcLengthDivisions)] / total);
  const d = p.slice(1).map((pi, i) => (s[i + 1] - s[i]) / (pi - p[i]));
  const m = p.map((_, i) => {
    if (STOP.has(i)) return 0;
    const a = d[i - 1], b = d[i], h0 = p[i] - p[i - 1], h1 = p[i + 1] - p[i];
    return a * b <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);   // weighted harmonic mean: monotone
  });
  return { p, s, m };
})();
export function sampleRig(p, pos, look) {   // exported for the motion check (tools)
  const { p: P, s: S, m: M } = KS;
  let i = 0;
  while (i < P.length - 2 && p > P[i + 1]) i++;
  const h = P[i + 1] - P[i], t = clamp01((p - P[i]) / h), t2 = t * t, t3 = t2 * t;
  const u = (2 * t3 - 3 * t2 + 1) * S[i] + (t3 - 2 * t2 + t) * h * M[i] + (-2 * t3 + 3 * t2) * S[i + 1] + (t3 - t2) * h * M[i + 1];
  const c = camPos.getUtoTmapping(clamp01(u));
  camPos.getPoint(c, pos);
  camLook.getPoint(c, look);
}


const PORTRAIT_BACK = 0.32, PORTRAIT_LIFT = 0.2;   // phone opening: step back a little, and frame Peter high

export function createScene({ canvas, ideas, cards, lines, getScroll, name, quality = 1, onReady, onHover, onTooSlow }) {
  const isSmall = window.matchMedia('(max-width: 760px)').matches;
  // 0 = light (weak / integrated GPUs, phones), 1 = standard, 2 = everything (strong GPUs); main.js decides
  const tier = Math.max(0, Math.min(2, quality | 0));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const still = /[?&]still/.test(location.search); // debug: no easing lag
  const camPin = (location.search.match(/[?&]cam=([-\d.,]+)/) || [])[1]?.split(',').map(Number); // debug: ?cam=az,el,radius,y

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier === 2 ? 2 : tier === 1 ? 1.5 : 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = tier === 2;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if ('transmissionResolutionScale' in renderer) renderer.transmissionResolutionScale = 0.6;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG, 0.045);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);

  const U = { uTime: { value: 0 }, uFlight: { value: 0 }, uReform: { value: 0 }, uBackdrop: { value: 0 }, uPixel: { value: 300 }, uDay: { value: getTheme() === 'light' ? 1 : 0 } };

  /* light: warm key on the bust, a cool mint rim behind, a whisper of fill */
  const hemi = new THREE.HemisphereLight(0xb9b4aa, 0x0d0c0a, 0.2);
  scene.add(hemi);   // warm-neutral sky: no green cast on skin and hair
  // key: soft daylight from the front-right at ~25 degrees, low enough to reach under the cap's brim (as in his photos)
  // the waist-up Peter is mostly a light sage shirt: a softer key and back light keep its colour (no white blow-out)
  const key = new THREE.SpotLight(0xfff3e8, FIGURE ? 44 : 62, 24, 0.45, 0.9, 1.6);
  key.position.set(4.2, 3.4, 7.2);
  key.target.position.set(0, -0.2, 0);
  key.castShadow = tier === 2;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.015;
  key.shadow.radius = 4;
  scene.add(key, key.target);
  // a dim fill from the other side so the shadow side keeps colour
  const fill = new THREE.SpotLight(0xf3e6da, 11, 24, 0.5, 1, 1.6);
  fill.position.set(-6, 0.8, 5);
  fill.target.position.set(0, -0.3, 0);
  scene.add(fill, fill.target);
  // rims as narrow spots on the bust only; they cast shadows so they can't shine through the head onto the face
  const rim = new THREE.SpotLight(0xa9e2cc, tier === 2 ? 1.5 : 0.6, 0, 0.36, 0.6, 0);   // softer: it turned his dark hair green
  rim.position.set(-5, 3, -6);
  const rim2 = new THREE.SpotLight(0xffc89a, (tier === 2 ? 0.7 : 0.3) * (FIGURE ? 0.45 : 1), 0, 0.42, 0.6, 0);
  rim2.position.set(5, 1, -4);
  rim.target.position.set(0, -0.2, 0); rim2.target.position.set(0, -0.2, 0);
  for (const r of [rim, rim2]) { r.castShadow = tier === 2; r.shadow.mapSize.set(512, 512); r.shadow.bias = -0.0005; r.shadow.normalBias = 0.02; }
  scene.add(rim, rim2, rim.target, rim2.target);

  const atmo = createAtmosphere({ U, dust: tier === 0 ? 500 : 2200 });
  scene.add(atmo.group);

  /* TEST (?hero=photo): a nature photo behind Peter in the opening. A screen-filling backdrop drawn before Peter (so he
     stands in front of it) with its true colours (untoneH undoes the tone mapping), a scrim on the headline's side,
     dusk-graded at night; it melts into the story's night as the reader scrolls from the hero into the stage. */
  let backdrop = null;
  if (document.documentElement.classList.contains('hero-photo')) {
    const bu = { tMap: { value: null }, uAspect: { value: 1 }, uImg: { value: 1.5 }, uOpacity: { value: 1 }, uDay: U.uDay, uLift: { value: 0 }, uWide: { value: 1 }, uExposure: { value: 1.05 } };
    backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: bu, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap; uniform float uAspect, uImg, uOpacity, uDay, uLift, uWide; varying vec2 vUv;
        ${UNTONE_H}
        void main() {
          // "cover" fit, kept on the oak and the lake (right of centre), drifting up a touch as the page scrolls
          vec2 uv = vUv; float r = uAspect / uImg;
          if (r > 1.0) uv.y = (vUv.y - 0.5) / r + 0.47 + uLift;
          else uv.x = clamp((vUv.x - 0.5) * r + 0.64, 0.5 * r, 1.0 - 0.5 * r), uv.y += uLift;
          vec3 c = texture2D(tMap, clamp(uv, 0.001, 0.999)).rgb;
          c *= mix(0.42, 1.0, uDay);                                         // dawn by day, dusk by night
          // a scrim on the headline's side (wide screens) and under the menu
          vec3 veil = mix(vec3(0.0035, 0.004, 0.0035), vec3(0.87, 0.91, 0.855), uDay);
          float side = (1.0 - smoothstep(0.08, 0.62, vUv.x)) * uWide * mix(0.82, 0.78, uDay);
          float top = smoothstep(0.80, 1.0, vUv.y) * mix(0.55, 0.85, uDay);
          c = mix(c, veil, max(side, top));
          vec3 o = min(untoneH(c) * 0.97, vec3(mix(0.62, 2.0, uDay)));   // under the bloom threshold at night
          gl_FragColor = vec4(o, uOpacity);
        }`,
    }));
    backdrop.frustumCulled = false; backdrop.renderOrder = -10; backdrop.visible = false;   // first of the see-through pass: Peter, dust and ideas draw over it
    scene.add(backdrop);
    new THREE.TextureLoader().load(new URL(`../assets/hero-lake-${isSmall ? 1280 : 1920}.webp`, import.meta.url).href, (t) => {
      t.colorSpace = THREE.SRGBColorSpace; bu.tMap.value = t; bu.uImg.value = t.image.width / t.image.height;
    });
  }

  /* no pedestal: the bust fades into the dark at its base (see bust.js) */
  const root = new THREE.Group();
  scene.add(root);
  const bustRig = new THREE.Group(), _rigP = new THREE.Vector3();
  root.add(bustRig);

  /* the six blocks */
  const rich = tier > 0 && !isSmall;
  const world = createBlocks({ ideas, rich, U });
  scene.add(world.group);
  const IDEAS = world.blocks.map((b, i) => ({ ...b, card: cards[i], line: lines[i], vis: 0, hovering: false }));
  IDEAS.forEach((it, i) => {
    if (!it.card) return;
    const set = (h) => { it.hovering = h; world.blocks[i].hover = h ? 1 : 0; onHover?.(i, h); };
    it.card.addEventListener('pointerenter', () => set(true));
    it.card.addEventListener('pointerleave', () => set(false));
    it.card.addEventListener('focus', () => set(true));
    it.card.addEventListener('blur', () => set(false));
  });

  /* post */
  // the light scene skips bloom and film grain: two of the costliest full-screen passes
  const post = createPost(renderer, scene, camera, { msaa: tier === 0 ? 0 : 4, bloom: tier > 0 });
  post.grain.enabled = tier > 0;
  let W = 0, H = 0;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    renderer.setSize(W, H, false);
    post.setSize(W, H, renderer.getPixelRatio());
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    U.uPixel.value = H * renderer.getPixelRatio() * 0.5 / Math.tan(camera.fov * DEG * 0.5) * 0.004;
    for (const it of IDEAS) if (it.card) { it.cw = it.card.offsetWidth; it.ch = it.card.offsetHeight; }
  }
  window.addEventListener('resize', resize);
  resize();

  /* pointer parallax (damped) */
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', (e) => { ptr.tx = e.clientX / W * 2 - 1; ptr.ty = e.clientY / H * 2 - 1; }, { passive: true });

  /* load Peter, then build the particles from him */
  let ready = false, particles = null, bust = null;
  // Peter, a photoreal 3D model built from his own photos (front and both sides); ?sculpt shows him as one of his
  // reclaimed-wood slat sculptures, ?photo the older fitted head with his photos projected onto it.
  // 4K textures on capable desktops, 2K on phones and weaker machines
  // Default: Peter from the waist up as a relief of his REAL photo (his own face; depth from a 3D model); ?styl = the
  // stylised 3D figure, ?head = the close photoreal head, ?sculpt = the wooden bust, ?photo = the projected head.
  const photo = /[?&]photo/.test(location.search), sculpt = /[?&]sculpt/.test(location.search), head = /[?&]head/.test(location.search), real = !/[?&](styl|photo|sculpt|head)/.test(location.search);
  const figure = !photo && !sculpt && !head;
  const big = tier >= 1 && !isSmall;
  const pick = (name) => `../assets/${name}${big ? '' : '-m'}.glb`;
  const bustUrl = pick(photo ? 'peter' : sculpt ? 'peter-sculpt' : head ? 'peter-human' : real ? 'peter-real' : 'peter-waist');
  const viewsUrl = (f) => new URL(`../assets/peter-views/${f}`, import.meta.url).href;
  Promise.all([loadBust(new URL(bustUrl, import.meta.url).href),
    // phones too: the face needs the full photo
    !photo ? null : loadViews(viewsUrl('views.json'), viewsUrl('views.webp')).catch((e) => { console.warn('[PSK] photo views unavailable', e); return null; }),
  ]).then(([b, views]) => {
    // a standing figure dissolves over its whole height and keeps its feet (no faded base)
    let figDefs = null;
    if (figure) {
      b.geometry.computeBoundingBox(); const bb = b.geometry.boundingBox;
      // fades out over the belt (no pedestal), dissolves from the cap down over what is visible
      figDefs = { BASE_Y0: (bb.min.y + 0.3).toFixed(3), BASE_Y1: (bb.min.y + 1.15).toFixed(3),   // a long soft fade over the belt
        REL_Y0: (bb.min.y + 0.35).toFixed(3), REL_H: (bb.max.y - bb.min.y - 0.35).toFixed(3) };
    }
    bust = new THREE.Mesh(b.geometry, photo ? bustMaterial(b.material, U, views) : sculpt ? texturedMaterial(b.material, U, 0.78) : figure ? (real ? photoMaterial(b.material, U, figDefs) : texturedMaterial(b.material, U, 0.65, figDefs)) : humanMaterial(b.material, U));
    bust.castShadow = bust.receiveShadow = tier === 2;
    if (figure && !real) bust.material.color.setRGB(0.86, 0.88, 0.85);   // the light sage shirt keeps its colour under the key light (no white blow-out)
    bustRig.add(bust);
    // (full standing figure only: a soft contact shadow under his boots; the waist-up Peter fades out instead)
    if (figure && /[?&]feet/.test(location.search)) {
      const bb = b.geometry.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        uniforms: { uFlight: U.uFlight, uReform: U.uReform, uDay: U.uDay },
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        vertexShader: 'varying vec2 vQ; void main(){ vQ = position.xz / vec2(1.3, 0.85); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uFlight, uReform, uDay; varying vec2 vQ;
          void main(){
            vec2 q = vQ;
            float r = length(q), core = exp(-r * r * 3.2), soft = exp(-r * r * 1.1) * (1.0 - smoothstep(0.85, 1.0, r));
            float here = max(1.0 - smoothstep(0.35, 0.6, uFlight), smoothstep(0.4, 0.62, uReform));
            gl_FragColor = vec4(vec3(0.0), clamp(core * 0.45 + soft * 0.3, 0.0, 0.85) * here * mix(0.9, 0.75, uDay));
          }`,
      }));
      sh.position.set(cx, bb.min.y + 0.012, cz); sh.renderOrder = 5;   // after the floor
      bustRig.add(sh);
    }
    // sharp photo textures at grazing angles
    const maxA = renderer.capabilities.getMaxAnisotropy();
    for (const t of [b.material.map, b.material.normalMap, b.material.metalnessMap]) if (t) { t.anisotropy = maxA; t.needsUpdate = true; }
    // a soft beard/hair fringe where MSAA can resolve it (?nofur to compare)
    // with his photos projected the real beard edges show, and lit CG strands only add dashes along grazing folds
    const fur = tier > 0 && !views && !figure && !/[?&]nofur/.test(location.search) ? furShells(b.geometry, b.material, U, tier === 2 ? 6 : 4) : null;
    if (fur) bustRig.add(fur);
    const count = tier === 2 ? 60000 : tier === 1 ? 34000 : 9000;
    particles = createIdeaParticles({
      samples: sampleSurface(b.geometry, count), count, map: b.material.map, U, defines: figDefs || {},
      targets: world.blocks.map((w) => w.pos), tints: world.blocks.map((w) => w.tint.clone().convertSRGBToLinear()),
    });
    scene.add(particles);
  }).catch((err) => console.warn('[PSK] bust unavailable', err))
    // the worlds' photo-real models are a bonus: a slow or stalled download never holds the story back for more than
    // 8 s (each world has its own built stand-in; a model that arrives later simply takes its place)
    .then(() => Promise.race([world.modelsReady, new Promise((res) => setTimeout(res, 8000))])).finally(() => {
    ready = true; readyAt = performance.now();
    applyDay();
    // one hidden frame of everything from high above uploads all geometry and the shadow programs too
    const warm = () => {
      try {
        for (const b of world.blocks) b.group.visible = true;
        const rp = post.composer.passes[0], cam = new THREE.PerspectiveCamera(70, camera.aspect, 0.1, 120);
        cam.position.set(0, 26, 0.01); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
        const own = rp.camera; rp.camera = cam; post.composer.render(0); rp.camera = own;
      } catch (e) { console.warn('[PSK] warm-up skipped', e); }
    };
    const reveal = () => { warm(); onReady?.(); };
    // compile every shader behind the loader, including the blocks that are still hidden (light setup skips
    // invisible objects; the next frame hides them again), so nothing stalls when they first appear.
    // Compile against the composer's buffer: a render target selects different shader variants (no tone
    // mapping, linear output) than the screen, so compiling for the screen would warm the wrong programs.
    for (const b of world.blocks) b.group.visible = true;
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(post.composer.readBuffer);
    if (renderer.compileAsync) renderer.compileAsync(scene, camera).then(reveal, reveal);
    else { renderer.compile(scene, camera); reveal(); }
    renderer.setRenderTarget(prevRT);
  });

  /* light theme: the same story by daylight. Only uniforms, colours and blending change, so nothing recompiles */
  let dayTarget = U.uDay.value;
  const DAY_FOG = new THREE.Color(0xdfeee4), FLOOR_NIGHT = new THREE.Color(0x050706), FLOOR_DAY = new THREE.Color(0xe6efe6);
  function applyDay() {
    const d = U.uDay.value, blend = d < 0.5 ? THREE.AdditiveBlending : THREE.NormalBlending;
    scene.fog.color.lerpColors(FOG, DAY_FOG, d);
    scene.fog.density = lerp(0.045, 0.016, d);
    hemi.intensity = lerp(0.2, 1.1, d);
    post.bloomPass.strength = lerp(0.5, 0, d);
    post.grade.uniforms.uVig.value = lerp(0.9, 0.12, d);
    atmo.floor.material.color.lerpColors(FLOOR_NIGHT, FLOOR_DAY, d);
    atmo.motes.material.blending = blend;
    if (particles) particles.material.blending = blend;
  }
  onTheme((t) => { dayTarget = t === 'light' ? 1 : 0; });
  applyDay();

  /* ------------------------------------------------------------ loop */
  const clock = new THREE.Clock();
  let ps = 0, hs = 0, pv = 0, hv = 0, first = true, speed = 0;
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), v3 = new THREE.Vector3(), heroPos = FIGURE ? at(REAL ? -10 : -24, 10.4, 0.85) : at(-24, 10.6, 0.25), heroLook = new THREE.Vector3(0, FIGURE ? -0.45 : -0.5, 0);

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const s = getScroll();
    if (!s.active) { first = true; if (U.uDay.value !== dayTarget) { U.uDay.value = dayTarget; applyDay(); } return; }
    if (U.uDay.value !== dayTarget) {
      const dd = dayTarget - U.uDay.value, step = (still ? 1 : dt * 2.4) * Math.sign(dd);   // a slow sunrise / dusk
      U.uDay.value = Math.abs(dd) <= Math.abs(step) ? dayTarget : U.uDay.value + step;
      applyDay();
    }
    // the story follows the scroll on a critically damped spring: it eases into motion and out of it, so even a
    // hard flick or a jump never starts or stops the camera abruptly (Lenis already smooths the wheel)
    const prevPs = ps;
    if (first || still) { ps = s.p; hs = s.hp; pv = hv = 0; }
    else {
      const w = reduce ? 14 : 5.2, n = Math.ceil(dt / 0.008), h = dt / n;   // quick to answer the wheel, still no jolt
      for (let j = 0; j < n; j++) {
        pv += (w * w * (s.p - ps) - 2 * w * pv) * h;
        pv = Math.max(-0.5, Math.min(0.5, pv));   // at most ~5 screens of story a second, however hard the flick
        ps += pv * h;
        hv += (w * w * (s.hp - hs) - 2 * w * hv) * h; hs += hv * h;
      }
    }
    first = false;
    // Igloo-style: the lens splits colour a touch while the story is moving fast, and settles when it stops
    speed += (Math.min(1, Math.abs(ps - prevPs) / Math.max(dt, 1e-3) * 2.5) - speed) * Math.min(1, dt * 6);
    post.grade.uniforms.uCA.value = lerp(0.0022, 0.0008, U.uDay.value) + (reduce ? 0 : speed * 0.009);   // less fringing by day
    const time = (U.uTime.value += dt);
    ptr.x += (ptr.tx - ptr.x) * Math.min(1, dt * 2.5);
    ptr.y += (ptr.ty - ptr.y) * Math.min(1, dt * 2.5);

    /* the story: dissolve -> flight -> tour -> return */
    const pp = reduce ? 1 : ps;                      // reduced motion: a still composition, no flight
    U.uFlight.value = reduce ? 0 : range(ps, T.flight[0], T.flight[1]);
    U.uReform.value = reduce ? 0 : range(ps, T.reform[0], T.reform[1]);
    const arrived = reduce ? 1 : smooth(range(U.uFlight.value, 0.55, 1));
    const tourKeys = TOUR.map((k2) => k2[0]);
    const focusOf = (i) => (reduce ? 0.5 : 1 - smooth(clamp01(Math.abs(ps - tourKeys[i]) / 0.052)));
    world.update(time, focusOf, () => arrived * (1 - 0.35 * U.uReform.value), dt,
      (i) => (reduce ? 1 : clamp01((U.uFlight.value - 0.45 - i * 0.05) / 0.3)));
    // the spotlight belongs to the projects: a shaft of light falls on the world in focus, never on Peter
    let fi = 0, fv = 0;
    for (let i = 0; i < world.blocks.length; i++) { const f = focusOf(i); if (f > fv) { fv = f; fi = i; } }
    const fb = world.blocks[fi];
    atmo.shaft.position.set(fb.pos.x, fb.pos.y + 2.1, fb.pos.z);
    atmo.shaft.material.uniforms.uI.value = reduce ? 0 : smooth(fv) * arrived * (1 - U.uReform.value) * 1.6;
    bustRig.rotation.y = ((reduce ? 0 : Math.sin(time * 0.22) * 0.07) + ptr.x * 0.12) * (FIGURE ? 0.35 : 1);   // a standing man barely turns (no turntable)

    /* camera */
    const heroE = easeInOut(hs);
    if (backdrop) {
      const o = (1 - smooth(clamp01((hs - 0.4) / 0.6))) * (ps > 0.002 ? 0 : 1);
      backdrop.material.uniforms.uOpacity.value = o;
      U.uBackdrop.value = o;
      backdrop.material.uniforms.uLift.value = hs * 0.04;
      backdrop.material.uniforms.uAspect.value = W / H;
      backdrop.material.uniforms.uWide.value = W / H > 1.15 ? 1 : 0;
      backdrop.visible = o > 0.001 && !!backdrop.material.uniforms.tMap.value;
    }
    const aspect = W / H;
    const inTour = reduce ? 0 : smooth(range(ps, T.tour[0] - 0.07, T.tour[0])) * (1 - smooth(range(ps, T.tour[1] + 0.02, T.tour[1] + 0.08)));
    sampleRig(pp, pos, look);
    pos.lerpVectors(heroPos, pos, heroE);
    look.lerpVectors(heroLook, look, heroE);
    // portrait screens: back away from the blocks so a whole block fits the narrow frame
    if (aspect < 1) pos.sub(look).multiplyScalar(1 + (1 - aspect) * 0.95 * inTour).add(look);
    // phones (portrait): in the opening Peter stands whole in the top half, above the headline, not behind it
    const heroPortrait = aspect < 1 && !camPin && !camOverride ? 1 - heroE : 0;
    if (heroPortrait > 0) pos.sub(look).multiplyScalar(1 + PORTRAIT_BACK * heroPortrait).add(look);
    if (camPin) {
      const [az, el, R, ty] = camPin;
      look.set(0, ty, 0);
      pos.set(Math.sin(az * DEG) * Math.cos(el * DEG) * R, ty + Math.sin(el * DEG) * R, Math.cos(az * DEG) * Math.cos(el * DEG) * R);
    }
    if (camOverride) { pos.copy(camOverride.pos); look.copy(camOverride.look); }
    if (!reduce && !camPin && !camOverride) {
      pos.x += Math.sin(time * 0.13) * 0.08 + ptr.x * 0.22;
      pos.y += Math.sin(time * 0.17) * 0.05 - ptr.y * 0.12;
    }
    camera.position.copy(pos);
    camera.lookAt(look);
    // the photo relief always faces the camera (within a few degrees): turning it would show its depth from the side
    // and the photo would visibly warp as the camera moves; its front looks along -8 deg (place_figure)
    if (REAL && bust) {
      bustRig.getWorldPosition(_rigP);
      const yaw = Math.atan2(pos.x - _rigP.x, pos.z - _rigP.z) + 8 * DEG;
      bustRig.rotation.y = Math.max(-12 * DEG, Math.min(12 * DEG, Math.atan2(Math.sin(yaw), Math.cos(yaw))));
    }
    camera.fov = aspect < 1 ? 30 + (1 - aspect) * 22 : 30;
    camera.updateProjectionMatrix();
    // on wide screens the hero sits the bust to the right of the headline
    // during the tour the block sits left of centre (above centre on phones) to leave room for its card
    // and while the head comes apart it stays right of the captions
    const intro = 1 - smooth(range(ps, 0.13, 0.23));
    const shift = camPin || camOverride ? 0 : aspect > 1.15 ? W * 0.19 * (1 - heroE) + W * 0.12 * intro * heroE - W * 0.1 * inTour : 0;
    const lift = camPin || camOverride || aspect > 1.15 ? 0 : H * 0.11 * inTour + H * PORTRAIT_LIFT * heroPortrait;
    if (Math.abs(shift) > 0.5 || lift > 0.5) camera.setViewOffset(W, H, -shift, lift, W, H); else camera.clearViewOffset();
    camera.updateMatrixWorld();
    if (bust) { bust.updateWorldMatrix(true, false); bust.worldToLocal(bust.material.userData.camObj.value.copy(camera.position)); }

    /* idea cards beside the block in focus */
    for (const it of IDEAS) {
      if (!it.card) continue;
      it.vis = ready ? smooth(clamp01(focusOf(it.i) * 2.2 - 1.0)) * inTour : 0;   // reduced motion: no floating cards
      // card beside the block's projected silhouette (below it on portrait screens)
      const rpx = (0.95 * it.group.scale.x / Math.max(0.1, it.group.position.distanceTo(camera.position))) * (H / 2) / Math.tan(camera.fov * DEG / 2);
      v3.copy(it.group.position).project(camera);
      it.sx = (v3.x * 0.5 + 0.5) * W;
      it.sy = (-v3.y * 0.5 + 0.5) * H;
      it.side = it.sx < W * 0.62 ? 1 : -1;
      const below = aspect <= 1.15;
      const gap = rpx + (isSmall ? 10 : 26);
      it.x = below ? (W - it.cw) / 2 : it.side > 0 ? it.sx + gap : it.sx - gap - it.cw;
      it.y = below ? it.sy + rpx * 0.85 + 8 : it.sy - it.ch * 0.5;
      it.x = Math.min(Math.max(it.x, 12), W - it.cw - 12);
      it.y = Math.min(Math.max(it.y, 76), H - it.ch - 16);
      const vis = it.vis;
      it.card.style.transform = `translate3d(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px, 0) scale(${(0.94 + 0.06 * vis).toFixed(3)})`;
      it.card.style.opacity = vis.toFixed(3);
      const live = vis > 0.55;
      if (live !== it.live) { it.live = live; it.card.classList.toggle('is-live', live); it.card.tabIndex = live ? 0 : -1; }
      it.card.style.visibility = vis < 0.01 ? 'hidden' : 'visible';
      if (it.line) {
        const lx = it.side > 0 ? it.x : it.x + it.cw;
        it.line.setAttribute('x1', (it.sx + it.side * rpx * 0.92).toFixed(1));
        it.line.setAttribute('y1', it.sy.toFixed(1));
        it.line.setAttribute('x2', lx.toFixed(1));
        it.line.setAttribute('y2', (it.y + it.ch * 0.5).toFixed(1));
        it.line.style.opacity = below ? '0' : (vis * 0.6).toFixed(3);
      }
    }

    post.render(time);

    // adaptive quality: while frames are slow, step down (resolution, bloom, grain, half the particles, below-native
    // resolution); if even that can't hold ~14 fps for a few seconds, hand over to the static page (main.js)
    const now = performance.now(), raw = Math.min((now - perfLast) / 1000, 0.5); perfLast = now;
    if (ready && document.visibilityState === 'visible' && now - readyAt > 1500 && raw < 0.5) {
      perfT += raw; perfN++;
      if (perfN >= 40) {
        const avg = perfT / perfN;
        if (avg > 1 / 40 && !degrade() && avg > 1 / 14) { if (++slowRuns >= 3) onTooSlow?.(); }
        else if (avg <= 1 / 40) slowRuns = 0;
        perfT = 0; perfN = 0;
      }
    }
  }
  let perfT = 0, perfN = 0, perfLast = performance.now(), readyAt = Infinity, slowRuns = 0, camOverride = null;
  function degrade() {
    const pr = renderer.getPixelRatio();
    const setPR = (v) => { renderer.setPixelRatio(v); resize(); return true; };
    if (pr > 1) return setPR(Math.max(1, pr - 0.25));
    if (post.bloomPass.enabled) { post.bloomPass.enabled = false; return true; }
    if (post.grain.enabled) { post.grain.enabled = false; return true; }
    if (particles && !particles.userData.halved) {
      particles.userData.halved = true;
      const g = particles.geometry; g.setDrawRange(0, Math.floor((g.index ? g.index.count : g.attributes.position.count) / 2));
      return true;
    }
    if (pr > 0.6) return setPR(Math.max(0.6, pr - 0.15));
    return false;
  }
  onFrame(frame);
  // debug: ?debug exposes renderer stats as window.__APP__.diagnostics()
  if (/[?&]debug/.test(location.search)) {
    renderer.info.autoReset = false;
    window.__APP__ = {
      quality: () => ({ tier, pr: renderer.getPixelRatio(), bloom: post.bloomPass.enabled, grain: post.grain.enabled, halved: !!particles?.userData.halved, slowRuns }),
      diagnostics: () => {
        const d = { ready, tier, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ...renderer.info.memory, programs: renderer.info.programs?.length };
        renderer.info.reset();
        return d;
      },
      // debug: frame block i from distance d, elevation el (rad), azimuth offset az (rad); no args = release
      frameBlock: (i, d = 3.4, el = 0.32, az = 0) => {
        if (i == null) { camOverride = null; return; }
        const c = world.blocks[i].pos.clone().add(new THREE.Vector3(0, -0.1, 0));
        const dir = new THREE.Vector3(-c.x, 0, -c.z).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), az);
        camOverride = { look: c, pos: c.clone().addScaledVector(dir, d * Math.cos(el)).add(new THREE.Vector3(0, d * Math.sin(el), 0)) };
      },
      step: (n = 1) => { for (let i = 0; i < n; i++) frame(); return U.uTime.value; },   // render without rAF (hidden tabs)
      scene, camera, U, world, atmo, get particles() { return particles; }, get bust() { return bust; },
      state: () => ({ ps, hs, flight: U.uFlight.value, reform: U.uReform.value, time: U.uTime.value, cam: camera.position.toArray().map((v) => +v.toFixed(2)) }),
    };
  }
  return { camera, scene, renderer, isReady: () => ready };
}
