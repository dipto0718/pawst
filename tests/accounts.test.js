import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PASSWORD, admin, join, startServer, visitor } from './helpers.js';

let app;
before(async () => { app = await startServer({ env: { TRUST_PROXY: '1' } }); });
after(() => app.stop());
const from = (ip) => ({ 'X-Forwarded-For': ip });

test('sign up, log out and log in', async () => {
  const pet = await join(app.base);
  assert.equal((await pet.get('/api/me')).data.me.pet.name, 'Biscuit');
  assert.equal((await pet.get('/api/me')).data.me.passHash, undefined);
  await pet.post('/api/auth/logout');
  assert.equal((await pet.get('/api/feed')).status, 401);
  assert.equal((await pet.post('/api/auth/login', { email: pet.email, password: PASSWORD })).status, 200);
  assert.equal((await pet.get('/api/feed')).status, 200);
});

test('a double click on sign up makes one account', async () => {
  const body = { email: 'twice@pawst.test', password: PASSWORD, ownerName: 'T', petName: 'Echo' };
  const results = await Promise.all([visitor(app.base).post('/api/auth/register', body), visitor(app.base).post('/api/auth/register', body)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
});

test('login limits apply per visitor behind a proxy, not to everyone', async () => {
  const pet = await join(app.base);
  const wrong = { email: pet.email, password: 'not-the-password' };
  let last;
  for (let i = 0; i < 9; i += 1) last = await visitor(app.base).post('/api/auth/login', wrong, from('203.0.113.7'));
  assert.equal(last.status, 429);
  // Adding made-up addresses on the left must not get around it.
  assert.equal((await visitor(app.base).post('/api/auth/login', wrong, from('198.51.100.1, 203.0.113.7'))).status, 429);
  // Someone else, and the same person elsewhere, are unaffected.
  assert.equal((await visitor(app.base).post('/api/auth/login', { email: pet.email, password: PASSWORD }, from('203.0.113.8'))).status, 200);
  assert.equal((await visitor(app.base).post('/api/auth/login', { email: 'admin@pawst.test', password: PASSWORD }, from('203.0.113.7'))).status, 200);
});

test('without a trusted proxy, X-Forwarded-For is ignored', async () => {
  const direct = await startServer();
  try {
    let last;
    for (let i = 0; i < 9; i += 1) last = await visitor(direct.base).post('/api/auth/login', { email: 'admin@pawst.test', password: 'wrong' }, from(`203.0.113.${i}`));
    assert.equal(last.status, 429);
  } finally { await direct.stop(); }
});

test('an old scrypt password is upgraded at login', { skip: !crypto.argon2 }, async () => {
  let old = await startServer();
  const pet = await join(old.base);
  await old.stop({ keep: true });
  const file = path.join(old.dir, 'pawst.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const salt = crypto.randomBytes(16);
  data.users.find((u) => u.id === pet.id).passHash = `${salt.toString('hex')}:${crypto.scryptSync(PASSWORD, salt, 64).toString('hex')}`;
  delete data.receipts;
  fs.writeFileSync(file, JSON.stringify(data));
  old = await startServer({ dir: old.dir });
  assert.equal((await visitor(old.base).post('/api/auth/login', { email: pet.email, password: PASSWORD })).status, 200);
  await old.stop({ keep: true });
  assert.match(JSON.parse(fs.readFileSync(file, 'utf8')).users.find((u) => u.id === pet.id).passHash, /^argon2id\$/);
  fs.rmSync(old.dir, { recursive: true, force: true });
});

test('requests from other sites are blocked', async () => {
  const pet = await join(app.base);
  assert.equal((await pet.post('/api/posts', { text: 'hi' }, { 'X-Pawst': '0' })).status, 403);
  assert.equal((await pet.post('/api/posts', { text: 'hi' }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await pet.post('/api/posts', { text: 'hi' }, { Origin: 'null' })).status, 403);
  assert.equal((await pet.post('/api/posts', { text: 'hi' }, { Origin: app.base })).status, 200);
});

test('files outside the public folder stay private', async () => {
  for (const url of ['/..%2fsrc%2fserver.js', '/%2e%2e/package.json', '/..%5cpackage.json', '/uploads/..%2fpawst.json', '/js']) assert.ok([403, 404].includes((await visitor(app.base).get(url)).status), url);
});

test('only PAWTHER can open the console, and suspending signs a pet out', async () => {
  const pet = await join(app.base);
  assert.equal((await pet.get('/api/pawther/overview')).status, 403);
  assert.equal((await pet.post('/api/pawther/backup')).status, 403);
  const boss = await admin(app.base);
  assert.equal((await boss.get('/api/pawther/overview')).status, 200);
  assert.equal((await boss.post(`/api/pawther/users/${pet.id}/ban`)).data.banned, true);
  assert.equal((await pet.get('/api/feed')).status, 401);
  assert.equal((await visitor(app.base).post('/api/auth/login', { email: pet.email, password: PASSWORD })).status, 403);
});
