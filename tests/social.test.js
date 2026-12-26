import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PNG, admin, join, key, startServer, wait } from './helpers.js';

let app;
before(async () => { app = await startServer({ env: { TRUST_PROXY: '1' } }); });
after(() => app.stop());

async function readAll(pet, tab, between) {
  const ids = [];
  let next = null;
  let pages = 0;
  do {
    const { status, data } = await pet.get(`/api/feed?tab=${tab}${next ? `&after=${encodeURIComponent(next)}` : ''}`);
    assert.equal(status, 200);
    assert.ok(data.posts.length <= 12);
    ids.push(...data.posts.map((p) => p.id));
    next = data.next;
    pages += 1;
    if (pages === 1) await between?.();
  } while (next && pages < 50);
  return { ids, pages };
}

test('the feed reaches every post, in order, with no repeats', async () => {
  const [one, two, three] = [await join(app.base), await join(app.base), await join(app.base)];
  const made = [];
  for (let i = 0; i < 28; i += 1) for (const pet of [one, two, three]) made.push((await pet.post('/api/posts', { text: `post ${i}` })).data.post.id);
  for (const id of made.slice(0, 3)) await one.post(`/api/posts/${id}/boop`);
  let late;
  const fresh = await readAll(one, 'all', async () => { late = (await two.post('/api/posts', { text: 'late' })).data.post.id; });
  assert.equal(new Set(fresh.ids).size, fresh.ids.length);
  assert.ok(made.every((id) => fresh.ids.includes(id)), 'all 84 posts are reachable');
  assert.ok(!fresh.ids.includes(late), 'a post made while reading does not shift the pages');
  const hot = await readAll(one, 'hot');
  assert.equal(new Set(hot.ids).size, hot.ids.length);
  assert.equal(hot.ids.length, fresh.ids.length + 1);
  const followed = await readAll(one, 'following');
  assert.equal(followed.ids.length, 28);
  assert.equal((await one.get('/api/feed?after=junk')).status, 400);
});

test('a photo keeps its size, is served, and is deleted with the post', async () => {
  const pet = await join(app.base);
  const { data: { post } } = await pet.post('/api/posts', { text: 'photo', image: PNG });
  assert.deepEqual([post.imageWidth, post.imageHeight], [1, 1]);
  const photo = await pet.get(post.image);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.equal((await pet.post('/api/posts', { image: `data:image/png;base64,${Buffer.from('<script>').toString('base64')}` })).status, 400);
  assert.equal((await pet.post('/api/posts', { image: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
  const other = await join(app.base);
  assert.equal((await other.del(`/api/posts/${post.id}`)).status, 403);
  assert.equal((await pet.del(`/api/posts/${post.id}`)).status, 200);
  await wait(200);
  assert.equal(fs.existsSync(path.join(app.dir, 'uploads', path.basename(post.image))), false);
});

test('sending the same post twice publishes it once', async () => {
  const pet = await join(app.base);
  const headers = { 'Idempotency-Key': key() };
  const body = { text: 'only once', image: PNG };
  const [a, b] = await Promise.all([pet.post('/api/posts', body, headers), pet.post('/api/posts', body, headers)]);
  assert.equal(a.data.post.id, b.data.post.id);
  assert.equal((await pet.get(`/api/pets/${pet.id}`)).data.posts.length, 1);
});

test('boops, comments, follows and search update the numbers shown', async () => {
  const [a, b] = [await join(app.base, 'Zorbo'), await join(app.base, 'Quillby')];
  const { data: { post } } = await a.post('/api/posts', { text: 'hello' });
  assert.deepEqual((({ boops, booped }) => ({ boops, booped }))((await b.post(`/api/posts/${post.id}/boop`)).data), { boops: 1, booped: true });
  assert.equal((await b.post(`/api/posts/${post.id}/boop`)).data.boops, 0);
  assert.equal((await b.post(`/api/posts/${post.id}/comments`, { text: 'woof' })).data.post.comments[0].author.name, 'Quillby');
  assert.deepEqual((await b.post(`/api/pets/${a.id}/follow`)).data, { isFollowing: true, followers: 1 });
  const seen = (await b.get(`/api/pets/${a.id}`)).data.pet;
  assert.deepEqual([seen.followers, seen.posts, seen.isFollowing], [1, 1, true]);
  assert.deepEqual((await b.get('/api/pets?q=zorb')).data.pets.map((p) => p.id), [a.id]);
  assert.deepEqual((await b.post(`/api/pets/${a.id}/follow`)).data, { isFollowing: false, followers: 0 });
});

test('a reported post can be hidden by PAWTHER', async () => {
  const [a, b, boss] = [await join(app.base), await join(app.base), await admin(app.base)];
  const { data: { post } } = await a.post('/api/posts', { text: 'rude' });
  await b.post(`/api/posts/${post.id}/report`, { reason: 'rude' });
  const report = (await boss.get('/api/pawther/overview')).data.reports.find((r) => r.postId === post.id);
  await boss.post(`/api/pawther/reports/${report.id}`, { action: 'hide' });
  assert.ok(!(await b.get('/api/feed')).data.posts.some((p) => p.id === post.id));
  assert.equal((await b.get(`/api/pets/${a.id}`)).data.pet.posts, 0);
});

test('two pets who sniff each other match', async () => {
  const [a, b] = [await join(app.base), await join(app.base)];
  assert.equal((await a.post(`/api/sniff/${b.id}`, { like: true })).data.matched, false);
  assert.equal((await b.post(`/api/sniff/${a.id}`, { like: true })).data.matched, true);
  assert.ok((await a.get('/api/sniff')).data.matches.some((m) => m.id === b.id));
});
