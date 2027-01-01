/** Headless simulation of the three modes: npm test */
import assert from 'node:assert';
import * as THREE from 'three';
import { Arena, type Result } from '../src/arena/Arena';
import { ComponentFactory } from '../src/components/ComponentFactory';
import { MaterialManager } from '../src/materials/MaterialManager';
import { Builder } from '../src/workshop/Builder';

const builder = new Builder();
builder.add({ type: 'barrel', material: 'steel', color: '#ffffff', pos: [0, 4, 0], rot: [0, 0, 0] });
builder.add({ type: 'magazine', material: 'steel', color: '#ffffff', pos: [3, 0, 0], rot: [0, 0, 0] });
builder.add({ type: 'energy', material: 'copper', color: '#ffffff', pos: [-3, 4, 0], rot: [0, 0, 0] });
const arena = new Arena(new ComponentFactory(new MaterialManager()));
let result: Result | null = null;
const heard = new Set<string>();
arena.onVoice = (kind) => heard.add(kind);
arena.onEnd = (r) => (result = r);

// Turns the camera towards a world point through the same look() the mouse uses.
function aim(point: THREE.Vector3): void {
  const d = point.clone().sub(arena.camera.position);
  const yaw = Math.atan2(-d.x, -d.z);
  const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  const turn = Math.atan2(Math.sin(yaw - arena.camera.rotation.y), Math.cos(yaw - arena.camera.rotation.y));
  arena.look(-turn / 0.0023, -(pitch - arena.camera.rotation.x) / 0.0023);
}

const internals = arena as unknown as {
  enemies: { body: { dead: boolean; scale: number; group: THREE.Group } }[];
  targets: { group: THREE.Group }[];
};

function run(seconds: number, shoot: boolean): void {
  for (let i = 0; i < seconds * 60 && !result; i++) {
    let target: THREE.Vector3 | undefined;
    if (arena.mode === 'arcade') target = internals.targets.find((t) => t.group.visible)?.group.position;
    else {
      const e = internals.enemies.find((x) => !x.body.dead);
      target = e?.body.group.position.clone().setY(1.2 * e.body.scale);
    }
    if (shoot && target) aim(target.clone());
    arena.input.fire = shoot;
    arena.update(1 / 60);
  }
}
const finished = () => result as Result | null;

arena.start('arcade', 'ruins', builder);
run(60, true);
assert(finished()?.won && finished()!.score > 0, 'arcade ends with a score');
console.log('arcade', finished());

result = null;
arena.start('zombie', 'depot', builder);
run(60, true);
console.log('zombie after 60 s', arena.hud(), finished());
assert(arena.hud().score > 0, 'zombies can be killed');

result = null;
arena.start('zombie', 'sands', builder);
run(300, false);
assert(finished()?.died, 'an idle player is killed');
console.log('idle zombie', finished());

result = null;
arena.start('duel', 'ruins', builder);
run(300, false);
assert(finished() && !finished()!.won, 'the bot can win');
console.log('duel lost', finished());

result = null;
arena.start('duel', 'depot', builder);
// Walk towards the bot so that cover does not block the view for ever.
for (let i = 0; i < 300 * 60 && !result; i++) {
  arena.input.z = -1;
  run(1 / 60, true);
}
console.log('duel played', finished(), arena.hud());
assert(arena.hud().score > 0, 'the bot can be destroyed');
assert(heard.has('death'), 'zombies make a death sound');
assert(heard.has('moan') || heard.has('roar'), 'zombies moan, or a boss roars');
assert(heard.has('attack') || heard.has('shriek'), 'zombies attack with a voice, or a runner shrieks');
console.log('ALL PASSED');
