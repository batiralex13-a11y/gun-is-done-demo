import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export type View = 'iso' | 'front' | 'side' | 'top';

const VIEWS: Record<View, [number, number, number]> = {
  iso: [4, 3.6, 5],
  front: [0, 1.8, 6.5],
  side: [6.5, 1.8, 0],
  top: [0, 7.5, 0.01],
};

export class CameraController {
  readonly camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 100);
  readonly controls: OrbitControls;

  constructor(element: HTMLElement) {
    this.controls = new OrbitControls(this.camera, element);
    this.controls.enableDamping = true;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 14;
    this.controls.maxPolarAngle = Math.PI / 2;
    this.view('iso');
  }

  view(view: View): void {
    this.controls.target.set(0, 1.5, 0);
    this.camera.position.set(...VIEWS[view]);
    this.controls.update();
  }

  zoom(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance));
    this.camera.position.copy(this.controls.target).add(offset);
  }
}
