import * as THREE from 'three';
import { createPostProcessing } from '../graphics/postProcessing';
import { setupRenderer } from '../graphics/setup';

export type Quality = 'low' | 'medium' | 'high';

const QUALITY = {
  low: { pixelRatio: 0.85, bloom: false, shadows: false, mirror: false, beams: false },
  medium: { pixelRatio: 1, bloom: true, shadows: true, mirror: false, beams: true },
  high: { pixelRatio: 1.5, bloom: true, shadows: true, mirror: true, beams: true },
};

/** Owns the renderer, post-processing and quality settings. */
export class SceneManager {
  readonly renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  private post: ReturnType<typeof createPostProcessing>;
  private quality: Quality = 'high';

  constructor(container: HTMLElement, private scenes: THREE.Scene[], camera: THREE.Camera) {
    container.appendChild(this.renderer.domElement);
    // Bosses lose their heads by clipping the mesh with a plane.
    this.renderer.localClippingEnabled = true;
    for (const scene of scenes) setupRenderer(this.renderer, scene);
    this.post = createPostProcessing(this.renderer, scenes[0], camera);
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    const q = QUALITY[quality];
    this.renderer.shadowMap.enabled = q.shadows;
    this.post.bloom.enabled = q.bloom;
    for (const scene of this.scenes) {
      scene.traverse((o) => {
        if (o.userData.beam) o.visible = q.beams;
        if (o.userData.mirror) o.visible = q.mirror;
        const material = (o as THREE.Mesh).material;
        if (material) for (const m of [material].flat()) m.needsUpdate = true;
      });
    }
    this.resize();
  }

  resize(): void {
    const q = QUALITY[this.quality];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio * q.pixelRatio, q.pixelRatio));
    this.renderer.setSize(innerWidth, innerHeight);
    this.post.setSize(innerWidth, innerHeight);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.post.renderPass.scene = scene;
    this.post.renderPass.camera = camera;
    this.post.render();
  }
}
