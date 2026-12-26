import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { imageSize } from '../src/images.js';
import { circuitBreaker, percentile } from '../src/ops.js';
import { hashPassword, needsRehash, verifyPassword } from '../src/store.js';
import { backupsToKeep } from '../src/backup.js';
import { triage } from '../src/triage.js';
import { PNG } from './helpers.js';

test('photo sizes are read from PNG, JPEG and all three WebP kinds', () => {
  assert.deepEqual(imageSize(Buffer.from(PNG.split(',')[1], 'base64')), { width: 1, height: 1 });
  const jpeg = Buffer.from('ffd8ffe000104a46494600010100000100010000ffc0001108012c019003012200021101031101', 'hex');
  assert.deepEqual(imageSize(jpeg), { width: 400, height: 300 });
  const webp = (kind) => { const b = Buffer.alloc(40); b.write('RIFF', 0, 'latin1'); b.write(`WEBP${kind}`, 8, 'latin1'); return b; };
  const extended = webp('VP8X'); extended.writeUIntLE(399, 24, 3); extended.writeUIntLE(299, 27, 3);
  const lossy = webp('VP8 '); lossy.writeUInt16LE(400, 26); lossy.writeUInt16LE(300, 28);
  const lossless = webp('VP8L'); lossless.writeUInt32LE(((299 << 14) | 399) >>> 0, 21);
  for (const file of [extended, lossy, lossless]) assert.deepEqual(imageSize(file), { width: 400, height: 300 });
  assert.equal(imageSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), null);
  assert.equal(imageSize(Buffer.alloc(0)), null);
});

test('passwords verify, and old scrypt passwords still work and are marked for upgrade', async () => {
  const fresh = await hashPassword('correct horse');
  assert.equal(await verifyPassword('correct horse', fresh), true);
  assert.equal(await verifyPassword('wrong horse', fresh), false);
  const salt = crypto.randomBytes(16);
  const old = `${salt.toString('hex')}:${crypto.scryptSync('correct horse', salt, 64).toString('hex')}`;
  assert.equal(await verifyPassword('correct horse', old), true);
  assert.equal(await verifyPassword('wrong horse', old), false);
  if (crypto.argon2) { assert.match(fresh, /^argon2id\$/); assert.equal(needsRehash(old), true); }
  assert.equal(needsRehash(fresh), false);
});

test('p95 is the value 95% of requests beat', () => {
  assert.equal(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 0.95), 95);
  assert.equal(percentile([], 0.95), 0);
});

test('a circuit breaker opens after repeated failures and closes again', async () => {
  const breaker = circuitBreaker({ failures: 2, coolDownMs: 40 });
  breaker.failure(); breaker.success(); breaker.failure();
  assert.equal(breaker.isOpen(), false);
  breaker.failure();
  assert.equal(breaker.isOpen(), true);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(breaker.isOpen(), false);
});

test('backups keep the newest 8 plus one a day for 30 days', () => {
  const names = [];
  for (let day = 0; day < 40; day += 1) for (const hour of ['18', '12', '06', '00']) names.push(`pawst-${new Date(Date.UTC(2026, 11, 26 - day)).toISOString().slice(0, 10)}T${hour}-00-00-000Z.json.gz`);
  const keep = backupsToKeep(names);
  assert.equal(keep.size, 8 + 28);
  assert.ok(names.slice(0, 8).every((n) => keep.has(n)));
  assert.ok(!keep.has(names.at(-1)));
});

test('first-aid rules flag emergencies', () => {
  for (const words of ['my dog ate chocolate', 'she is not breathing', 'he is having a seizure']) assert.equal(triage(words).level, 'red', words);
  assert.equal(triage('what food is best').level, 'green');
});
