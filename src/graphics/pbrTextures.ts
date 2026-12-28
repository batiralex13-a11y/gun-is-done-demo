import * as THREE from 'three';

/** Procedural, seamlessly tiling PBR maps: no image files needed. */
export type SurfaceKind = 'metal' | 'polymer' | 'wood' | 'concrete';

export interface PbrMaps {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  /** G = roughness, B = metalness (the channels three.js reads). */
  ormMap: THREE.DataTexture;
}

interface Preset {
  color: [number, number, number];
  variation: number;
  roughness: number;
  metalness: number;
  bump: number;
  stretch: [number, number];
}

const PRESETS: Record<SurfaceKind, Preset> = {
  metal: { color: [190, 196, 205], variation: 0.18, roughness: 0.32, metalness: 1, bump: 0.6, stretch: [1, 12] },
  polymer: { color: [42, 45, 50], variation: 0.1, roughness: 0.62, metalness: 0, bump: 1.4, stretch: [4, 4] },
  wood: { color: [132, 82, 44], variation: 0.55, roughness: 0.55, metalness: 0, bump: 1.0, stretch: [1, 10] },
  concrete: { color: [96, 98, 102], variation: 0.18, roughness: 0.8, metalness: 0, bump: 0.8, stretch: [2, 2] },
};

function hash(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Value noise that wraps every px/py cells, so the texture tiles. */
function noise(x: number, y: number, px: number, py: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = THREE.MathUtils.smoothstep(x - xi, 0, 1);
  const v = THREE.MathUtils.smoothstep(y - yi, 0, 1);
  const x0 = xi % px;
  const x1 = (xi + 1) % px;
  const y0 = yi % py;
  const y1 = (yi + 1) % py;
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(x0, y0), hash(x1, y0), u),
    THREE.MathUtils.lerp(hash(x0, y1), hash(x1, y1), u),
    v,
  );
}

function texture(data: Uint8Array, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function createPbrMaps(kind: SurfaceKind, size = 256): PbrMaps {
  const p = PRESETS[kind];
  const height = new Float32Array(size * size);
  const [sx, sy] = p.stretch;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      let amp = 0.5;
      for (let o = 0; o < 4; o++) {
        const px = 4 * sx * (1 << o);
        const py = 4 * sy * (1 << o);
        sum += amp * noise((x / size) * px, (y / size) * py, px, py);
        amp *= 0.5;
      }
      height[y * size + x] = sum / 0.9375;
    }
  }

  const albedo = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  const n = new THREE.Vector3();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const h = at(x, y);
      const shade = 1 + (h - 0.5) * p.variation * 2;
      for (let c = 0; c < 3; c++) albedo[i + c] = THREE.MathUtils.clamp(p.color[c] * shade, 0, 255);
      albedo[i + 3] = 255;

      n.set((at(x - 1, y) - at(x + 1, y)) * p.bump * 4, (at(x, y - 1) - at(x, y + 1)) * p.bump * 4, 1).normalize();
      normal[i] = (n.x * 0.5 + 0.5) * 255;
      normal[i + 1] = (n.y * 0.5 + 0.5) * 255;
      normal[i + 2] = (n.z * 0.5 + 0.5) * 255;
      normal[i + 3] = 255;

      orm[i] = 255;
      orm[i + 1] = THREE.MathUtils.clamp((p.roughness + (0.5 - h) * 0.35) * 255, 0, 255);
      orm[i + 2] = p.metalness * 255;
      orm[i + 3] = 255;
    }
  }

  return { map: texture(albedo, size, true), normalMap: texture(normal, size, false), ormMap: texture(orm, size, false) };
}

export function createPbrMaterial(kind: SurfaceKind): THREE.MeshStandardMaterial {
  const maps = createPbrMaps(kind);
  return new THREE.MeshStandardMaterial({
    map: maps.map,
    normalMap: maps.normalMap,
    roughnessMap: maps.ormMap,
    metalnessMap: maps.ormMap,
    roughness: 1,
    metalness: 1,
  });
}

/** Glowing material. Intensity above 1 is what bloom picks up. */
export function createEmissiveMaterial(color: THREE.ColorRepresentation, intensity = 4): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity });
}
