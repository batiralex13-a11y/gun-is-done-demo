import type { MaterialId } from '../materials/MaterialManager';

export type PartType =
  | 'woodBlock' | 'metalBlock' | 'barrel' | 'handle'
  | 'plate' | 'connector' | 'mechanical' | 'energy'
  | 'knifeBlade' | 'machete' | 'axeHead' | 'chainsaw' | 'fuelTank'
  | 'magazine' | 'electricMagazine' | 'miniGenerator';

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
  // Cold weapons: melee parts that can be bolted onto a build like any other piece.
  { id: 'knifeBlade', name: 'Knife Blade', size: [4, 2, 2], material: 'steel', power: 3, fireRate: 0, accuracy: 4, stability: 2 },
  { id: 'machete', name: 'Machete', size: [6, 2, 2], material: 'steel', power: 6, fireRate: 0, accuracy: 2, stability: 3 },
  { id: 'axeHead', name: 'Axe Head', size: [3, 3, 2], material: 'steel', power: 8, fireRate: 0, accuracy: 0, stability: 6 },
  // Chainsaw attachment: heavy melee part that needs a fuel tank in the build to run.
  { id: 'chainsaw', name: 'Chainsaw', size: [8, 3, 2], material: 'steel', power: 10, fireRate: 0, accuracy: 0, stability: 0 },
  // Fuel block: holds the charge for a chainsaw.
  { id: 'fuelTank', name: 'Fuel Tank', size: [2, 2, 2], material: 'plastic', power: 0, fireRate: 0, accuracy: 0, stability: 2 },
  // Magazines: a plain one holds 12 rounds; an electric one holds 30 but only feeds from a mini generator.
  { id: 'magazine', name: 'Magazine', size: [2, 3, 2], material: 'steel', power: 0, fireRate: 0, accuracy: 0, stability: 1 },
  { id: 'electricMagazine', name: 'Electric Magazine', size: [2, 3, 2], material: 'copper', power: 0, fireRate: 0, accuracy: 0, stability: 1 },
  { id: 'miniGenerator', name: 'Mini Generator', size: [2, 2, 2], material: 'copper', power: 0, fireRate: 0, accuracy: 0, stability: 2 },
];

export const partDef = (id: PartType): PartDef => CATALOG.find((p) => p.id === id)!;
export const isPartType = (id: unknown): id is PartType => CATALOG.some((p) => p.id === id);
