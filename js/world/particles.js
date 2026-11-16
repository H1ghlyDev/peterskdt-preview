// Ideas leaving Peter's head: points sampled on the bust (coloured from its texture) that take off when the
// dissolve front reaches them, swirl out along a curved path, glow in the colour of the block they are heading
// for and are absorbed by it. uReform plays it backwards: they fly home and the bust re-forms where they land.
import * as THREE from 'three';
import { SNOISE, RELEASE } from './glsl.js';

export function createIdeaParticles({ samples, count, map, targets, tints, U, defines = {} }) {
  const g = new THREE.BufferGeometry();
  const rnd = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    rnd[i * 4] = (i % targets.length + 0.5) / targets.length; // which block
    rnd[i * 4 + 1] = Math.random(); rnd[i * 4 + 2] = Math.random(); rnd[i * 4 + 3] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(samples.P, 3));
  g.setAttribute('aNormal', new THREE.BufferAttribute(samples.N, 3));
  g.setAttribute('aUv', new THREE.BufferAttribute(samples.UV, 2));
  g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
  g.setDrawRange(0, count);

  const m = new THREE.ShaderMaterial({
    defines,
    uniforms: {
      uFlight: U.uFlight, uReform: U.uReform, uTime: U.uTime, uPixel: U.uPixel, uDay: U.uDay,
      uMap: { value: map },
      uTargets: { value: targets },
      uTints: { value: tints },
    },
    vertexShader: /* glsl */ `
      uniform float uFlight, uReform, uTime, uPixel, uDay;
      uniform sampler2D uMap;
      uniform vec3 uTargets[${targets.length}];
      uniform vec3 uTints[${targets.length}];
      attribute vec3 aNormal; attribute vec2 aUv; attribute vec4 aRand;
      varying vec3 vCol; varying float vA;
      ${SNOISE}${RELEASE}
      vec3 bez(vec3 a, vec3 b, vec3 c, vec3 d, float t){ float u = 1.0 - t; return u*u*u*a + 3.0*u*u*t*b + 3.0*u*t*t*c + t*t*t*d; }
      void main(){
        int bi = int(aRand.x * ${targets.length}.0);
        vec3 S = position;
        vec3 T = uTargets[bi] + vec3(0.0, 0.3, 0.0) + (aRand.yzw - 0.5) * vec3(1.1, 0.6, 1.1);   // the air above each little world
        float rel = releaseAt(S);
        float tf = clamp((uFlight - rel * 0.6) / 0.4, 0.0, 1.0);
        float tr = clamp((uReform - (1.0 - rel) * 0.6) / 0.4, 0.0, 1.0);
        float t = tf * (1.0 - tr);
        float e = t * t * (3.0 - 2.0 * t);
        // a river per block: shared arc high over the scene, a little spread so it reads as a stream
        vec3 mid = mix(vec3(0.0, 1.2, 0.0), uTargets[bi], 0.5);
        vec3 c1 = S + normalize(aNormal) * (0.25 + aRand.y * 0.35) + vec3(0.0, 1.4 + aRand.z * 0.4, 0.0);
        vec3 c2 = mid + vec3((aRand.w - 0.5) * 0.7, 3.4 + aRand.y * 0.5, (aRand.z - 0.5) * 0.7);
        vec3 p = bez(S, c1, c2, T, e);
        float swirl = sin(3.14159 * e);
        p += swirl * 0.22 * vec3(snoise(p * 0.6 + vec3(0.0, uTime * 0.15, aRand.y * 9.0)),
                                 snoise(p * 0.6 + vec3(5.2, uTime * 0.15, aRand.z * 9.0)),
                                 snoise(p * 0.6 + vec3(9.1, uTime * 0.15, aRand.w * 9.0)));
        vec3 skin = texture2D(uMap, aUv).rgb;
        float spark = step(0.9, aRand.y);                                   // one in ten burns brighter
        vCol = mix(skin * 1.4, uTints[bi] * (1.0 + 0.8 * aRand.w), smoothstep(0.05, 0.4, e)) * (1.0 + 1.6 * spark);
        vA = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.9, 1.0, t)) * (0.55 + 0.35 * sin(uTime * 3.0 + aRand.y * 40.0));
        float size = (2.6 + 3.2 * aRand.z) * (0.75 + 0.6 * swirl);
        // before the flight (and once he is whole again) a few ideas drift up off the cap like thoughts
        float amb = step(aRand.w, 0.012) * (1.0 - step(0.0001, t)) * max(1.0 - smoothstep(0.0, 0.12, uFlight), smoothstep(0.9, 1.0, uReform));
        if (amb > 0.0) {
          float ph = fract(uTime * (0.05 + 0.04 * aRand.z) + aRand.y);
          p = S + normalize(aNormal) * 0.04 + vec3(0.0, ph * 1.5, 0.0)
            + ph * 0.45 * vec3(snoise(vec3(aRand.yz * 9.0, uTime * 0.12)), 0.0, snoise(vec3(aRand.zw * 9.0, uTime * 0.12)));
          vCol = vec3(1.0, 0.78, 0.42) * 1.6;
          vA = amb * sin(3.14159 * ph) * smoothstep(0.35, 0.6, 1.0 - rel) * 0.9 * mix(1.0, smoothstep(0.12, 0.3, ph), uDay);   // by day only once they float
          size = 2.4 + 2.0 * aRand.z;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uPixel * size / -mv.z;
        if (vA < 0.002) gl_PointSize = 0.0;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDay; varying vec3 vCol; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d), core = smoothstep(0.2, 0.0, d);
        vec3 night = vCol * (a * a * 0.55 + core * 0.8) * vA;
        // additive light vanishes on a bright sky, so by day the ideas are solid colour with normal blending (scene.js)
        gl_FragColor = vec4(mix(night, min(vCol, vec3(1.5)) * 0.5, uDay), mix(1.0, clamp((a * a * 0.8 + core * 0.7) * vA * 1.6, 0.0, 1.0), uDay));
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  points.renderOrder = 2;
  return points;
}
