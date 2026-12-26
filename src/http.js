// Compressed responses and cached static files.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };
const TEXT = new Set(['.html', '.css', '.js', '.svg', '.json']);

function encodingFor(req) {
  const accepted = String(req.headers['accept-encoding'] || '').toLowerCase().split(',').map((p) => p.trim()).filter((p) => !/;\s*q=0(\.0*)?$/.test(p)).map((p) => p.split(';')[0]);
  return accepted.includes('br') ? 'br' : accepted.includes('gzip') ? 'gzip' : '';
}
const compress = (data, encoding, quality) => (encoding === 'br'
  ? brotli(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } })
  : gzip(data));

export async function sendJson(req, res, status, value) {
  let body = Buffer.from(JSON.stringify(value));
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
  const encoding = body.length > 1024 ? encodingFor(req) : '';
  if (encoding) { body = await compress(body, encoding, 4); headers['Content-Encoding'] = encoding; }
  res.writeHead(status, { ...headers, 'Content-Length': body.length });
  res.end(body);
}

const cache = new Map();
async function loadStatic(file) {
  const { mtimeMs, size } = await fs.stat(file);
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === mtimeMs && hit.size === size) return hit;
  const data = await fs.readFile(file);
  const entry = { mtimeMs, size, data, tag: crypto.createHash('sha1').update(data).digest('base64url').slice(0, 20), encoded: {} };
  cache.set(file, entry);
  return entry;
}
function notFound(res) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); }

// App files: revalidated with an ETag, and compressed once per version.
export async function sendStatic(req, res, file) {
  let entry;
  try { entry = await loadStatic(file); } catch { notFound(res); return; }
  const ext = path.extname(file).toLowerCase();
  const encoding = TEXT.has(ext) && entry.size > 512 ? encodingFor(req) : '';
  const headers = { 'Cache-Control': 'no-cache', ETag: `"${entry.tag}${encoding && `-${encoding}`}"`, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === headers.ETag) { res.writeHead(304, headers); res.end(); return; }
  if (encoding) entry.encoded[encoding] ??= compress(entry.data, encoding, 9);
  const body = encoding ? await entry.encoded[encoding] : entry.data;
  if (encoding) headers['Content-Encoding'] = encoding;
  res.writeHead(200, { ...headers, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': body.length });
  res.end(body);
}

// Uploaded photos: unique names and already compressed.
export async function sendUpload(res, file) {
  let data;
  try { data = await fs.readFile(file); } catch { notFound(res); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'public, max-age=86400', 'Content-Length': data.length });
  res.end(data);
}
