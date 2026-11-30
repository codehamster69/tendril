import test from 'node:test';
import assert from 'node:assert/strict';
import { callContext, isUnlocked, parseSignature } from './editor-assist.ts';

test('finds the call and argument under the cursor', () => {
  assert.deepEqual(callContext('say price(carrot', 16), { name: 'price', arg: 0 });
  assert.deepEqual(callContext('sell carrot, ', 13), { name: 'sell', arg: 1 });
  assert.deepEqual(callContext('x = go_to(1, ', 13), { name: 'go_to', arg: 1 });
  assert.deepEqual(callContext('say "a, b', 9), { name: 'say', arg: 0 });
  assert.equal(callContext('x = 3', 5), null);
  assert.deepEqual(callContext('say max(1, 2) + min(3', 21), { name: 'min', arg: 0 });
});
test('splits signatures of both forms', () => {
  assert.deepEqual(parseSignature('sell item, units'), { name: 'sell', params: ['item', 'units'] });
  assert.deepEqual(parseSignature('scan_at(x, y)'), { name: 'scan_at', params: ['x', 'y'] });
  assert.deepEqual(parseSignature('harvest').params, []);
});
test('hides research that is not unlocked', () => {
  assert.equal(isUnlocked('wheat', 1), false);
  assert.equal(isUnlocked('wheat', 0b11), true);
  assert.equal(isUnlocked('north', 1), true);
  assert.equal(isUnlocked('apple', null), true);
});
