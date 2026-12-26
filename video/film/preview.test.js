import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previewProfile } from './profile.js';
import { previewScenes } from './preview.js';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url)));

test('outline matches the 42 × Ø24 mm SolidCraft pawn and its STEP volume', () => {
  const profile = previewProfile(read('../assets/pawn.json'));
  assert.deepEqual(profile.at(-1), [-42, 0]);
  assert.equal(Math.max(...profile.map(p => p[1])), 12);
  let volume = 0;
  for (let i = 1; i < profile.length; i++) {
    const [z, r] = profile[i - 1], [end, q] = profile[i];
    assert.ok(z >= end - 1e-8);
    volume += Math.PI * (z - end) * (r*r + r*q + q*q) / 3;
  }
  // solidcraft-cli 0.72.0 run assets/pawn.json --out pawn.step
  assert.ok(Math.abs(volume - 8606.342) < 2, String(volume));
});

test('preview needs no recorded shots or measurements', () => {
  const scenes = previewScenes(read('../story.json').scenes);
  assert.deepEqual(scenes.map(s => s.id), ['idea', 'cad', 'pawn', 'end']);
  assert.ok(scenes.every(s => !s.shot && !s.cards && !s.sub?.includes('{')));
});
