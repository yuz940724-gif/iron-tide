import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { Defense } from '../douyin/battle.js';
import { createArchive } from '../douyin/services.js';

for (const [choice, expected] of ['won', 'lost', 'won'].entries()) {
  const s = new Defense();
  s.tick(0.08);
  assert.equal(s.match.time, 0);
  s.react(choice);
  for (let n = 0; n < 1800 && !s.done; n++) s.tick(0.05);
  assert.equal(s.wave, 3);
  assert.equal(s.state, expected);
  const t = s.match.time;
  s.tick(0.08);
  assert.equal(s.match.time, t);
  console.log('PASS formation', choice, expected, Math.round(t), 'seconds');
}
const writes = [];
let attempts = 0;
const cloud = createArchive({
  async loadArchive() {
    return { ok: true, exist: true, text: ++attempts === 1 ? '{"battle":{"match":{}}}' : '{"retained":42}' };
  },
  async saveArchive(text) {
    writes.push(JSON.parse(text));
    return { ok: true };
  },
});
assert.equal(cloud.put('battle', null), false);
await cloud.initial;
assert.equal(cloud.status, 'offline');
assert.equal(cloud.put('battle', null), false);
assert.equal(writes.length, 0);
await cloud.retry();
assert.equal(cloud.status, 'ok');
assert.equal(cloud.put('note', '水'.repeat(170000)), false);
assert.equal(cloud.put('musicVolume', 0), true);
assert.equal(cloud.put('effectsVolume', 30), true);
await flush();
assert.deepEqual(writes, [{ retained: 42, musicVolume: 0, effectsVolume: 30 }]);
console.log('PASS damaged archive lock, retry, UTF-8 quota and merged writes');
