import * as THREE from 'three';
import { createEmissiveMaterial, createPbrMaps, type SurfaceKind } from '../graphics/pbrTextures';

export type MaterialId = 'wood' | 'steel' | 'aluminum' | 'plastic' | 'copper';

interface MaterialDef {
  name: string;
  surface: SurfaceKind;
  tint: string;
  roughness: number;
  metalness: number;
  density: number;
}

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  wood: { name: 'Wood', surface: 'wood', tint: '#ffffff', roughness: 1, metalness: 0, density: 0.7 },
  steel: { name: 'Steel', surface: 'metal', tint: '#b9c0ca', roughness: 1, metalness: 1, density: 2.4 },
  aluminum: { name: 'Aluminum', surface: 'metal', tint: '#f2f5f8', roughness: 1.5, metalness: 1, density: 1.2 },
  plastic: { name: 'Plastic', surface: 'polymer', tint: '#ffffff', roughness: 0.8, metalness: 0, density: 0.5 },
  copper: { name: 'Copper', surface: 'metal', tint: '#ffad7a', roughness: 0.9, metalness: 1, density: 2.6 },
};

export const isMaterialId = (id: unknown): id is MaterialId => typeof id === 'string' && Object.hasOwn(MATERIALS, id);

export class MaterialManager {
  private maps = new Map<SurfaceKind, ReturnType<typeof createPbrMaps>>();
  private cache = new Map<string, THREE.MeshStandardMaterial>();
  readonly glow = createEmissiveMaterial(0x00d4ff, 3);
  readonly accent = createEmissiveMaterial(0xff6b1a, 2);

  get(id: MaterialId, color: string): THREE.MeshStandardMaterial {
    const key = `${id}|${color}`;
    let material = this.cache.get(key);
    if (material) return material;
    const def = MATERIALS[id];
    let maps = this.maps.get(def.surface);
    if (!maps) this.maps.set(def.surface, (maps = createPbrMaps(def.surface)));
    material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(def.tint).multiply(new THREE.Color(color)),
      map: maps.map,
      normalMap: maps.normalMap,
      roughnessMap: maps.ormMap,
      metalnessMap: maps.ormMap,
      roughness: def.roughness,
      metalness: def.metalness,
    });
    this.cache.set(key, material);
    return material;
  }
}
