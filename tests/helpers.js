// Starts a real Pawstation on a free port with its own temporary data folder.
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pawst-test-'));
export const PASSWORD = 'test-only-password';
export const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function freePort() {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

export async function startServer({ dir = tempDir(), env = {} } = {}) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const { SystemRoot, PATH, Path, TEMP, TMP } = process.env;
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...(SystemRoot && { SystemRoot }), PATH: PATH || Path, TEMP, TMP, PAWST_DATA_DIR: dir, PORT: String(port), PAWTHER_EMAIL: 'admin@pawst.test', PAWTHER_PASSWORD: PASSWORD, ...env },
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  const deadline = Date.now() + 40_000;
  for (;;) {
    if (child.exitCode !== null || Date.now() > deadline) { child.kill(); throw new Error(`Server did not start:\n${output}`); }
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* still starting */ }
    await wait(60);
  }
  return {
    base, dir, child, output: () => output,
    logs: () => output.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)),
    async stop({ keep = false } = {}) {
      if (child.exitCode === null) { await wait(350); child.kill(); await once(child, 'exit'); }
      if (!keep) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

// A visitor with their own cookie.
export function visitor(base) {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const response = await fetch(person.base + url, {
      method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(method !== 'GET' && { 'X-Pawst': '1' }), ...(cookie && { Cookie: cookie }), ...headers },
    });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const raw = await response.text();
    let data = raw;
    try { data = JSON.parse(raw); } catch { /* not JSON */ }
    return { status: response.status, data, headers: response.headers };
  };
  const person = {
    base,
    get: (url, headers) => call('GET', url, undefined, headers), post: (url, body = {}, headers) => call('POST', url, body, headers),
    patch: (url, body) => call('PATCH', url, body), del: (url) => call('DELETE', url),
  };
  return person;
}

let people = 0;
export async function join(base, petName = 'Biscuit') {
  const person = visitor(base);
  // A separate address per pet, because sign-ups are limited per address (see TRUST_PROXY).
  const from = { 'X-Forwarded-For': `198.18.${people >> 8}.${people & 255}` };
  person.email = `pet${++people}@pawst.test`;
  const { status, data } = await person.post('/api/auth/register', { email: person.email, password: PASSWORD, ownerName: 'Tester', petName }, from);
  if (status !== 200) throw new Error(`Sign-up failed: ${JSON.stringify(data)}`);
  person.id = data.me.id;
  return person;
}
export async function admin(base) {
  const person = visitor(base);
  await person.post('/api/auth/login', { email: 'admin@pawst.test', password: PASSWORD });
  return person;
}

// A stand-in for an outside service. Requests are kept so tests can check what was sent.
export async function fakeService(reply) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      requests.push({ url: req.url, body });
      const { status = 200, data } = reply(requests.length);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    });
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { requests, url: `http://127.0.0.1:${server.address().port}`, stop: () => { server.closeAllConnections(); server.close(); } };
}
export const key = () => `test-key-${Math.random().toString(16).slice(2).padEnd(14, '0')}`;
