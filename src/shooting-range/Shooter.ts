import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const UP = new THREE.Vector3(0, 1, 0);

/** A stylized person built from primitives. Faces -Z. Arms reach for whatever hand points it is given. */
export class Shooter {
  readonly group = new THREE.Group();
  private torso = new THREE.Group();
  private limbs: THREE.Mesh[] = [];
  private hands: THREE.Mesh[] = [];

  constructor() {
    const jacket = new THREE.MeshStandardMaterial({ color: 0x2f4a66, roughness: 0.8 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x252a33, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc58c65, roughness: 0.7 });
    const boots = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.6 });
    const orange = new THREE.MeshStandardMaterial({ color: 0xc4520f, roughness: 0.6 });

    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    for (const side of [-1, 1]) {
      add(this.group, new THREE.CapsuleGeometry(0.11, 0.66, 6, 12), pants, side * 0.14, 0.52, side * -0.08);
      add(this.group, new RoundedBoxGeometry(0.2, 0.12, 0.34, 2, 0.04), boots, side * 0.14, 0.07, side * -0.08 - 0.05);
    }
    add(this.torso, new RoundedBoxGeometry(0.52, 0.66, 0.3, 3, 0.1), jacket, 0, 1.24, 0);
    add(this.torso, new RoundedBoxGeometry(0.4, 0.44, 0.14, 2, 0.05), pants, 0, 1.24, 0.17);
    add(this.torso, new THREE.SphereGeometry(0.17, 20, 16), skin, 0, 1.76, 0);
    add(this.torso, new THREE.SphereGeometry(0.19, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), orange, 0, 1.79, 0);
    this.group.add(this.torso);

    for (let i = 0; i < 4; i++) {
      this.limbs.push(add(this.group, new THREE.CylinderGeometry(0.075, 0.065, 1, 10), jacket, 0, 0, 0));
    }
    for (let i = 0; i < 2; i++) this.hands.push(add(this.group, new THREE.SphereGeometry(0.075, 12, 10), skin, 0, 0, 0));
  }

  /** yaw turns the upper body; hand positions are in world space. */
  pose(yaw: number, rightHand: THREE.Vector3, leftHand: THREE.Vector3): void {
    this.torso.rotation.y = yaw;
    this.group.updateMatrixWorld(true);
    [rightHand, leftHand].forEach((target, i) => {
      const side = i === 0 ? 1 : -1;
      const shoulder = new THREE.Vector3(side * 0.3, 1.46, 0).applyAxisAngle(UP, yaw);
      const hand = this.group.worldToLocal(target.clone());
      const elbow = shoulder.clone().lerp(hand, 0.5).add(new THREE.Vector3(side * 0.14, -0.2, 0.08));
      this.stretch(this.limbs[i * 2], shoulder, elbow);
      this.stretch(this.limbs[i * 2 + 1], elbow, hand);
      this.hands[i].position.copy(hand);
    });
  }

  private stretch(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    const d = b.clone().sub(a);
    mesh.position.copy(a).addScaledVector(d, 0.5);
    mesh.scale.y = d.length() || 0.001;
    mesh.quaternion.setFromUnitVectors(UP, d.normalize());
  }
}
