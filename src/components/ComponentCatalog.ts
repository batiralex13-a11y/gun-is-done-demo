import type { MaterialId } from '../materials/MaterialManager';

export type PartType =
  | 'woodBlock' | 'metalBlock' | 'barrel' | 'handle'
  | 'plate' | 'connector' | 'mechanical' | 'energy';

export interface PartDef {
  id: PartType;
  name: string;
  /** Footprint in grid cells (x = forward, y = up, z = side). */
  size: [number, number, number];
  material: MaterialId;
  /** Abstract game stats. */
  power: number;
  fireRate: number;
  accuracy: number;
  stability: number;
}

export const CATALOG: PartDef[] = [
  { id: 'woodBlock', name: 'Wooden Block', size: [2, 2, 2], material: 'wood', power: 0, fireRate: 0, accuracy: 0, stability: 4 },
  { id: 'metalBlock', name: 'Metal Block', size: [2, 2, 2], material: 'steel', power: 1, fireRate: 0, accuracy: 0, stability: 6 },
  { id: 'barrel', name: 'Metal Barrel', size: [6, 2, 2], material: 'steel', power: 4, fireRate: 0, accuracy: 18, stability: 0 },
  { id: 'handle', name: 'Wooden Handle', size: [2, 4, 2], material: 'wood', power: 0, fireRate: 0, accuracy: 6, stability: 14 },
  { id: 'plate', name: 'Metal Plate', size: [4, 1, 2], material: 'aluminum', power: 0, fireRate: 0, accuracy: 2, stability: 5 },
  { id: 'connector', name: 'Plastic Connector', size: [2, 1, 2], material: 'plastic', power: 0, fireRate: 1, accuracy: 0, stability: 3 },
  { id: 'mechanical', name: 'Mechanical Module', size: [4, 3, 2], material: 'aluminum', power: 2, fireRate: 3, accuracy: 0, stability: 4 },
  { id: 'energy', name: 'Energy Module', size: [3, 2, 2], material: 'copper', power: 14, fireRate: 1, accuracy: 0, stability: 0 },
];

export const partDef = (id: PartType): PartDef => CATALOG.find((p) => p.id === id)!;
export const isPartType = (id: unknown): id is PartType => CATALOG.some((p) => p.id === id);
