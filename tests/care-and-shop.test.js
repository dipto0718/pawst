import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join, key, startServer, visitor } from './helpers.js';

let app;
before(async () => { app = await startServer({ env: { TRUST_PROXY: '1' } }); });
after(() => app.stop());
const delivery = { name: 'Tester', address: '1 Test Lane', phone: '000' };

test('a double click at checkout places one order and spends Treats once', async () => {
  const pet = await join(app.base);
  const product = (await pet.get('/api/products')).data.products[0];
  const body = { ...delivery, useTreats: true, items: [{ id: product.id, qty: 2, price: 1 }] };
  const headers = { 'Idempotency-Key': key() };
  const results = await Promise.all([1, 2, 3].map(() => pet.post('/api/orders', body, headers)));
  assert.equal(new Set(results.map((r) => r.data.order.id)).size, 1);
  const { order } = results[0].data;
  assert.equal(order.subtotal, product.price * 2, 'prices come from the server');
  assert.equal(order.treatsUsed, Math.min(25, Math.floor(order.subtotal * 0.2)));
  assert.equal((await pet.get('/api/me')).data.me.treats, 25 - order.treatsUsed);
  assert.equal((await pet.get('/api/orders')).data.orders.length, 1);
  // Same key with a different order is refused, a new key is a new order.
  assert.equal((await pet.post('/api/orders', { ...body, items: [{ id: product.id, qty: 5 }] }, headers)).status, 409);
  assert.equal((await pet.post('/api/orders', body, { 'Idempotency-Key': key() })).status, 200);
  assert.equal((await pet.get('/api/orders')).data.orders.length, 2);
});

test('one pet cannot reuse the key of another', async () => {
  const [a, b] = [await join(app.base), await join(app.base)];
  const product = (await a.get('/api/products')).data.products[0];
  const headers = { 'Idempotency-Key': key() };
  const body = { ...delivery, items: [{ id: product.id, qty: 1 }] };
  const [one, two] = [await a.post('/api/orders', body, headers), await b.post('/api/orders', body, headers)];
  assert.notEqual(one.data.order.id, two.data.order.id);
});

test('an order with a missing address costs no Treats', async () => {
  const pet = await join(app.base);
  const product = (await pet.get('/api/products')).data.products[0];
  assert.equal((await pet.post('/api/orders', { ...delivery, address: '', useTreats: true, items: [{ id: product.id, qty: 1 }] })).status, 400);
  assert.equal((await pet.get('/api/me')).data.me.treats, 25);
});

test('consults, sitter requests and SOS alerts are saved once per send', async () => {
  const pet = await join(app.base);
  const vet = (await pet.get('/api/vets')).data.vets[0];
  const sitter = (await pet.get('/api/caretakers')).data.caretakers[0];
  const send = async (url, body) => { const headers = { 'Idempotency-Key': key() }; const r = [await pet.post(url, body, headers), await pet.post(url, body, headers)]; assert.deepEqual(r.map((x) => x.status), [200, 200], url); return r.map((x) => x.data); };
  const consults = await send('/api/consults', { vetId: vet.id, when: '2099-01-01T10:00', reason: 'Check-up' });
  assert.equal(consults[0].consult.room, consults[1].consult.room);
  await send(`/api/caretakers/${sitter.id}/book`, { date: '2099-01-01', service: sitter.services[0], contact: '000' });
  const alerts = await send('/api/sos', { petName: 'Lost', area: 'Park', details: 'Small', contact: '000' });
  assert.equal(alerts[0].alert.id, alerts[1].alert.id);
  assert.equal((await pet.get('/api/consults')).data.consults.length, 1);
  assert.equal((await pet.get('/api/bookings')).data.bookings.length, 1);
});

test('health records are private to their owner', async () => {
  const [a, b] = [await join(app.base), await join(app.base)];
  const { data: { record } } = await a.post('/api/vault', { type: 'Vaccine', name: 'Rabies', due: '2099-01-01' });
  assert.equal((await b.get('/api/vault')).data.records.length, 0);
  assert.equal((await b.del(`/api/vault/${record.id}`)).status, 404);
  assert.equal((await a.del(`/api/vault/${record.id}`)).status, 200);
});

test('a video room connects two people and refuses a third', async () => {
  const pet = await join(app.base);
  const { code } = (await pet.post('/api/rooms')).data;
  const controllers = [new AbortController(), new AbortController()];
  const streams = [];
  for (const c of controllers) {
    const response = await fetch(`${app.base}/api/rooms/${code}/events`, { signal: c.signal, headers: { 'Accept-Encoding': 'br, gzip' } });
    assert.equal(response.headers.get('content-encoding'), null, 'live events are never compressed');
    const reader = response.body.getReader();
    streams.push({ reader, first: new TextDecoder().decode((await reader.read()).value) });
  }
  assert.equal((await visitor(app.base).get(`/api/rooms/${code}/events`)).status, 409);
  const peerId = JSON.parse(streams[1].first.match(/data: (.+)/)[1]).peerId;
  await visitor(app.base).post(`/api/rooms/${code}/signal`, { peerId, candidate: 'hello' });
  let heard = '';
  while (!heard.includes('event: signal')) heard += new TextDecoder().decode((await streams[0].reader.read()).value);
  assert.match(heard, /peer-joined[\s\S]*hello/);
  assert.equal((await visitor(app.base).post(`/api/rooms/${code}/signal`, { peerId: 'stranger' })).status, 403);
  controllers.forEach((c) => c.abort());
  assert.equal((await visitor(app.base).get('/api/rooms/0000000000000000')).status, 404);
});
