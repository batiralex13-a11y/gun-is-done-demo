import assert from 'node:assert';
import { Builder } from '../src/workshop/Builder';

// A knife-only build: a blade on a handle, no barrel.
const knife = new Builder();
knife.add({ type: 'handle', material: 'wood', color: '#ffffff', pos: [0, 4, 0], rot: [0, 0, 0] });
knife.add({ type: 'knifeBlade', material: 'steel', color: '#ffffff', pos: [2, 4, 0], rot: [0, 0, 0] });
const k = knife.stats();
assert(k.melee > 0, 'a knife gives melee power');
assert(!k.hasBarrel && !k.hasChainsaw && k.fuel === 0, 'a knife build has no barrel, chainsaw or fuel');

// A chainsaw with no tank: melee power but no fuel.
const saw = new Builder();
saw.add({ type: 'handle', material: 'wood', color: '#ffffff', pos: [0, 4, 0], rot: [0, 0, 0] });
saw.add({ type: 'chainsaw', material: 'steel', color: '#ffffff', pos: [2, 4, 0], rot: [0, 0, 0] });
const s1 = saw.stats();
assert(s1.hasChainsaw && s1.fuel === 0 && s1.melee > k.melee, 'a chainsaw is stronger than a knife but needs fuel');

// The same chainsaw with two tanks: fuel counted separately.
saw.add({ type: 'fuelTank', material: 'plastic', color: '#ffffff', pos: [-3, 4, 0], rot: [0, 0, 0] });
saw.add({ type: 'fuelTank', material: 'plastic', color: '#ffffff', pos: [-3, 6, 0], rot: [0, 0, 0] });
assert.strictEqual(saw.stats().fuel, 2, 'each fuel tank counts once');

// Magazines: plain holds 12, electric needs a mini generator to hold 30.
const mags = new Builder();
mags.add({ type: 'barrel', material: 'steel', color: '#ffffff', pos: [0, 4, 0], rot: [0, 0, 0] });
assert.strictEqual(mags.stats().magazineSize, 0, 'no magazine means the gun cannot fire');
mags.add({ type: 'electricMagazine', material: 'copper', color: '#ffffff', pos: [3, 0, 0], rot: [0, 0, 0] });
assert(mags.stats().electricMissingGenerator && mags.stats().magazineSize === 0, 'electric magazine without a generator does not feed');
mags.add({ type: 'miniGenerator', material: 'copper', color: '#ffffff', pos: [-3, 0, 0], rot: [0, 0, 0] });
assert.strictEqual(mags.stats().magazineSize, 30, 'electric magazine with a generator holds 30');
const plain = new Builder();
plain.add({ type: 'barrel', material: 'steel', color: '#ffffff', pos: [0, 4, 0], rot: [0, 0, 0] });
plain.add({ type: 'magazine', material: 'steel', color: '#ffffff', pos: [3, 0, 0], rot: [0, 0, 0] });
assert.strictEqual(plain.stats().magazineSize, 12, 'plain magazine holds 12');

console.log('MELEE PASSED');
