import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  BlockInstancer,
  createEmissiveMaterial,
  createPbrMaterial,
  createPostProcessing,
  createReflectiveFloor,
  createVolumetricLight,
  setupRenderer,
} from './index';

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e13);
scene.fog = new THREE.Fog(0x0b0e13, 16, 40);
setupRenderer(renderer, scene);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 100);
camera.position.set(7, 4.5, 9);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.2, 0);
controls.maxPolarAngle = Math.PI / 2 - 0.05;
controls.update();

scene.add(createReflectiveFloor());

const blocks = new BlockInstancer(new THREE.BoxGeometry(0.5, 0.5, 0.5), {
  metal: createPbrMaterial('metal'),
  polymer: createPbrMaterial('polymer'),
  wood: createPbrMaterial('wood'),
  orange: createEmissiveMaterial(0xff6b1a, 3),
  cyan: createEmissiveMaterial(0x00d4ff, 3),
});
scene.add(blocks.group);

const put = (type: string, x: number, y: number) =>
  blocks.set(type, new THREE.Vector3(x * 0.5, y * 0.5 + 0.25, 0));
for (let x = -6; x <= 7; x++) put(x % 5 === 0 ? 'orange' : 'metal', x, 4);
for (let x = -4; x <= 3; x++) put('polymer', x, 3);
for (let x = -8; x <= -5; x++) for (let y = 2; y <= 4; y++) put('wood', x, y);
for (let y = 0; y <= 2; y++) put('polymer', -2, y);
put('wood', 2, 2);
put('cyan', 8, 4);

const warm = createVolumetricLight(0xffb070);
warm.group.position.set(-3, 6.5, 0.5);
const cool = createVolumetricLight(0x70c8ff);
cool.group.position.set(3, 6.5, -0.5);
scene.add(warm.group, cool.group);

const post = createPostProcessing(renderer, scene, camera);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth, innerHeight);
});

renderer.setAnimationLoop((ms) => {
  warm.update(ms / 1000);
  cool.update(ms / 1000);
  controls.update();
  post.render();
});
