import * as THREE from 'three';
import { BlockInstancer } from '../graphics/blockInstancer';
import type { ComponentFactory } from '../components/ComponentFactory';
import type { Builder } from '../workshop/Builder';
import { toEuler } from '../workshop/GridSystem';

const REST = new THREE.Vector3(0.24, -0.24, -0.55);

/** The player's own construction and hands as seen in first person. Child of the camera. */
export class Viewmodel {
  readonly group = new THREE.Group();
  readonly muzzle = new THREE.Object3D();
  private weapon = new THREE.Group();
  private instancer: BlockInstancer;
  private hands = [new THREE.Group(), new THREE.Group()];
  private flash = new THREE.PointLight(0x00d4ff, 0, 5);
  private kick = 0;
  private bob = 0;

  constructor(factory: ComponentFactory) {
    this.instancer = new BlockInstancer(factory.source);
    const glove = new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.8 });
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x2f4a66, roughness: 0.9 });
    this.hands.forEach((hand, i) => {
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.075, 0.085), glove);
      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.34), sleeve);
      forearm.position.set(0, -0.03, 0.22);
      hand.add(palm, forearm);
      hand.rotation.set(0.35, i ? -0.6 : 0.3, 0);
    });
    this.muzzle.add(this.flash);
    this.weapon.add(this.instancer.group, this.muzzle);
    this.group.add(this.weapon, ...this.hands);
    this.group.position.copy(REST);
  }

  prepare(builder: Builder): void {
    this.instancer.rebuild(builder.parts.map((p) => ({ type: `${p.type}|${p.material}|${p.color}`, matrix: builder.matrixOf(p) })));
    const bounds = builder.parts.reduce((box, p) => box.union(builder.boxOf(p)), new THREE.Box3());
    const center = bounds.getCenter(new THREE.Vector3());

    // Turn the foremost barrel to point forward, however it was built.
    const front = builder.parts
      .filter((p) => p.type === 'barrel')
      .map((p) => {
        const axis = new THREE.Vector3(1, 0, 0).applyEuler(toEuler(p.rot)).round();
        const box = builder.boxOf(p);
        const tip = box.getCenter(new THREE.Vector3()).addScaledVector(axis, Math.abs(box.getSize(new THREE.Vector3()).dot(axis)) / 2);
        return { axis, tip };
      })
      .sort((a, b) => b.tip.dot(b.axis) - a.tip.dot(a.axis))[0];
    const turn = new THREE.Quaternion().setFromUnitVectors(front.axis, new THREE.Vector3(0, 0, -1));
    const turned = bounds.clone().translate(center.clone().negate()).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(turn));
    const size = turned.getSize(new THREE.Vector3());
    const scale = Math.min(0.3, 0.55 / Math.max(size.x, size.y, size.z));

    this.instancer.group.position.copy(center).negate();
    this.muzzle.position.copy(front.tip).sub(center);
    this.weapon.quaternion.copy(turn);
    this.weapon.scale.setScalar(scale);
    this.hands[0].position.set(0.02, (-size.y / 2) * scale + 0.02, (size.z / 4) * scale);
    this.hands[1].position.set(-0.07, (-size.y / 6) * scale - 0.03, (-size.z / 5) * scale);
  }

  shoot(): void {
    this.kick = 1;
    this.flash.intensity = 8;
  }

  /** reload is 0..1 progress, or 0 when not reloading. */
  update(dt: number, moving: boolean, reload: number, stability: number): void {
    this.kick = Math.max(0, this.kick - dt * 7);
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 60);
    this.bob += dt * (moving ? 10 : 2);
    const amount = moving ? 0.016 : 0.004;
    const dip = Math.sin(reload * Math.PI);
    const k = this.kick * (1 - stability / 140);
    this.group.position.set(REST.x + Math.cos(this.bob / 2) * amount, REST.y + Math.sin(this.bob) * amount - dip * 0.22, REST.z + k * 0.09);
    this.group.rotation.set(k * 0.14 - dip * 0.7, 0, dip * 0.6);
  }
}
