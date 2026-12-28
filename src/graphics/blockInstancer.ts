import * as THREE from 'three';

interface Pool {
  mesh: THREE.InstancedMesh;
  keys: string[];
}

/** One InstancedMesh per block type: thousands of blocks, one draw call per type. */
export class BlockInstancer {
  readonly group = new THREE.Group();
  private pools = new Map<string, Pool>();
  private index = new Map<string, { type: string; id: number }>();
  private matrix = new THREE.Matrix4();

  constructor(
    private geometry: THREE.BufferGeometry,
    private materials: Record<string, THREE.Material>,
  ) {}

  static key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  set(type: string, position: THREE.Vector3, key = BlockInstancer.key(position.x, position.y, position.z)): void {
    this.remove(key);
    const pool = this.pool(type);
    const id = pool.keys.length;
    pool.keys.push(key);
    pool.mesh.setMatrixAt(id, this.matrix.makeTranslation(position));
    this.index.set(key, { type, id });
    this.touch(pool);
  }

  remove(key: string): boolean {
    const entry = this.index.get(key);
    if (!entry) return false;
    const pool = this.pools.get(entry.type)!;
    const lastKey = pool.keys.pop()!;
    if (lastKey !== key) {
      // Move the last instance into the freed slot.
      pool.mesh.getMatrixAt(pool.keys.length, this.matrix);
      pool.mesh.setMatrixAt(entry.id, this.matrix);
      pool.keys[entry.id] = lastKey;
      this.index.set(lastKey, { type: entry.type, id: entry.id });
    }
    this.index.delete(key);
    this.touch(pool);
    return true;
  }

  /** Turns a Raycaster hit on this.group back into a block key. */
  keyFromHit(hit: THREE.Intersection): string | undefined {
    if (hit.instanceId === undefined) return undefined;
    for (const pool of this.pools.values()) {
      if (pool.mesh === hit.object) return pool.keys[hit.instanceId];
    }
    return undefined;
  }

  clear(): void {
    this.index.clear();
    for (const pool of this.pools.values()) {
      pool.keys.length = 0;
      this.touch(pool);
    }
  }

  private touch(pool: Pool): void {
    pool.mesh.count = pool.keys.length;
    pool.mesh.instanceMatrix.needsUpdate = true;
    // Recomputed lazily by three.js for culling and raycasting.
    pool.mesh.boundingSphere = null;
    pool.mesh.boundingBox = null;
  }

  private pool(type: string): Pool {
    let pool = this.pools.get(type);
    if (pool && pool.keys.length < pool.mesh.instanceMatrix.count) return pool;

    const material = this.materials[type];
    if (!material) throw new Error(`Unknown block type: ${type}`);
    const capacity = pool ? pool.mesh.instanceMatrix.count * 2 : 256;
    const mesh = new THREE.InstancedMesh(this.geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.count = 0;

    if (pool) {
      mesh.instanceMatrix.array.set(pool.mesh.instanceMatrix.array);
      mesh.count = pool.mesh.count;
      this.group.remove(pool.mesh);
      pool.mesh.dispose();
      pool.mesh = mesh;
    } else {
      pool = { mesh, keys: [] };
      this.pools.set(type, pool);
    }
    this.group.add(mesh);
    return pool;
  }
}
