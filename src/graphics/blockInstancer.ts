import * as THREE from 'three';

export interface InstanceSource {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
}

/** One InstancedMesh per part look: many parts, few draw calls. */
export class BlockInstancer {
  readonly group = new THREE.Group();
  private pools = new Map<string, THREE.InstancedMesh>();

  constructor(private source: (type: string) => InstanceSource) {}

  /** Replaces the whole content. Cheap enough to call after every edit. */
  rebuild(items: { type: string; matrix: THREE.Matrix4 }[]): void {
    const byType = new Map<string, THREE.Matrix4[]>();
    for (const item of items) {
      const list = byType.get(item.type);
      if (list) list.push(item.matrix);
      else byType.set(item.type, [item.matrix]);
    }
    for (const [type, mesh] of this.pools) {
      if ((byType.get(type)?.length ?? 0) > mesh.instanceMatrix.count || !byType.has(type)) {
        this.group.remove(mesh);
        mesh.dispose();
        this.pools.delete(type);
      }
    }
    for (const [type, matrices] of byType) {
      let mesh = this.pools.get(type);
      if (!mesh) {
        const { geometry, material } = this.source(type);
        mesh = new THREE.InstancedMesh(geometry, material, Math.max(16, matrices.length * 2));
        mesh.castShadow = mesh.receiveShadow = true;
        this.pools.set(type, mesh);
        this.group.add(mesh);
      }
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.count = matrices.length;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
      mesh.boundingBox = null;
    }
  }
}
