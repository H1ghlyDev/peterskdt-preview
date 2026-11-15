// The space everything floats in: a graded sky dome instead of flat black, a dark polished floor that fades
// into fog, slow dust motes catching the light, and a soft shaft of light that falls on the world in focus.
import * as THREE from 'three';
import { SNOISE } from './glsl.js';

export const FOG = new THREE.Color(0x060908);

export function createAtmosphere({ U, dust = 2200 }) {
  const group = new THREE.Group();

  // sky dome: near-black with a faint bottle-green glow low on the horizon, very slow drift
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uDay: U.uDay },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uDay; varying vec3 vD;
      ${SNOISE}
      void main(){
        float h = vD.y;
        vec3 col = mix(vec3(0.016, 0.03, 0.026), vec3(0.004, 0.006, 0.006), smoothstep(-0.05, 0.6, h));
        col += vec3(0.02, 0.06, 0.05) * (1.0 - smoothstep(0.0, 0.35, abs(h - 0.04))) * (0.6 + 0.4 * snoise(vD * 2.0 + uTime * 0.02));
        // daylight: a pale, slightly minty sky, brightest at the horizon
        vec3 day = mix(vec3(1.5, 1.62, 1.5), vec3(0.8, 1.14, 1.08), smoothstep(-0.02, 0.62, h));
        day = mix(day, vec3(1.22, 1.3, 1.16), smoothstep(-0.02, -0.4, h));
        col = mix(col, day * (0.985 + 0.03 * snoise(vD * 2.0 + uTime * 0.02)), uDay);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  sky.renderOrder = -1;
  group.add(sky);

  // floor: dark, slightly glossy, fading out radially
  const floor = new THREE.Mesh(new THREE.CircleGeometry(26, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x050706, roughness: 0.7, metalness: 0.2, envMapIntensity: 0.4, transparent: true }));
  floor.material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vF;\n${SNOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= 0.85 + 0.15 * snoise(vF * 0.8);
  diffuseColor.a = 1.0 - smoothstep(9.0, 24.0, length(vF.xz));`);
  };
  floor.position.y = -3.9;
  floor.renderOrder = 0;
  group.add(floor);

  // dust motes drifting through the whole space
  const n = dust, P = new Float32Array(n * 3), R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 11;
    P[i * 3] = Math.cos(a) * r; P[i * 3 + 1] = -3.5 + Math.random() * 9; P[i * 3 + 2] = Math.sin(a) * r;
    R[i] = Math.random();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(P, 3));
  dg.setAttribute('aR', new THREE.BufferAttribute(R, 1));
  const motes = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uPixel: U.uPixel, uDay: U.uDay },
    vertexShader: /* glsl */ `
      uniform float uTime, uPixel; attribute float aR; varying float vA;
      ${SNOISE}
      void main(){
        vec3 p = position;
        p.x += snoise(vec3(p.xz * 0.15, uTime * 0.05 + aR * 10.0)) * 0.8;
        p.y += mod(uTime * (0.03 + aR * 0.05) + aR * 9.0, 9.0) - 4.5 + snoise(p * 0.2 + uTime * 0.04) * 0.4;
        p.z += snoise(vec3(p.zx * 0.15, uTime * 0.05 + aR * 20.0)) * 0.8;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uPixel * (2.0 + 3.0 * aR) / -mv.z;
        vA = (0.15 + 0.35 * aR) * smoothstep(0.5, 3.0, -mv.z) * (1.0 - smoothstep(10.0, 22.0, -mv.z));
      }`,
    fragmentShader: 'uniform float uDay; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5), a = smoothstep(0.5, 0.0, d) * vA; gl_FragColor = vec4(mix(vec3(1.0, 0.95, 0.85) * a, vec3(0.42, 0.36, 0.2), uDay), mix(1.0, a * 0.8, uDay)); }',   // by day: pollen, with normal blending (scene.js)
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  motes.frustumCulled = false;
  group.add(motes);

  // a soft shaft of light from above, moved onto the world in focus by scene.js (never onto Peter)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.6, 9, 48, 1, true), new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uI: { value: 1 } },
    vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uI; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      ${SNOISE}
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
        float h = smoothstep(-4.5, 1.5, vP.y) * (1.0 - smoothstep(2.5, 4.5, vP.y));
        float n = 0.75 + 0.25 * snoise(vec3(vP.x * 0.6, vP.y * 0.2 - uTime * 0.1, vP.z * 0.6));
        gl_FragColor = vec4(vec3(1.0, 0.9, 0.72) * edge * h * n * 0.05 * uI, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  shaft.position.set(0.4, 1.0, 0.2);
  shaft.rotation.z = -0.12;
  shaft.scale.setScalar(0.75);
  group.add(shaft);

  return { group, sky, floor, motes, shaft };
}
