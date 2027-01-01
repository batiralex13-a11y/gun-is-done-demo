import * as THREE from 'three';
import { isPartType, partDef, type PartType } from '../components/ComponentCatalog';
import { CELL } from '../components/ComponentFactory';
import { isMaterialId, MATERIALS, type MaterialId } from '../materials/MaterialManager';
import { dims, inBounds, overlaps, toEuler, touches, type Vec3 } from './GridSystem';

export interface PlacedPart {
  id: number;
  type: PartType;
  material: MaterialId;
  color: string;
  pos: Vec3;
  rot: Vec3;
}

const MELEE: PartType[] = ['knifeBlade', 'machete', 'axeHead', 'chainsaw'];

export interface Stats {
  parts: number;
  weight: number;
  power: number;
  fireRate: number;
  accuracy: number;
  stability: number;
  pieces: number;
  hasBarrel: boolean;
  /** Summed power of the melee parts (knife, machete, axe, chainsaw). */
  melee: number;
  hasChainsaw: boolean;
  /** Rounds per magazine: 0 when there is no working magazine. */
  magazineSize: number;
  electricMissingGenerator: boolean;
  /** Number of fuel tanks in the build. */
  fuel: number;
}

/** The construction model: no rendering here, so it is easy to test. */
export class Builder {
  parts: PlacedPart[] = [];
  onChange: () => void = () => {};
  private nextId = 1;
  private past: string[] = [];
  private future: string[] = [];

  canPlace(type: PartType, pos: Vec3, rot: Vec3, ignoreId?: number): boolean {
    const size = dims(type, rot);
    return (
      inBounds(pos, size) &&
      !this.parts.some((p) => p.id !== ignoreId && overlaps(pos, size, p.pos, dims(p.type, p.rot)))
    );
  }

  add(part: Omit<PlacedPart, 'id'>): PlacedPart | null {
    if (!this.canPlace(part.type, part.pos, part.rot)) return null;
    this.snapshot();
    const placed = { ...part, id: this.nextId++ };
    this.parts.push(placed);
    this.onChange();
    return placed;
  }

  update(id: number, patch: Partial<Omit<PlacedPart, 'id' | 'type'>>): boolean {
    const part = this.get(id);
    if (!part) return false;
    const next = { ...part, ...patch };
    if ((patch.pos || patch.rot) && !this.canPlace(next.type, next.pos, next.rot, id)) return false;
    this.snapshot();
    Object.assign(part, patch);
    this.onChange();
    return true;
  }

  remove(id: number): void {
    if (!this.get(id)) return;
    this.snapshot();
    this.parts = this.parts.filter((p) => p.id !== id);
    this.onChange();
  }

  clear(): void {
    this.snapshot();
    this.parts = [];
    this.onChange();
  }

  get(id: number): PlacedPart | undefined {
    return this.parts.find((p) => p.id === id);
  }

  undo(): void {
    this.step(this.past, this.future);
  }

  redo(): void {
    this.step(this.future, this.past);
  }

  serialize(): string {
    return JSON.stringify({ version: 1, parts: this.parts });
  }

  /** Loads JSON, skipping anything invalid. Throws if it is not a construction at all. */
  load(json: string, keepHistory = true): void {
    const data = JSON.parse(json) as { parts?: unknown };
    if (!Array.isArray(data?.parts)) throw new Error('Not a Gun Is Done construction');
    if (keepHistory) this.snapshot();
    this.apply(data.parts);
    this.onChange();
  }

  matrixOf(p: Pick<PlacedPart, 'type' | 'pos' | 'rot'>): THREE.Matrix4 {
    const size = dims(p.type, p.rot);
    const center = new THREE.Vector3(...p.pos).add(new THREE.Vector3(...size).multiplyScalar(0.5)).multiplyScalar(CELL);
    return new THREE.Matrix4().makeRotationFromEuler(toEuler(p.rot)).setPosition(center);
  }

  boxOf(p: PlacedPart): THREE.Box3 {
    const size = dims(p.type, p.rot);
    const min = new THREE.Vector3(...p.pos).multiplyScalar(CELL);
    return new THREE.Box3(min, new THREE.Vector3(...size).multiplyScalar(CELL).add(min));
  }

  stats(): Stats {
    const s: Stats = { parts: this.parts.length, weight: 0, power: 10, fireRate: 2, accuracy: 30, stability: 10, pieces: 0, hasBarrel: false, melee: 0, hasChainsaw: false, fuel: 0, magazineSize: 0, electricMissingGenerator: false };
    let hasMag = false, hasElectric = false, hasGenerator = false;
    for (const p of this.parts) {
      const d = partDef(p.type);
      s.weight += d.size[0] * d.size[1] * d.size[2] * 0.05 * MATERIALS[p.material].density;
      s.power += d.power;
      s.fireRate += d.fireRate * 0.5;
      s.accuracy += d.accuracy;
      s.stability += d.stability;
      if (p.type === 'barrel') s.hasBarrel = true;
      if (MELEE.includes(p.type)) s.melee += d.power;
      if (p.type === 'chainsaw') s.hasChainsaw = true;
      if (p.type === 'fuelTank') s.fuel++;
      if (p.type === 'magazine') hasMag = true;
      if (p.type === 'electricMagazine') hasElectric = true;
      if (p.type === 'miniGenerator') hasGenerator = true;
    }
    // An electric magazine feeds only from a mini generator; without one the weapon cannot load it.
    if (hasElectric && hasGenerator) s.magazineSize = 30;
    else if (hasMag) s.magazineSize = 12;
    s.electricMissingGenerator = hasElectric && !hasGenerator;
    const clamp = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)) * 10) / 10;
    s.weight = clamp(s.weight, 999);
    s.power = clamp(s.power, 100);
    s.fireRate = clamp(s.fireRate - s.weight * 0.03, 12) || 1;
    s.stability = clamp(s.stability + s.weight, 100);
    s.accuracy = clamp(s.accuracy + s.stability * 0.2, 100);
    s.pieces = this.countPieces();
    return s;
  }

  private countPieces(): number {
    const left = new Set(this.parts);
    let pieces = 0;
    for (const start of left) {
      pieces++;
      left.delete(start);
      const queue = [start];
      for (const a of queue) {
        for (const b of left) {
          if (touches(a.pos, dims(a.type, a.rot), b.pos, dims(b.type, b.rot))) {
            left.delete(b);
            queue.push(b);
          }
        }
      }
    }
    return pieces;
  }

  private apply(raw: unknown[]): void {
    this.parts = [];
    const vec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(Number.isInteger);
    for (const item of raw.slice(0, 500)) {
      const p = item as Partial<PlacedPart> | null;
      if (!p || !isPartType(p.type) || !isMaterialId(p.material) || !vec(p.pos) || !vec(p.rot)) continue;
      if (!/^#[0-9a-f]{6}$/i.test(p.color ?? '') || !this.canPlace(p.type, p.pos, p.rot)) continue;
      this.parts.push({ id: this.nextId++, type: p.type, material: p.material, color: p.color!, pos: p.pos, rot: p.rot });
    }
  }

  private snapshot(): void {
    this.past.push(this.serialize());
    if (this.past.length > 100) this.past.shift();
    this.future = [];
  }

  private step(from: string[], to: string[]): void {
    const json = from.pop();
    if (!json) return;
    to.push(this.serialize());
    this.apply((JSON.parse(json) as { parts: unknown[] }).parts);
    this.onChange();
  }
}
