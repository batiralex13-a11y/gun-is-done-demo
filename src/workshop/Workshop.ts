import * as THREE from 'three';
import { partDef, type PartType } from '../components/ComponentCatalog';
import { CELL, type ComponentFactory } from '../components/ComponentFactory';
import { BlockInstancer } from '../graphics/blockInstancer';
import { createPbrMaterial } from '../graphics/pbrTextures';
import { createReflectiveFloor } from '../graphics/reflectiveFloor';
import { createVolumetricLight } from '../graphics/volumetricLight';
import type { MaterialId } from '../materials/MaterialManager';
import { Builder } from './Builder';
import { BOUNDS, type Vec3 } from './GridSystem';
import { PlacementSystem } from './PlacementSystem';
import { SelectionSystem } from './SelectionSystem';

export const BENCH_Y = 1;

export class Workshop {
  readonly scene = new THREE.Scene();
  readonly builder = new Builder();
  readonly placement: PlacementSystem;
  readonly selection = new SelectionSystem(this.builder);
  readonly instancer: BlockInstancer;
  readonly grid: THREE.GridHelper;
  readonly floor = createReflectiveFloor(40, 1024);
  readonly beams = [createVolumetricLight(0xffb070, 6, 2, 0.14), createVolumetricLight(0x70c8ff, 6, 2, 0.14)];
  brush: { material: MaterialId | null; color: string } = { material: null, color: '#ffffff' };
  onUpdate: () => void = () => {};
  private assembly = new THREE.Group();

  constructor(factory: ComponentFactory) {
    this.scene.background = new THREE.Color(0x0b0e13);
    this.scene.fog = new THREE.Fog(0x0b0e13, 16, 40);
    this.placement = new PlacementSystem(this.builder, factory);
    this.instancer = new BlockInstancer(factory.source);

    this.scene.add(this.floor, this.createBench(), this.createRoom(), new THREE.HemisphereLight(0xaac4e0, 0x202020, 0.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(4, 8, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    this.scene.add(sun);
    this.beams[0].group.position.set(-3.5, 6.5, -1.5);
    this.beams[1].group.position.set(3.5, 6.5, -1.5);
    for (const b of this.beams) {
      b.light.castShadow = false;
      this.scene.add(b.group);
    }

    this.grid = new THREE.GridHelper(32 * CELL, 32, 0x00d4ff, 0x3a4250);
    this.grid.scale.z = 0.5;
    this.grid.position.y = 0.003;
    this.assembly.position.y = BENCH_Y;
    const front = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(2.4, 0.02, 1.7), 1.2, 0xff6b1a, 0.35, 0.22);
    this.assembly.add(front, this.grid, this.instancer.group, this.placement.ghost, this.selection.outline);
    this.scene.add(this.assembly);

    this.builder.onChange = () => this.refresh();
  }

  refresh(): void {
    this.instancer.rebuild(
      this.builder.parts
        .filter((p) => p.id !== this.placement.moving)
        .map((p) => ({ type: `${p.type}|${p.material}|${p.color}`, matrix: this.builder.matrixOf(p) })),
    );
    this.selection.refresh();
    this.onUpdate();
  }

  private localRay(ray: THREE.Ray): THREE.Ray {
    const local = ray.clone();
    local.origin.y -= BENCH_Y;
    return local;
  }

  hover(ray: THREE.Ray): void {
    this.placement.update(this.localRay(ray));
  }

  click(ray: THREE.Ray): void {
    const p = this.placement;
    if (!p.type) {
      this.selection.select(this.selection.pick(this.localRay(ray)));
      this.onUpdate();
      return;
    }
    p.update(this.localRay(ray));
    if (!p.pos || !p.valid) return;
    if (p.moving !== undefined) {
      const id = p.moving;
      const patch = { pos: p.pos, rot: p.rot };
      p.stop();
      this.builder.update(id, patch);
      this.selection.select(id);
      this.onUpdate();
    } else {
      this.builder.add({
        type: p.type,
        material: this.brush.material ?? partDef(p.type).material,
        color: this.brush.color,
        pos: p.pos,
        rot: [...p.rot],
      });
      p.update(this.localRay(ray));
    }
  }

  choose(type: PartType): void {
    this.cancel();
    this.selection.select(null);
    this.placement.start(type);
    this.onUpdate();
  }

  cancel(): void {
    const wasMoving = this.placement.moving !== undefined;
    this.placement.stop();
    if (wasMoving) this.refresh();
    else this.onUpdate();
  }

  startMove(): void {
    const part = this.selected();
    if (!part) return;
    this.placement.start(part.type, part.id, part.rot);
    this.refresh();
  }

  /** axis 1 = turn around vertical, 2 = tilt forward/up. */
  rotate(axis: 1 | 2): void {
    const turn = (r: Vec3): Vec3 => r.map((v, i) => (i === axis ? (v + 1) % 4 : v)) as Vec3;
    if (this.placement.type) {
      this.placement.rot = turn(this.placement.rot);
      return;
    }
    const part = this.selected();
    if (part) this.builder.update(part.id, { rot: turn(part.rot) });
  }

  nudge(dx: number, dy: number, dz: number): void {
    const part = this.selected();
    if (!part) return;
    const pos: Vec3 = [part.pos[0] + dx, part.pos[1] + dy, part.pos[2] + dz];
    if (pos[1] >= BOUNDS.min[1]) this.builder.update(part.id, { pos });
  }

  remove(): void {
    if (this.selection.selected !== null && !this.placement.type) this.builder.remove(this.selection.selected);
  }

  paint(material: MaterialId | null, color: string): void {
    this.brush = { material, color };
    const part = this.selected();
    if (part && !this.placement.type) {
      this.builder.update(part.id, { material: material ?? partDef(part.type).material, color });
    }
  }

  selected() {
    return this.selection.selected === null ? undefined : this.builder.get(this.selection.selected);
  }

  update(time: number): void {
    for (const b of this.beams) b.update(time);
  }

  private createBench(): THREE.Group {
    const bench = new THREE.Group();
    const steel = createPbrMaterial('metal');
    steel.color.set(0x59606b);
    const top = new THREE.Mesh(new THREE.BoxGeometry(9, 0.2, 4.6), createPbrMaterial('polymer'));
    top.position.y = BENCH_Y - 0.1;
    bench.add(top);
    for (const x of [-4.2, 4.2]) {
      for (const z of [-2, 2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, BENCH_Y - 0.2, 0.2), steel);
        leg.position.set(x, (BENCH_Y - 0.2) / 2, z);
        bench.add(leg);
      }
    }
    const trim = new THREE.Mesh(new THREE.BoxGeometry(9, 0.04, 0.02), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xff6b1a, emissiveIntensity: 2 }));
    trim.position.set(0, BENCH_Y - 0.1, 2.31);
    bench.add(trim);
    bench.traverse((o) => (o.castShadow = o.receiveShadow = true));
    return bench;
  }

  private createRoom(): THREE.Group {
    const room = new THREE.Group();
    const wall = createPbrMaterial('metal');
    wall.color.set(0x2a2f37);
    const glow = new THREE.MeshStandardMaterial({ color: 0, emissive: 0x00d4ff, emissiveIntensity: 1.6 });
    for (let x = -10; x <= 10; x += 2.5) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.4, 6, 0.2), wall);
      panel.position.set(x, 3, -7);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.5, 0.05), glow);
      lamp.position.set(x + 1.25, 3, -6.85);
      room.add(panel, lamp);
    }
    return room;
  }
}
