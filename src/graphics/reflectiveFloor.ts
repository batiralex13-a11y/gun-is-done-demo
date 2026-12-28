import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createPbrMaterial } from './pbrTextures';

const shader = {
  name: 'SoftReflectionShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    opacity: { value: 0.45 },
    blur: { value: 0.004 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float opacity;
    uniform float blur;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vec2 uv = vUv.xy / vUv.w;
      vec3 sum = texture2D(tDiffuse, uv).rgb * 0.2;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398;
        sum += texture2D(tDiffuse, uv + vec2(cos(a), sin(a)) * blur).rgb * 0.1;
      }
      // Stronger reflection at grazing angles (Fresnel).
      vec3 view = normalize(cameraPosition - vWorld);
      float fresnel = pow(1.0 - clamp(view.y, 0.0, 1.0), 3.0);
      gl_FragColor = vec4(sum * color, opacity * mix(0.45, 1.0, fresnel));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** PBR concrete floor with a planar mirror blended on top. */
export function createReflectiveFloor(size = 40, resolution = 1024): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(size, size);

  const material = createPbrMaterial('concrete');
  for (const map of [material.map, material.normalMap, material.roughnessMap]) map!.repeat.set(size / 4, size / 4);
  const base = new THREE.Mesh(geometry, material);
  base.receiveShadow = true;

  const mirror = new Reflector(geometry, {
    textureWidth: resolution,
    textureHeight: resolution,
    color: 0xb8c0cc,
    clipBias: 0.003,
    shader,
  });
  const overlay = mirror.material as THREE.ShaderMaterial;
  overlay.transparent = true;
  overlay.depthWrite = false;
  mirror.position.z = 0.002;

  mirror.userData.mirror = true;
  group.add(base, mirror);
  group.rotation.x = -Math.PI / 2;
  return group;
}
