import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { PNG, ROOT, admin, fakeService, join, startServer, visitor } from './helpers.js';

const restore = (dir, ...args) => spawnSync(process.execPath, ['src/restore.js', ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PAWST_DATA_DIR: dir, PAWST_BACKUP_DIR: '' } });
const raw = (url, headers) => new Promise((resolve, reject) => {
  http.get(url, { headers }, (res) => { const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) })); }).on('error', reject);
});

test('a damaged data file can be restored from a backup, photos included', async () => {
  let app = await startServer();
  const { dir } = app;
  try {
    assert.equal(fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.endsWith('.gz')).length, 1, 'a backup is made at first start');
    const pet = await join(app.base, 'Keeper');
    const { data: { post } } = await pet.post('/api/posts', { text: 'saved', image: PNG });
    const boss = await admin(app.base);
    const made = await boss.post('/api/pawther/backup');
    assert.equal(made.status, 200);
    assert.equal(made.data.backup.count, 2);
    assert.equal(restore(dir, 'latest').status, 1, 'refuses while the server is running');
    await pet.post('/api/posts', { text: 'after the backup' });
    await app.stop({ keep: true });

    const file = path.join(dir, 'pawst.json');
    fs.writeFileSync(file, '{"users": [');
    fs.rmSync(path.join(dir, 'uploads', path.basename(post.image)));
    await assert.rejects(startServer({ dir }), /npm run restore/);
    assert.equal(restore(dir, 'nonsense').status, 1);
    const result = restore(dir, 'latest');
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('pawst.before-restore-')), 'the old file is kept');

    app = await startServer({ dir });
    pet.base = app.base;
    assert.equal((await pet.get('/api/me')).data.me, null, 'old logins are not revived');
    assert.equal((await pet.post('/api/auth/login', { email: pet.email, password: 'test-only-password' })).status, 200);
    const { posts } = (await pet.get(`/api/pets/${pet.id}`)).data;
    assert.deepEqual(posts.map((p) => p.text), ['saved']);
    assert.equal((await pet.get(posts[0].image)).status, 200);
  } finally { await app.stop(); }
});

test('files and answers are compressed, and unchanged files are not sent again', async () => {
  const app = await startServer();
  try {
    const original = fs.readFileSync(path.join(ROOT, 'public/styles.css'));
    const br = await raw(`${app.base}/styles.css`, { 'Accept-Encoding': 'gzip, br' });
    assert.equal(br.headers['content-encoding'], 'br');
    assert.ok(br.body.length < original.length / 3, `${br.body.length} of ${original.length} bytes`);
    assert.deepEqual(zlib.brotliDecompressSync(br.body), original);
    const gz = await raw(`${app.base}/styles.css`, { 'Accept-Encoding': 'gzip, br;q=0' });
    assert.deepEqual(zlib.gunzipSync(gz.body), original);
    const plain = await raw(`${app.base}/styles.css`, {});
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.deepEqual(plain.body, original);
    const again = await raw(`${app.base}/styles.css`, { 'Accept-Encoding': 'gzip, br', 'If-None-Match': br.headers.etag });
    assert.deepEqual([again.status, again.body.length], [304, 0]);
    const json = await raw(`${app.base}/api/products`, { 'Accept-Encoding': 'br' });
    assert.equal(json.headers['content-encoding'], 'br');
    assert.ok(JSON.parse(zlib.brotliDecompressSync(json.body)).products.length);
  } finally { await app.stop(); }
});

test('health check, timings and logs work without leaking private details', async () => {
  const app = await startServer();
  try {
    const health = await visitor(app.base).get('/api/health');
    assert.equal(health.data.status, 'ok');
    assert.equal(typeof health.data.p95Ms, 'number');
    const pet = await join(app.base);
    const { code } = (await pet.post('/api/rooms')).data;
    await pet.get(`/api/rooms/${code}`);
    await pet.get('/api/pets?q=secretsearch');
    const missing = await pet.get('/api/nothing');
    const boss = await admin(app.base);
    const { performance } = (await boss.get('/api/pawther/overview')).data;
    assert.ok(performance.requests >= 4 && performance.p95 >= performance.p50);
    const logs = app.logs().filter((l) => l.event === 'request');
    assert.ok(logs.some((l) => l.route === 'GET /api/rooms/:code' && l.status === 200 && l.ms >= 0));
    assert.ok(logs.some((l) => l.id === missing.headers.get('x-request-id') && l.status === 404));
    for (const secret of [code, pet.email, 'secretsearch', 'test-only-password']) assert.ok(!app.output().includes(secret), 'logs must not contain private details');
  } finally { await app.stop(); }
});

test('Pawramedic uses the AI when it works and falls back fast when it does not', async () => {
  let broken = false;
  const ai = await fakeService(() => (broken
    ? { status: 500, data: { type: 'error', error: { type: 'api_error', message: 'down' } } }
    : { data: { id: 'msg_1', type: 'message', role: 'assistant', model: 'test', content: [{ type: 'text', text: 'Emergency: go to a vet now' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } } }));
  const app = await startServer({ env: { ANTHROPIC_API_KEY: 'test-only', ANTHROPIC_BASE_URL: ai.url } });
  try {
    const ask = () => visitor(app.base).post('/api/emergency', { messages: [{ role: 'user', content: 'my dog ate chocolate' }] });
    const good = await ask();
    assert.deepEqual([good.data.source, good.data.reply, good.data.triage.level], ['ai', 'Emergency: go to a vet now', 'red']);
    broken = true;
    for (let i = 0; i < 3; i += 1) { const r = await ask(); assert.deepEqual([r.status, r.data.source, r.data.triage.level], [200, 'rules', 'red']); }
    const calls = ai.requests.length;
    const skipped = await ask();
    assert.equal(skipped.data.triage.level, 'red');
    assert.equal(ai.requests.length, calls, 'a broken AI is left alone for a minute');
  } finally { await app.stop(); ai.stop(); }
});

test('map search shows nearby places, hides the exact location and copes with an outage', async () => {
  let broken = false;
  const maps = await fakeService(() => (broken ? { status: 504, data: {} } : { data: { elements: [{ type: 'node', id: 1, lat: 22.57, lon: 88.36, tags: { name: 'Happy Paws', website: 'javascript:alert(1)' } }] } }));
  const app = await startServer({ env: { OVERPASS_URL: maps.url } });
  try {
    const guest = visitor(app.base);
    const found = await guest.get('/api/nearby?kind=ngo&lat=22.572645&lon=88.363892');
    assert.equal(found.data.places[0].name, 'Happy Paws');
    assert.ok(!found.data.places[0].website.startsWith('javascript:'));
    assert.ok(!maps.requests[0].body.includes('22.572645'));
    broken = true;
    for (let i = 0; i < 4; i += 1) assert.equal((await guest.get(`/api/nearby?kind=ngo&lat=${10 + i}&lon=20`)).status, 502);
    assert.equal(maps.requests.length, 4, 'one success and three failures, then it stops asking');
  } finally { await app.stop(); maps.stop(); }
});
