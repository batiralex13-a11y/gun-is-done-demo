import * as THREE from 'three';

export interface VolumetricLight {
  group: THREE.Group;
  light: THREE.SpotLight;
  update(time: number): void;
}

/** SpotLight plus an additive cone that looks like a beam in dusty air (cheap, no ray marching). */
export function createVolumetricLight(
  color: THREE.ColorRepresentation,
  height = 7,
  radius = 2.2,
  strength = 0.22,
): VolumetricLight {
  const group = new THREE.Group();
  const geometry = new THREE.CylinderGeometry(0.15, radius, height, 48, 1, true);
  geometry.translate(0, -height / 2, 0);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(color) },
      strength: { value: strength },
      height: { value: height },
      time: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vView;
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float strength;
      uniform float height;
      uniform float time;
      varying vec3 vNormalView;
      varying vec3 vView;
      varying vec3 vLocal;
      void main() {
        float edge = pow(abs(dot(normalize(vNormalView), normalize(vView))), 2.0);
        float depth = clamp(-vLocal.y / height, 0.0, 1.0);
        float falloff = pow(1.0 - depth, 1.4);
        float dust = 0.85 + 0.15 * sin(vLocal.x * 4.0 + time * 0.7) * sin(vLocal.y * 3.0 - time) * sin(vLocal.z * 5.0);
        gl_FragColor = vec4(color * strength * edge * falloff * dust, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cone = new THREE.Mesh(geometry, material);
  cone.userData.beam = true;

  const light = new THREE.SpotLight(color, height * height * 2, height * 2, Math.atan(radius / height), 0.6, 2);
  light.target.position.set(0, -height, 0);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.bias = -0.0005;

  group.add(cone, light, light.target);
  return { group, light, update: (time) => void (material.uniforms.time.value = time) };
}
