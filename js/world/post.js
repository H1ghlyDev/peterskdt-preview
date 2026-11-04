// Post stack, kept restrained (premium reads as subtle): MSAA render target -> bloom on highlights only ->
// grade (edge chromatic aberration, vignette, lifted blacks) -> output (tone map + sRGB) -> fine animated grain.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uCA: { value: 0.0022 }, uVig: { value: 0.9 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uCA, uVig; varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * uCA * r2 * 4.0;                       // aberration grows towards the edges only
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= mix(1.0, smoothstep(0.85, 0.12, r2 * 1.6), uVig);
      col += vec3(0.004, 0.006, 0.005);                    // lifted, slightly green blacks
      gl_FragColor = vec4(col, 1.0);
    }`,
};

const GrainShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAmt: { value: 0.045 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uAmt; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float g = h(vUv * vec2(1920.0, 1080.0)) - 0.5;
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb += g * uAmt * (1.0 - l * 0.7);                 // grain sits mostly in the shadows, like film
      gl_FragColor = c;
    }`,
};

export function createPost(renderer, scene, camera, { msaa = 4, bloom = true } = {}) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: msaa });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 0.9);
  bloomPass.enabled = bloom;
  composer.addPass(bloomPass);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  const grain = new ShaderPass(GrainShader);
  composer.addPass(grain);
  return {
    composer, bloomPass, grade, grain,
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); bloomPass.resolution.set(w / 2, h / 2); },
    render(time) { grain.uniforms.uTime.value = time; composer.render(); },
  };
}
