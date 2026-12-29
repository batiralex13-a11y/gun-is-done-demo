import * as THREE from 'three';
import { createPbrMaterial } from '../graphics/pbrTextures';

export type MapId = 'ruins' | 'depot' | 'sands';

export const MAPS: { id: MapId; name: string }[] = [
  { id: 'ruins', name: 'Ancient ruins' },
  { id: 'depot', name: 'Night depot' },
  { id: 'sands', name: 'Desert town' },
];

/** Half size of the walkable square. */
export const HALF = 20;

export interface GameMap {
  /** Background ruins and lights, always shown with the map. */
  scenery: THREE.Group;
  /** Things to hide behind; switched off in arcade mode. */
  cover: THREE.Group;
  solids: THREE.Box3[];
  sky: number;
  sun: number;
  floor: number;
}

interface Theme {
  sky: number;
  sun: number;
  floor: number;
  stone: number;
  crate: number;
  glow: number;
  cover: [number, number, number, number, number][]; // x, z, width, height, depth
}

const THEMES: Record<MapId, Theme> = {
  ruins: {
    sky: 0x3a2630, sun: 0xffb37a, floor: 0xb59c8a, stone: 0x9a8a7c, crate: 0x7a5a40, glow: 0xff6b1a,
    cover: [[-6, -4, 5, 1.6, 0.8], [6, -7, 0.8, 2.4, 5], [0, -12, 4, 3, 0.8], [-10, 6, 1.4, 4, 1.4], [10, 5, 1.4, 4, 1.4], [4, 3, 2, 1.1, 2], [-3, 10, 4, 1.4, 0.8]],
  },
  depot: {
    sky: 0x0a1020, sun: 0x8fb4ff, floor: 0x8890a0, stone: 0x596172, crate: 0x2c6c8c, glow: 0x00d4ff,
    cover: [[-7, -6, 6, 2.6, 2.4], [7, -3, 2.4, 2.6, 6], [0, -13, 8, 2.6, 2.4], [-9, 7, 2.4, 2.6, 5], [8, 9, 5, 1.3, 2], [0, 2, 2, 1.2, 2]],
  },
  sands: {
    sky: 0x8fb0cc, sun: 0xfff0cc, floor: 0xe0c08c, stone: 0xc9a66f, crate: 0x9a6b35, glow: 0xffc04a,
    cover: [[-8, -8, 4, 3.2, 4], [8, -9, 5, 2.4, 3], [0, -5, 3, 1.1, 1], [-9, 4, 1, 2, 6], [9, 3, 3, 3.2, 3], [0, 9, 5, 1.2, 0.8], [-3, -14, 1.2, 3.6, 1.2], [3, -14, 1.2, 3.6, 1.2]],
  },
};

function random(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

export function createMap(id: MapId): GameMap {
  const theme = THEMES[id];
  const rand = random(theme.sky + 7);
  const scenery = new THREE.Group();
  const cover = new THREE.Group();
  const solids: THREE.Box3[] = [];

  const stone = createPbrMaterial('concrete');
  stone.color.set(theme.stone);
  const crate = createPbrMaterial(id === 'depot' ? 'metal' : 'wood');
  crate.color.set(theme.crate);
  const glow = new THREE.MeshStandardMaterial({ color: 0, emissive: theme.glow, emissiveIntensity: 3 });

  // Ruined walls, towers and columns around the arena, all from one instanced block.
  const blocks: THREE.Matrix4[] = [];
  const block = (x: number, y: number, z: number, sx: number, sy: number, sz: number, tilt = 0) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (rand() - 0.5) * 0.15, tilt));
    blocks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)));
  };
  for (let side = 0; side < 4; side++) {
    const turn = new THREE.Matrix4().makeRotationY((side * Math.PI) / 2);
    const first = blocks.length;
    for (let x = -HALF; x < HALF; x += 2) {
      const rows = rand() < 0.15 ? 1 : 1 + Math.floor(rand() * 4); // jagged, broken top
      for (let y = 0; y < rows; y++) block(x + 1, y + 0.5, -HALF - 0.8, 1.96, 0.98, 1.4);
      if (rand() < 0.25) block(x + 1, 0.3, -HALF + 0.6 + rand(), 0.9, 0.6, 0.8, rand() - 0.5);
    }
    // Taller remains farther away: the silhouette of a lost city.
    for (let i = 0; i < 9; i++) {
      const x = -32 + i * 8 + rand() * 4;
      const z = -HALF - 7 - rand() * 12;
      const height = 4 + Math.floor(rand() * 9);
      const width = 1.5 + rand() * 2.5;
      for (let y = 0; y < height; y++) {
        if (y > height - 3 && rand() < 0.5) continue;
        block(x + (rand() - 0.5) * 0.2, y + 0.5, z, width, 0.96, width);
      }
      if (rand() < 0.4) block(x + 3, height * 0.7, z, 6, 0.7, 1, (rand() - 0.5) * 0.2);
    }
    for (let i = first; i < blocks.length; i++) blocks[i].premultiply(turn);
  }
  const ruins = new THREE.InstancedMesh(new THREE.BoxGeometry(), stone, blocks.length);
  blocks.forEach((m, i) => ruins.setMatrixAt(i, m));
  ruins.receiveShadow = true;
  scenery.add(ruins);

  for (const [x, z, w, h, d] of theme.cover) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), h > 2.5 && id !== 'depot' ? stone : crate);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    cover.add(mesh);
    solids.push(new THREE.Box3().setFromObject(mesh));
  }

  // Braziers / lamps in the corners.
  for (const [x, z] of [[-17, -17], [17, -17], [-17, 17], [17, 17]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 2.4, 8), stone);
    post.position.set(x, 1.2, z);
    const fire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35), glow);
    fire.position.set(x, 2.6, z);
    const light = new THREE.PointLight(theme.glow, 25, 14);
    light.position.set(x, 3, z);
    scenery.add(post, fire, light);
  }

  return { scenery, cover, solids, sky: theme.sky, sun: theme.sun, floor: theme.floor };
}
