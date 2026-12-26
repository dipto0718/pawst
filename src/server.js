// PAWST - Pawstation server. Powered by PAWTHER.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { ROOT, DATA_DIR, UPLOAD_DIR, changeCount, db, flushDb, hashPassword, lastSaveError, loadDb, markRunning, markStopped, needsRehash, saveDb, uid, userById, verifyPassword } from './store.js';
import { createBackup, lastBackup, startBackups } from './backup.js';
import { sendJson, sendStatic, sendUpload } from './http.js';
import { imageSize } from './images.js';
import { circuitBreaker, log, performanceReport, recordRequest, requestId } from './ops.js';
import { seed } from './seed.js';
import { aiEnabled, pawramedic } from './triage.js';

const PORT = Number(process.env.PORT || 3377);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const SECURE_COOKIE = PUBLIC_URL.startsWith('https://');
// How many proxies (hosting platform, CDN, nginx) sit in front of this server. 0 means visitors connect directly.
const TRUST_PROXY = Math.max(0, Math.floor(Number(process.env.TRUST_PROXY) || 0));
const PUBLIC_DIR = path.join(ROOT, 'public');
const SESSION_MS = 14 * 86_400_000;
const GRAPH = process.env.META_GRAPH_VERSION || 'v23.0';

loadDb(seed);
db.receipts ??= {};
addMissingPhotoSizes();
await ensurePawther();
startBackups((error) => log('error', 'backup_failed', { message: error.message }), ({ name, bytes }) => log('info', 'backup_saved', { name, bytes }));

function addMissingPhotoSizes() {
  for (const post of db.posts) {
    if (!post.image || post.imageWidth) continue;
    try {
      const size = imageSize(fs.readFileSync(path.join(UPLOAD_DIR, path.basename(post.image))));
      if (size) { post.imageWidth = size.width; post.imageHeight = size.height; saveDb(); }
    } catch { /* the photo file is gone */ }
  }
}

async function ensurePawther() {
  if (db.users.some((u) => u.role === 'pawther')) return;
  const email = (process.env.PAWTHER_EMAIL || 'pawther@pawst.local').toLowerCase();
  const password = process.env.PAWTHER_PASSWORD || crypto.randomBytes(12).toString('base64url');
  db.users.push({
    id: uid(), role: 'pawther', email, passHash: await hashPassword(password), ownerName: 'PAWTHER',
    pet: { name: 'PAWTHER', species: 'Panther', breed: 'Supreme Admin', age: 'Ageless', emoji: '🐆', aura: 'cosmic', bio: 'Guardian of Pawstation. Sees all. Boops all.', mood: 'On patrol', stats: { zoomies: 100, snacks: 100, floof: 100, chaos: 0 } },
    social: {}, following: [], sniffs: {}, treats: 0, quests: null, lessonsDone: [], vault: [], createdAt: Date.now(),
  });
  flushDb();
  if (!process.env.PAWTHER_PASSWORD) {
    fs.writeFileSync(path.join(DATA_DIR, 'PAWTHER-LOGIN.txt'), `PAWTHER admin login\nEmail: ${email}\nPassword: ${password}\n\nKeep this private. Delete this file after saving the password somewhere safe.\n`);
  }
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

function text(value, max, { required = false, label = 'Field' } = {}) {
  const cleaned = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '';
  if (required && !cleaned) fail(400, `${label} is required.`);
  return cleaned;
}
const clampInt = (value, min, max) => Math.min(max, Math.max(min, Math.round(Number(value) || 0)));
const find = (list, id, label = 'Item') => list.find((x) => x.id === id) || fail(404, `${label} not found.`);
const dayKey = () => new Date().toISOString().slice(0, 10);

const buckets = new Map();
function limit(key, max, windowMs) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.reset < now) { buckets.set(key, { n: 1, reset: now + windowMs }); return; }
  if (++bucket.n > max) fail(429, 'Too many requests. Take a breath and try again shortly.');
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
  for (const [k, r] of Object.entries(db.receipts)) if (r.at < now - 2 * 86_400_000) delete db.receipts[k];
  for (const [k, s] of Object.entries(db.sessions)) if (s.exp < now) delete db.sessions[k];
}, 300_000).unref();

// Behind a proxy every visitor arrives from the proxy's address, so read the real one from X-Forwarded-For.
// Entries are counted from the right, because anything further left can be faked by the visitor.
function clientIp(req) {
  const direct = req.socket.remoteAddress || 'local';
  const chain = [...(TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',').map((p) => p.trim()).filter(Boolean) : []), direct];
  const ip = chain[Math.max(0, chain.length - 1 - TRUST_PROXY)].replace(/^::ffff:/i, '').replace(/^([\d.]+):\d+$/, '$1');
  if (net.isIPv6(ip)) return ip.toLowerCase().split('::')[0].split(':').slice(0, 4).join(':') || ip;
  return net.isIPv4(ip) ? ip : direct;
}

// A repeated request with the same Idempotency-Key returns the first result instead of creating a second one.
function receiptFor(req, me, kind) {
  const key = req.headers['idempotency-key'];
  if (key === undefined) return null;
  if (!/^[\w-]{16,80}$/.test(key)) fail(400, 'Invalid request.');
  return sha(`${me.id}:${kind}:${key}`);
}
function alreadyDone(receipt, body, list) {
  const saved = receipt && Object.hasOwn(db.receipts, receipt) ? db.receipts[receipt] : null;
  if (!saved) return null;
  const item = list.find((x) => x.id === saved.id);
  if (!item || saved.body !== sha(JSON.stringify(body))) fail(409, 'This already went through once. Check your list before sending it again.');
  return item;
}
function keepReceipt(receipt, body, id) {
  if (receipt) db.receipts[receipt] = { id, body: sha(JSON.stringify(body)), at: Date.now() };
}

// Follower and post totals, counted once per data change instead of once per pet shown.
let totals = { version: -1 };
function counts() {
  if (totals.version === changeCount()) return totals;
  const add = (map, id) => map.set(id, (map.get(id) || 0) + 1);
  totals = { version: changeCount(), followers: new Map(), posts: new Map(), visiblePosts: new Map(), matches: new Map() };
  for (const u of db.users) for (const id of u.following) add(totals.followers, id);
  for (const p of db.posts) { add(totals.posts, p.userId); if (!p.hidden) add(totals.visiblePosts, p.userId); }
  for (const m of db.matches) for (const id of m.pair) add(totals.matches, id);
  return totals;
}

const AURAS = ['cotton', 'cosmic', 'mango', 'mint'];
const QUESTS = [
  { id: 'post', title: 'Drop a dream post', emoji: '✨', goal: 1, reward: 15, href: '#/feed' },
  { id: 'boop', title: 'Boop 3 posts', emoji: '🐾', goal: 3, reward: 10, href: '#/feed' },
  { id: 'sniff', title: 'Sniff 3 new pets', emoji: '👃', goal: 3, reward: 10, href: '#/sniff' },
  { id: 'learn', title: 'Finish a Paw School lesson', emoji: '🎓', goal: 1, reward: 20, href: '#/school' },
  { id: 'vault', title: 'Update the Health Vault', emoji: '💉', goal: 1, reward: 10, href: '#/vault' },
];

function questState(user) {
  if (user.quests?.date !== dayKey()) user.quests = { date: dayKey(), counts: {}, claimed: [] };
  return user.quests;
}
function progress(user, questId) {
  const quest = QUESTS.find((q) => q.id === questId);
  const state = questState(user);
  state.counts[questId] = (state.counts[questId] || 0) + 1;
  if (state.counts[questId] >= quest.goal && !state.claimed.includes(questId)) {
    state.claimed.push(questId);
    user.treats += quest.reward;
    return quest.reward;
  }
  return 0;
}

function badges(user) {
  const posts = counts().posts.get(user.id) || 0;
  const matches = counts().matches.get(user.id) || 0;
  return [
    posts >= 1 && { emoji: '🎤', name: 'First Woof' },
    posts >= 5 && { emoji: '🌟', name: 'Dream Star' },
    user.following.length >= 5 && { emoji: '🦋', name: 'Social Butterfly' },
    user.lessonsDone.length >= 3 && { emoji: '🎓', name: 'Paw Scholar' },
    user.vault.length >= 3 && { emoji: '🛡️', name: 'Care Champion' },
    user.treats >= 100 && { emoji: '🍖', name: 'Treat Tycoon' },
    matches >= 1 && { emoji: '💘', name: 'Matchmaker' },
  ].filter(Boolean);
}

function publicUser(user, viewer) {
  return {
    id: user.id, role: user.role, demo: Boolean(user.demo), pet: user.pet, ownerName: user.ownerName,
    social: Object.fromEntries(Object.entries(user.social || {}).map(([k, v]) => [k, { handle: v.handle, verified: Boolean(v.verified) }])),
    treats: user.treats, badges: badges(user),
    followers: counts().followers.get(user.id) || 0,
    following: user.following.length,
    posts: counts().visiblePosts.get(user.id) || 0,
    isFollowing: viewer ? viewer.following.includes(user.id) : false,
  };
}
const privateUser = (user) => ({ ...publicUser(user, user), email: user.email, lessonsDone: user.lessonsDone, quests: questView(user) });

function questView(user) {
  const state = questState(user);
  return QUESTS.map((q) => ({ ...q, count: Math.min(q.goal, state.counts[q.id] || 0), done: state.claimed.includes(q.id) }));
}

function postView(post, viewer) {
  const author = userById(post.userId);
  if (!author) return null;
  const mini = (u) => ({ id: u.id, name: u.pet.name, emoji: u.pet.emoji, aura: u.pet.aura, role: u.role });
  return {
    id: post.id, text: post.text, art: post.art, vibe: post.vibe, image: post.image, imageWidth: post.imageWidth, imageHeight: post.imageHeight, createdAt: post.createdAt,
    author: mini(author), boops: post.boops.length, booped: viewer ? post.boops.includes(viewer.id) : false,
    mine: viewer ? viewer.id === post.userId || viewer.role === 'pawther' : false,
    comments: post.comments.map((c) => {
      const u = userById(c.userId);
      return u ? { id: c.id, text: c.text, createdAt: c.createdAt, author: mini(u) } : null;
    }).filter(Boolean),
  };
}

// ---------- Routing ----------
const routes = [];
function route(method, pattern, handler, options = {}) {
  const keys = [];
  const regex = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, key) => { keys.push(key); return '([^/]+)'; })}$`);
  routes.push({ name: `${method} ${pattern}`, method, regex, keys, handler, ...options });
}
const user = { auth: 'user' };
const admin = { auth: 'admin' };

// Auth
route('GET', '/api/config', () => ({
  ai: aiEnabled(), currency: '₹',
  oauth: { instagram: Boolean(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET), facebook: Boolean(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET) },
}));
route('GET', '/api/me', ({ me }) => ({ me: me ? privateUser(me) : null }));

route('POST', '/api/auth/register', async ({ body, ip, res }) => {
  limit(`register:${ip}`, 10, 3_600_000);
  const email = text(body.email, 120, { required: true, label: 'Email' }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'That email does not look right.');
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 200) fail(400, 'Password must be at least 8 characters.');
  if (db.users.some((u) => u.email === email)) fail(409, 'That email already has a Pawfile.');
  const passHash = await hashPassword(body.password);
  // Checked again because a double click can start two sign-ups while the password is being hashed.
  if (db.users.some((u) => u.email === email)) fail(409, 'That email already has a Pawfile.');
  const account = {
    id: uid(), role: 'pet', email, passHash,
    ownerName: text(body.ownerName, 60, { required: true, label: 'Your name' }),
    pet: {
      name: text(body.petName, 40, { required: true, label: 'Pet name' }), species: text(body.species, 24) || 'Dog',
      breed: text(body.breed, 40) || 'Mystery mix', age: text(body.age, 20), emoji: text(body.emoji, 12) || '🐶',
      aura: AURAS.includes(body.aura) ? body.aura : 'cotton', bio: 'New in the dreamworld. Sniffing around.', mood: 'Ready to zoom',
      stats: { zoomies: 50, snacks: 50, floof: 50, chaos: 50 },
    },
    social: {}, following: [], sniffs: {}, treats: 25, quests: null, lessonsDone: [], vault: [], createdAt: Date.now(),
  };
  db.users.push(account);
  startSession(res, account);
  saveDb();
  return { me: privateUser(account) };
});

const decoyHash = hashPassword(uid(18));
route('POST', '/api/auth/login', async ({ body, ip, res }) => {
  const email = text(body.email, 120).toLowerCase();
  const password = String(body.password || '').slice(0, 200);
  // Several people can share one address, so the strict limit is per account from that address.
  limit(`login:${ip}`, 40, 900_000);
  limit(`login:${ip}:${email}`, 8, 900_000);
  limit(`login-account:${email}`, 100, 900_000);
  const account = db.users.find((u) => u.email === email);
  // Unknown emails still do the password work, so response time does not reveal who has an account.
  const ok = await verifyPassword(password, account?.passHash || await decoyHash) && Boolean(account?.passHash);
  if (!ok) fail(401, 'Wrong email or password.');
  buckets.delete(`login:${ip}:${email}`);
  if (needsRehash(account.passHash)) account.passHash = await hashPassword(password);
  if (account.banned) fail(403, 'This Pawfile has been suspended by PAWTHER.');
  startSession(res, account);
  saveDb();
  return { me: privateUser(account) };
});

route('POST', '/api/auth/logout', ({ req, res }) => {
  const token = cookies(req).pawst_sid;
  if (token) delete db.sessions[sha(token)];
  res.setHeader('Set-Cookie', `pawst_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${SECURE_COOKIE ? '; Secure' : ''}`);
  saveDb();
  return { ok: true };
});

// Feed, one page at a time. "next" marks where the following page starts, so new posts never shift it.
const FEED_PAGE = 12;
const newest = (a, b) => b.createdAt - a.createdAt || (a.id === b.id ? 0 : a.id < b.id ? 1 : -1);
const hottest = (a, b) => b.boops.length - a.boops.length || newest(a, b);
route('GET', '/api/feed', ({ me, query }) => {
  const order = query.get('tab') === 'hot' ? hottest : newest;
  let posts = db.posts.filter((p) => !p.hidden && userById(p.userId));
  if (query.get('tab') === 'following') posts = posts.filter((p) => me.following.includes(p.userId) || p.userId === me.id);
  posts.sort(order);
  if (query.has('after')) {
    const [, boops, createdAt, id] = query.get('after').match(/^(\d{1,9})\.(\d{1,16})\.([\w-]{1,40})$/) || fail(400, 'Invalid page.');
    const last = { boops: { length: Number(boops) }, createdAt: Number(createdAt), id };
    posts = posts.filter((p) => order(last, p) < 0);
  }
  const page = posts.slice(0, FEED_PAGE);
  const end = page.at(-1);
  return { posts: page.map((p) => postView(p, me)), next: posts.length > FEED_PAGE ? `${end.boops.length}.${end.createdAt}.${end.id}` : null };
}, user);

route('POST', '/api/posts', ({ req, me, body }) => {
  const receipt = receiptFor(req, me, 'post');
  const done = alreadyDone(receipt, body, db.posts);
  if (done) return { post: postView(done, me), earned: 0 };
  limit(`post:${me.id}`, 30, 3_600_000);
  const postText = text(body.text, 500);
  if (!postText && !body.image) fail(400, 'Say something or add a photo.');
  const photo = body.image ? saveImage(body.image) : null;
  const post = { id: uid(), userId: me.id, text: postText, art: text(body.art, 12) || null, vibe: AURAS.includes(body.vibe) ? body.vibe : me.pet.aura, image: photo?.url || null, imageWidth: photo?.width, imageHeight: photo?.height, createdAt: Date.now(), hidden: false, boops: [], comments: [] };
  db.posts.push(post);
  keepReceipt(receipt, body, post.id);
  const earned = progress(me, 'post');
  saveDb();
  return { post: postView(post, me), earned };
}, { ...user, limit: 5_000_000 });

route('POST', '/api/posts/:id/boop', ({ me, params }) => {
  const post = find(db.posts, params.id, 'Post');
  const index = post.boops.indexOf(me.id);
  let earned = 0;
  if (index >= 0) post.boops.splice(index, 1);
  else { post.boops.push(me.id); if (post.userId !== me.id) earned = progress(me, 'boop'); }
  saveDb();
  return { boops: post.boops.length, booped: index < 0, earned };
}, user);

route('POST', '/api/posts/:id/comments', ({ me, params, body }) => {
  limit(`comment:${me.id}`, 60, 3_600_000);
  const post = find(db.posts, params.id, 'Post');
  post.comments.push({ id: uid(), userId: me.id, text: text(body.text, 240, { required: true, label: 'Woofback' }), createdAt: Date.now() });
  saveDb();
  return { post: postView(post, me) };
}, user);

route('POST', '/api/posts/:id/report', ({ me, params, body }) => {
  const post = find(db.posts, params.id, 'Post');
  if (!db.reports.some((r) => r.postId === post.id && r.by === me.id && r.status === 'open')) {
    db.reports.push({ id: uid(), postId: post.id, by: me.id, reason: text(body.reason, 120) || 'Reported by a pet', status: 'open', createdAt: Date.now() });
    saveDb();
  }
  return { ok: true };
}, user);

route('DELETE', '/api/posts/:id', ({ me, params }) => {
  const post = find(db.posts, params.id, 'Post');
  if (post.userId !== me.id && me.role !== 'pawther') fail(403, 'That is not your post.');
  db.posts = db.posts.filter((p) => p.id !== post.id);
  db.reports = db.reports.filter((r) => r.postId !== post.id);
  removeUpload(post.image);
  saveDb();
  return { ok: true };
}, user);

// Pawfiles
route('GET', '/api/pets', ({ me, query }) => {
  const q = text(query.get('q') || '', 40).toLowerCase();
  const pets = db.users.filter((u) => !u.banned && (!q || `${u.pet.name} ${u.pet.breed} ${u.pet.species}`.toLowerCase().includes(q)));
  return { pets: pets.slice(0, 40).map((u) => publicUser(u, me)) };
}, user);

route('GET', '/api/pets/:id', ({ me, params }) => {
  const pet = find(db.users, params.id, 'Pawfile');
  const posts = db.posts.filter((p) => p.userId === pet.id && !p.hidden).sort((a, b) => b.createdAt - a.createdAt).slice(0, 24);
  return { pet: publicUser(pet, me), posts: posts.map((p) => postView(p, me)).filter(Boolean) };
}, user);

route('PATCH', '/api/me/pet', ({ me, body }) => {
  const p = me.pet;
  if ('name' in body) p.name = text(body.name, 40, { required: true, label: 'Pet name' });
  for (const [key, max] of [['species', 24], ['breed', 40], ['age', 20], ['bio', 180], ['mood', 40], ['emoji', 12]]) if (key in body) p[key] = text(body[key], max);
  if (AURAS.includes(body.aura)) p.aura = body.aura;
  if (body.stats) for (const key of ['zoomies', 'snacks', 'floof', 'chaos']) if (key in body.stats) p.stats[key] = clampInt(body.stats[key], 0, 100);
  saveDb();
  return { me: privateUser(me) };
}, user);

route('POST', '/api/pets/:id/follow', ({ me, params }) => {
  const target = find(db.users, params.id, 'Pawfile');
  if (target.id === me.id) fail(400, 'You already follow your own tail.');
  const index = me.following.indexOf(target.id);
  if (index >= 0) me.following.splice(index, 1); else me.following.push(target.id);
  saveDb();
  return { isFollowing: index < 0, followers: counts().followers.get(target.id) || 0 };
}, user);

route('POST', '/api/me/social', ({ me, body }) => {
  if (!['instagram', 'facebook'].includes(body.provider)) fail(400, 'Unknown network.');
  const handle = text(body.handle, 50, { required: true, label: 'Username' }).replace(/^@/, '');
  if (!/^[A-Za-z0-9._-]+$/.test(handle)) fail(400, 'Use only letters, numbers, dots, dashes and underscores.');
  me.social[body.provider] = { handle, verified: false };
  saveDb();
  return { me: privateUser(me) };
}, user);

route('DELETE', '/api/me/social/:provider', ({ me, params }) => {
  delete me.social[params.provider];
  saveDb();
  return { me: privateUser(me) };
}, user);

// Sniff Match
route('GET', '/api/sniff', ({ me }) => {
  const candidates = db.users.filter((u) => u.id !== me.id && u.role !== 'pawther' && !u.banned && !(u.id in me.sniffs));
  const matches = db.matches.filter((m) => m.pair.includes(me.id)).map((m) => userById(m.pair.find((id) => id !== me.id))).filter(Boolean);
  return { candidates: candidates.slice(0, 12).map((u) => publicUser(u, me)), matches: matches.map((u) => publicUser(u, me)) };
}, user);

route('POST', '/api/sniff/:id', ({ me, params, body }) => {
  const target = find(db.users, params.id, 'Pet');
  if (target.id === me.id) fail(400, 'Nice try.');
  const liked = Boolean(body.like);
  const firstTime = !(target.id in me.sniffs);
  me.sniffs[target.id] = liked;
  let matched = false;
  if (liked) {
    // Sample pets answer predictably so the feature can be tried before real users join.
    if (target.demo && !(me.id in target.sniffs)) target.sniffs[me.id] = crypto.createHash('sha1').update(me.id + target.id).digest()[0] % 10 < 7;
    if (target.sniffs[me.id] && !db.matches.some((m) => m.pair.includes(me.id) && m.pair.includes(target.id))) {
      db.matches.push({ id: uid(), pair: [me.id, target.id], createdAt: Date.now() });
      matched = true;
    }
  }
  const earned = firstTime ? progress(me, 'sniff') : 0;
  saveDb();
  return { matched, earned, pet: publicUser(target, me) };
}, user);

// Shop
route('GET', '/api/products', () => ({ products: db.products }));
route('GET', '/api/orders', ({ me }) => ({ orders: db.orders.filter((o) => o.userId === me.id).sort((a, b) => b.createdAt - a.createdAt) }), user);
route('POST', '/api/orders', ({ req, me, body }) => {
  const receipt = receiptFor(req, me, 'order');
  const done = alreadyDone(receipt, body, db.orders);
  if (done) return { order: done, me: privateUser(me) };
  limit(`order:${me.id}`, 20, 3_600_000);
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 30) fail(400, 'Your cart is empty.');
  const items = body.items.map(({ id, qty }) => {
    const product = find(db.products, id, 'Product');
    const quantity = clampInt(qty, 1, 20);
    return { id: product.id, name: product.name, emoji: product.emoji, price: product.price, qty: quantity };
  });
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const treatsUsed = body.useTreats ? Math.min(me.treats, Math.floor(subtotal * 0.2)) : 0;
  const order = {
    id: `PW-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, userId: me.id, items, subtotal, treatsUsed, total: subtotal - treatsUsed,
    name: text(body.name, 60, { required: true, label: 'Name' }), address: text(body.address, 240, { required: true, label: 'Address' }),
    phone: text(body.phone, 20, { required: true, label: 'Phone' }), status: 'Placed (test order)', createdAt: Date.now(),
  };
  me.treats -= treatsUsed;
  db.orders.push(order);
  keepReceipt(receipt, body, order.id);
  saveDb();
  return { order, me: privateUser(me) };
}, user);

// Paw School
route('GET', '/api/lessons', () => ({ lessons: db.lessons }));
route('POST', '/api/lessons/:id/complete', ({ me, params }) => {
  const lesson = find(db.lessons, params.id, 'Lesson');
  let earned = 0;
  if (!me.lessonsDone.includes(lesson.id)) { me.lessonsDone.push(lesson.id); earned = progress(me, 'learn'); }
  saveDb();
  return { me: privateUser(me), earned };
}, user);

// Pawsitters
route('GET', '/api/caretakers', () => ({ caretakers: db.caretakers.filter((c) => c.status === 'approved') }));
route('POST', '/api/caretakers/apply', ({ me, body }) => {
  limit(`apply:${me.id}`, 3, 86_400_000);
  const services = Array.isArray(body.services) ? body.services.map((s) => text(s, 24)).filter(Boolean).slice(0, 5) : [];
  if (!services.length) fail(400, 'Choose at least one service.');
  const application = {
    id: uid(), userId: me.id, name: text(body.name, 60, { required: true, label: 'Name' }), city: text(body.city, 40, { required: true, label: 'City' }),
    services, rate: clampInt(body.rate, 50, 20000), emoji: '🦸', rating: null, bio: text(body.bio, 240, { required: true, label: 'About you' }),
    contact: text(body.contact, 80, { required: true, label: 'Contact' }), sample: false, status: 'pending', createdAt: Date.now(),
  };
  db.caretakers.push(application);
  saveDb();
  return { ok: true };
}, user);
route('POST', '/api/caretakers/:id/book', ({ req, me, params, body }) => {
  const receipt = receiptFor(req, me, `book:${params.id}`);
  const done = alreadyDone(receipt, body, db.bookings);
  if (done) return { booking: done };
  limit(`book:${me.id}`, 20, 3_600_000);
  const sitter = find(db.caretakers, params.id, 'Caretaker');
  if (sitter.status !== 'approved') fail(404, 'Caretaker not found.');
  const date = text(body.date, 10, { required: true, label: 'Date' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < dayKey()) fail(400, 'Choose today or a future date.');
  const booking = { id: uid(), userId: me.id, caretakerId: sitter.id, caretakerName: sitter.name, sample: sitter.sample, date, service: text(body.service, 24, { required: true, label: 'Service' }), notes: text(body.notes, 240), contact: text(body.contact, 80, { required: true, label: 'Your phone or email' }), status: 'Requested', createdAt: Date.now() };
  db.bookings.push(booking);
  keepReceipt(receipt, body, booking.id);
  saveDb();
  return { booking };
}, user);
route('GET', '/api/bookings', ({ me }) => ({ bookings: db.bookings.filter((b) => b.userId === me.id).sort((a, b) => b.createdAt - a.createdAt) }), user);

// Pet Care Unit
route('GET', '/api/vets', () => ({ vets: db.vets }));
route('GET', '/api/consults', ({ me }) => ({ consults: db.consults.filter((c) => c.userId === me.id).sort((a, b) => b.createdAt - a.createdAt) }), user);
route('POST', '/api/consults', ({ req, me, body }) => {
  const receipt = receiptFor(req, me, 'consult');
  const done = alreadyDone(receipt, body, db.consults);
  if (done) return { consult: done };
  limit(`consult:${me.id}`, 15, 3_600_000);
  const vet = find(db.vets, body.vetId, 'Vet');
  const when = text(body.when, 16, { required: true, label: 'Date and time' });
  if (Number.isNaN(Date.parse(when)) || Date.parse(when) < Date.now() - 3_600_000) fail(400, 'Choose a future time.');
  const code = newRoom(me.id);
  const consult = { id: uid(), userId: me.id, vetId: vet.id, vetName: vet.name, sample: vet.sample, when, reason: text(body.reason, 240, { required: true, label: 'Reason' }), room: code, status: 'Booked', createdAt: Date.now() };
  db.consults.push(consult);
  keepReceipt(receipt, body, consult.id);
  saveDb();
  return { consult };
}, user);
route('POST', '/api/rooms', ({ me }) => { limit(`room:${me.id}`, 20, 3_600_000); const code = newRoom(me.id); saveDb(); return { code }; }, user);
route('GET', '/api/rooms/:code', ({ params }) => {
  const room = validRoom(params.code);
  return { code: params.code, peers: live.get(params.code)?.size || 0, full: (live.get(params.code)?.size || 0) >= 2, expiresAt: room.expiresAt };
});
route('GET', '/api/rooms/:code/events', ({ req, res, params }) => {
  validRoom(params.code);
  const peers = live.get(params.code) || new Map();
  if (peers.size >= 2) fail(409, 'This call already has two participants.');
  live.set(params.code, peers);
  const peerId = uid(12);
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const others = [...peers.values()];
  peers.set(peerId, res);
  sse(res, 'hello', { peerId, others: others.length });
  others.forEach((other) => sse(other, 'peer-joined', {}));
  const beat = setInterval(() => res.write(': beat\n\n'), 20_000);
  req.on('close', () => {
    clearInterval(beat);
    peers.delete(peerId);
    for (const other of peers.values()) sse(other, 'peer-left', {});
    if (!peers.size) live.delete(params.code);
  });
  return RAW;
});
route('POST', '/api/rooms/:code/signal', ({ params, body, ip }) => {
  limit(`signal:${ip}`, 600, 60_000);
  validRoom(params.code);
  const peers = live.get(params.code);
  if (!peers?.has(body.peerId)) fail(403, 'Not in this call.');
  for (const [id, stream] of peers) if (id !== body.peerId) sse(stream, 'signal', { sdp: body.sdp, candidate: body.candidate });
  return { ok: true };
}, { limit: 64_000 });

const live = new Map();
const RAW = Symbol('raw');
const sse = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
function newRoom(owner) {
  const code = crypto.randomBytes(8).toString('hex');
  db.rooms[code] = { owner, createdAt: Date.now(), expiresAt: Date.now() + 14 * 86_400_000 };
  return code;
}
function validRoom(code) {
  const room = Object.hasOwn(db.rooms, code) ? db.rooms[code] : null;
  if (!room || room.expiresAt < Date.now()) fail(404, 'This call link is invalid or has expired.');
  return room;
}

// Pawramedic (open to guests, because emergencies do not wait for sign-up)
route('POST', '/api/emergency', async ({ body, me, ip }) => {
  limit(`ai:${me?.id || ip}`, 40, 3_600_000);
  if (!Array.isArray(body.messages) || body.messages.length > 40) fail(400, 'Tell me what is happening.');
  return pawramedic(body.messages, me?.pet);
}, { limit: 128_000, external: true });

// Nearby NGOs and vets (real OpenStreetMap data)
const nearbyCache = new Map();
route('GET', '/api/nearby', async ({ query, ip }) => {
  limit(`nearby:${ip}`, 30, 600_000);
  const lat = Number(query.get('lat'));
  const lon = Number(query.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) fail(400, 'Invalid location.');
  const kind = query.get('kind') === 'vet' ? 'vet' : 'ngo';
  // Coordinates are rounded to about 1 km before leaving this server.
  const rLat = lat.toFixed(2);
  const rLon = lon.toFixed(2);
  const key = `${kind}:${rLat}:${rLon}`;
  let elements = nearbyCache.get(key)?.exp > Date.now() ? nearbyCache.get(key).elements : null;
  if (!elements) {
    elements = await fetchPlaces(kind, rLat, rLon);
    if (!elements) fail(502, 'The map service is busy. Try again in a moment.');
    nearbyCache.set(key, { elements, exp: Date.now() + 1_800_000 });
  }
  const places = elements.map((el) => {
    const t = el.tags || {};
    const pLat = el.lat ?? el.center?.lat;
    const pLon = el.lon ?? el.center?.lon;
    if (pLat == null || pLon == null) return null;
    const site = t.website || t['contact:website'] || '';
    return {
      id: `${el.type}/${el.id}`, name: t.name || t.operator || (kind === 'vet' ? 'Veterinary clinic' : 'Animal shelter'), named: Boolean(t.name || t.operator),
      lat: pLat, lon: pLon, km: Math.round(km(lat, lon, pLat, pLon) * 10) / 10,
      phone: (t.phone || t['contact:phone'] || '').split(';')[0].trim().slice(0, 30),
      email: (t.email || t['contact:email'] || '').split(';')[0].trim().slice(0, 80),
      website: safeUrl(site),
      address: [t['addr:housenumber'], t['addr:street'], t['addr:suburb'], t['addr:city']].filter(Boolean).join(', ').slice(0, 120),
      hours: (t.opening_hours || '').slice(0, 60),
    };
  }).filter(Boolean).sort((a, b) => a.km - b.km).slice(0, 25);
  return { places };
}, { external: true });

const placeSearch = circuitBreaker();
route('GET', '/api/geocode', async ({ query, ip }) => {
  limit(`geo:${ip}`, 20, 600_000);
  const q = text(query.get('q') || '', 80, { required: true, label: 'City' });
  if (placeSearch.isOpen()) fail(502, 'Location search is busy. Try again in a minute.');
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': 'Pawstation/1.0' }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Nominatim ${response.status}`);
    const [hit] = await response.json();
    placeSearch.success();
    if (!hit) fail(404, 'Could not find that place.');
    return { lat: Number(hit.lat), lon: Number(hit.lon), label: String(hit.display_name).split(',').slice(0, 3).join(',') };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    placeSearch.failure();
    log('warn', 'place_search_failed', { message: error.message });
    fail(502, 'Location search is busy. Try again in a moment.');
  }
}, { external: true });

const OVERPASS_HOSTS = process.env.OVERPASS_URL
  ? [process.env.OVERPASS_URL]
  : ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

// Public map servers can be busy, so ask them all and use the first valid answer.
const maps = circuitBreaker();
async function fetchPlaces(kind, lat, lon) {
  if (maps.isOpen()) return null;
  const amenity = kind === 'vet' ? 'veterinary' : 'animal_shelter';
  const radius = kind === 'vet' ? 15000 : 40000;
  const query = `[out:json][timeout:10];nwr["amenity"="${amenity}"](around:${radius},${lat},${lon});out center tags 60;`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const found = await Promise.any(OVERPASS_HOSTS.map(async (host) => {
      const response = await fetch(host, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Pawstation/1.0', Accept: 'application/json' },
        body: `data=${encodeURIComponent(query)}`, signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.remark && !data.elements?.length) throw new Error(data.remark);
      return data.elements || [];
    }));
    maps.success();
    return found;
  } catch {
    maps.failure();
    log('warn', 'map_servers_failed', { kind });
    return null;
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}

function km(aLat, aLon, bLat, bLon) {
  const rad = (d) => d * Math.PI / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLon - aLon) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function safeUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

// Lost Paw SOS
route('GET', '/api/sos', ({ me }) => ({
  alerts: db.sos.filter((a) => !a.removed).sort((a, b) => (a.status === 'lost' ? 0 : 1) - (b.status === 'lost' ? 0 : 1) || b.createdAt - a.createdAt)
    .map((a) => ({ ...a, mine: a.userId === me.id || me.role === 'pawther' })),
}), user);
route('POST', '/api/sos', ({ req, me, body }) => {
  const receipt = receiptFor(req, me, 'sos');
  const done = alreadyDone(receipt, body, db.sos);
  if (done) return { alert: done };
  limit(`sos:${me.id}`, 5, 86_400_000);
  const alert = {
    id: uid(), userId: me.id, sample: false, petName: text(body.petName, 40, { required: true, label: 'Pet name' }), species: text(body.species, 24) || 'Pet',
    area: text(body.area, 100, { required: true, label: 'Last seen area' }), details: text(body.details, 300, { required: true, label: 'Description' }),
    contact: text(body.contact, 60, { required: true, label: 'Contact' }), status: 'lost', createdAt: Date.now(),
  };
  db.sos.push(alert);
  keepReceipt(receipt, body, alert.id);
  saveDb();
  return { alert };
}, user);
route('POST', '/api/sos/:id/found', ({ me, params }) => {
  const alert = find(db.sos, params.id, 'Alert');
  if (alert.userId !== me.id && me.role !== 'pawther') fail(403, 'Only the owner can update this alert.');
  alert.status = 'found';
  saveDb();
  return { ok: true };
}, user);
route('DELETE', '/api/sos/:id', ({ me, params }) => {
  const alert = find(db.sos, params.id, 'Alert');
  if (alert.userId !== me.id && me.role !== 'pawther') fail(403, 'Only the owner can remove this alert.');
  alert.removed = true;
  saveDb();
  return { ok: true };
}, user);

// Health Vault
route('GET', '/api/vault', ({ me }) => ({ records: [...me.vault].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')) }), user);
route('POST', '/api/vault', ({ me, body }) => {
  if (me.vault.length >= 200) fail(400, 'Your vault is full.');
  const type = ['Vaccine', 'Medicine', 'Deworming', 'Vet visit', 'Other'].includes(body.type) ? body.type : 'Other';
  const dateField = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  const record = { id: uid(), type, name: text(body.name, 60, { required: true, label: 'Name' }), given: dateField(body.given), due: dateField(body.due), notes: text(body.notes, 200) };
  me.vault.push(record);
  const earned = progress(me, 'vault');
  saveDb();
  return { record, earned };
}, user);
route('DELETE', '/api/vault/:id', ({ me, params }) => {
  find(me.vault, params.id, 'Record');
  me.vault = me.vault.filter((r) => r.id !== params.id);
  saveDb();
  return { ok: true };
}, user);

// PAWTHER console
route('GET', '/api/health', ({ req, res }) => {
  const healthy = !lastSaveError();
  sendJson(req, res, healthy ? 200 : 503, { status: healthy ? 'ok' : 'cannot save data', uptimeSeconds: Math.round(process.uptime()), p95Ms: performanceReport().p95 });
  return RAW;
}, { quiet: true });
route('POST', '/api/pawther/backup', () => {
  createBackup();
  return { backup: backupStatus() };
}, admin);
const backupStatus = () => { const last = lastBackup(); return last && { at: last.at, bytes: last.bytes, count: last.count }; };
route('GET', '/api/pawther/overview', () => ({
  performance: performanceReport(), backup: backupStatus(),
  stats: {
    pets: db.users.filter((u) => !u.demo && u.role !== 'pawther').length, samplePets: db.users.filter((u) => u.demo).length,
    posts: db.posts.length, orders: db.orders.length, revenue: db.orders.reduce((s, o) => s + o.total, 0),
    openReports: db.reports.filter((r) => r.status === 'open').length, pendingSitters: db.caretakers.filter((c) => c.status === 'pending').length,
    lostPets: db.sos.filter((a) => a.status === 'lost' && !a.removed && !a.sample).length,
  },
  users: db.users.filter((u) => u.role !== 'pawther').map((u) => ({ id: u.id, name: u.pet.name, emoji: u.pet.emoji, owner: u.ownerName, email: u.email, demo: Boolean(u.demo), banned: Boolean(u.banned) })),
  reports: db.reports.filter((r) => r.status === 'open').map((r) => {
    const post = db.posts.find((p) => p.id === r.postId);
    const author = post && userById(post.userId);
    return { id: r.id, reason: r.reason, postId: r.postId, text: post?.text || '(deleted)', author: author?.pet.name || 'Unknown', hidden: Boolean(post?.hidden) };
  }),
  pending: db.caretakers.filter((c) => c.status === 'pending'),
  orders: [...db.orders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 30),
  bookings: [...db.bookings].sort((a, b) => b.createdAt - a.createdAt).slice(0, 30),
  products: db.products, lessons: db.lessons.map(({ id, title, videoId }) => ({ id, title, videoId })), vets: db.vets,
}), admin);
route('POST', '/api/pawther/users/:id/ban', ({ params }) => {
  const target = find(db.users, params.id, 'User');
  if (target.role === 'pawther') fail(400, 'PAWTHER cannot be banned.');
  target.banned = !target.banned;
  if (target.banned) for (const [hash, session] of Object.entries(db.sessions)) if (session.userId === target.id) delete db.sessions[hash];
  db.posts.forEach((p) => { if (p.userId === target.id) p.hidden = target.banned; });
  saveDb();
  return { banned: target.banned };
}, admin);
route('POST', '/api/pawther/reports/:id', ({ params, body }) => {
  const report = find(db.reports, params.id, 'Report');
  if (body.action === 'hide') { const post = db.posts.find((p) => p.id === report.postId); if (post) post.hidden = true; }
  db.reports.forEach((r) => { if (r.postId === report.postId) r.status = 'resolved'; });
  saveDb();
  return { ok: true };
}, admin);
route('POST', '/api/pawther/caretakers/:id', ({ params, body }) => {
  const sitter = find(db.caretakers, params.id, 'Caretaker');
  sitter.status = body.approve ? 'approved' : 'rejected';
  saveDb();
  return { ok: true };
}, admin);
route('POST', '/api/pawther/products', ({ body }) => {
  const product = { id: uid(), name: text(body.name, 60, { required: true, label: 'Name' }), category: text(body.category, 24) || 'Toys', price: clampInt(body.price, 1, 500000), emoji: text(body.emoji, 12) || '🎁', description: text(body.description, 160), sample: false };
  db.products.push(product);
  saveDb();
  return { product };
}, admin);
route('DELETE', '/api/pawther/products/:id', ({ params }) => {
  find(db.products, params.id, 'Product');
  db.products = db.products.filter((p) => p.id !== params.id);
  saveDb();
  return { ok: true };
}, admin);
route('POST', '/api/pawther/vets', ({ body }) => {
  const vet = { id: uid(), name: text(body.name, 60, { required: true, label: 'Name' }), specialty: text(body.specialty, 40, { required: true, label: 'Specialty' }), treats: text(body.treats, 40) || 'All pets', emoji: '🩺', years: clampInt(body.years, 0, 70), sample: false };
  db.vets.push(vet);
  saveDb();
  return { vet };
}, admin);
route('DELETE', '/api/pawther/vets/:id', ({ params }) => {
  find(db.vets, params.id, 'Vet');
  db.vets = db.vets.filter((v) => v.id !== params.id);
  saveDb();
  return { ok: true };
}, admin);
route('POST', '/api/pawther/lessons/:id/video', ({ params, body }) => {
  const lesson = find(db.lessons, params.id, 'Lesson');
  if (!body.url) { lesson.videoId = null; saveDb(); return { videoId: null }; }
  const match = String(body.url).match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([\w-]{11})/);
  if (!match) fail(400, 'Paste a valid YouTube link.');
  lesson.videoId = match[1];
  saveDb();
  return { videoId: lesson.videoId };
}, admin);
route('POST', '/api/pawther/orders/:id', ({ params, body }) => {
  const order = find(db.orders, params.id, 'Order');
  if (!['Placed (test order)', 'Packed', 'Shipped', 'Delivered', 'Cancelled'].includes(body.status)) fail(400, 'Unknown status.');
  order.status = body.status;
  saveDb();
  return { ok: true };
}, admin);

// Instagram / Facebook OAuth. Active only when app credentials are configured.
const OAUTH = {
  instagram: {
    id: () => process.env.INSTAGRAM_APP_ID, secret: () => process.env.INSTAGRAM_APP_SECRET,
    authorize: (id, redirect, state) => `https://www.instagram.com/oauth/authorize?${new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: 'code', scope: 'instagram_business_basic', state })}`,
    async profile(code, redirect) {
      const tokenResponse = await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body: new URLSearchParams({ client_id: this.id(), client_secret: this.secret(), grant_type: 'authorization_code', redirect_uri: redirect, code }), signal: AbortSignal.timeout(10_000) });
      if (!tokenResponse.ok) throw new Error(`token ${tokenResponse.status}`);
      const { access_token: token } = await tokenResponse.json();
      const me = await fetch('https://graph.instagram.com/me?fields=username', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
      if (!me.ok) throw new Error(`profile ${me.status}`);
      return (await me.json()).username;
    },
  },
  facebook: {
    id: () => process.env.FACEBOOK_APP_ID, secret: () => process.env.FACEBOOK_APP_SECRET,
    authorize: (id, redirect, state) => `https://www.facebook.com/${GRAPH}/dialog/oauth?${new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: 'code', scope: 'public_profile', state })}`,
    async profile(code, redirect) {
      const tokenResponse = await fetch(`https://graph.facebook.com/${GRAPH}/oauth/access_token`, { method: 'POST', body: new URLSearchParams({ client_id: this.id(), client_secret: this.secret(), redirect_uri: redirect, code }), signal: AbortSignal.timeout(10_000) });
      if (!tokenResponse.ok) throw new Error(`token ${tokenResponse.status}`);
      const { access_token: token } = await tokenResponse.json();
      const me = await fetch(`https://graph.facebook.com/${GRAPH}/me?fields=name`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
      if (!me.ok) throw new Error(`profile ${me.status}`);
      return (await me.json()).name;
    },
  },
};
const oauthStates = new Map();

function oauthStart({ me, params, res }) {
  const provider = Object.hasOwn(OAUTH, params.provider) ? OAUTH[params.provider] : null;
  if (!provider) fail(404, 'Unknown network.');
  if (!me) return redirect(res, '/#/');
  if (!provider.id() || !provider.secret()) return redirect(res, '/#/pawfile?social=setup');
  const state = uid(18);
  oauthStates.set(state, { userId: me.id, provider: params.provider, exp: Date.now() + 600_000 });
  return redirect(res, provider.authorize(provider.id(), `${PUBLIC_URL}/auth/${params.provider}/callback`, state));
}
async function oauthCallback({ me, params, query, res }) {
  const provider = Object.hasOwn(OAUTH, params.provider) ? OAUTH[params.provider] : null;
  const state = oauthStates.get(query.get('state'));
  oauthStates.delete(query.get('state'));
  if (!provider || !me || !state || state.exp < Date.now() || state.userId !== me.id || state.provider !== params.provider || !query.get('code')) {
    return redirect(res, '/#/pawfile?social=failed');
  }
  try {
    const handle = await provider.profile(query.get('code'), `${PUBLIC_URL}/auth/${params.provider}/callback`);
    me.social[params.provider] = { handle: text(handle, 60), verified: true };
    saveDb();
    return redirect(res, '/#/pawfile?social=linked');
  } catch (error) {
    log('warn', 'social_link_failed', { provider: params.provider, message: error.message });
    return redirect(res, '/#/pawfile?social=failed');
  }
}
route('GET', '/auth/:provider/start', oauthStart);
route('GET', '/auth/:provider/callback', oauthCallback, { external: true });
function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
  return RAW;
}

// ---------- Helpers ----------
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter(([k]) => k).map(([k, ...v]) => [k, v.join('=')]));
}
function startSession(res, account) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.sessions[sha(token)] = { userId: account.id, exp: Date.now() + SESSION_MS };
  res.setHeader('Set-Cookie', `pawst_sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${SECURE_COOKIE ? '; Secure' : ''}`);
}
function currentUser(req) {
  const token = cookies(req).pawst_sid;
  if (!token) return null;
  const hash = sha(token);
  const session = Object.hasOwn(db.sessions, hash) ? db.sessions[hash] : null;
  if (!session) return null;
  if (session.exp < Date.now()) { delete db.sessions[hash]; return null; }
  const account = userById(session.userId);
  return account && !account.banned ? account : null;
}
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > max) { reject(new HttpError(413, 'That is too large.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return reject(new HttpError(400, 'Invalid request.'));
        resolve(parsed);
      } catch { reject(new HttpError(400, 'Invalid request.')); }
    });
    req.on('error', reject);
  });
}
const IMAGE_TYPES = {
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/webp': { ext: 'webp', magic: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
};
function saveImage(dataUrl) {
  const match = typeof dataUrl === 'string' && dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) fail(400, 'Use a JPG, PNG or WebP photo.');
  const type = IMAGE_TYPES[match[1]];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 3_500_000) fail(413, 'That photo is too large.');
  if (!type.magic(buffer)) fail(400, 'That file is not a valid image.');
  const size = imageSize(buffer) || fail(400, 'That file is not a valid image.');
  const name = `${uid(12)}.${type.ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buffer);
  return { url: `/uploads/${name}`, ...size };
}
function removeUpload(url) {
  if (!url?.startsWith('/uploads/')) return;
  fs.rm(path.join(UPLOAD_DIR, path.basename(url)), { force: true }, () => {});
}

function serveStatic(pathname, req, res) {
  if (pathname.startsWith('/uploads/')) {
    const name = path.basename(pathname);
    if (!/^[\w-]+\.(jpg|png|webp)$/.test(name)) { res.writeHead(404); res.end(); return; }
    return sendUpload(res, path.join(UPLOAD_DIR, name));
  }
  const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
  const file = path.normalize(path.join(PUBLIC_DIR, relative));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); res.end(); return; }
  return sendStatic(req, res, file);
}

const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
  "img-src 'self' data: blob:", "media-src 'self' blob:", "connect-src 'self'", 'frame-src https://www.youtube-nocookie.com', "base-uri 'none'", "form-action 'self'", "object-src 'none'", "frame-ancestors 'none'",
].join('; ');

function sameSite(origin, host) {
  try { return [host, new URL(PUBLIC_URL).host].includes(new URL(origin).host); } catch { return false; }
}

const server = http.createServer(async (req, res) => {
  const started = performance.now();
  const seen = { id: requestId(), route: 'file', external: false, quiet: false };
  res.setHeader('X-Request-Id', seen.id);
  res.on('close', () => {
    const live = String(res.getHeader('Content-Type')).startsWith('text/event-stream');
    if (seen.quiet || live || (seen.route === 'file' && res.statusCode < 400)) return;
    const ms = Math.round((performance.now() - started) * 10) / 10;
    if (seen.route !== 'file') recordRequest(seen.route, ms, res.statusCode, seen.external);
    log(res.statusCode >= 500 ? 'error' : 'info', 'request', { id: seen.id, method: req.method, route: seen.route, status: res.statusCode, ms });
  });
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
  try {
    if (!URL.canParse(req.url, 'http://localhost')) fail(400, 'Invalid address.');
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const isDynamic = pathname.startsWith('/api/') || pathname.startsWith('/auth/');
    if (!isDynamic) {
      if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'Method not allowed.');
      await serveStatic(decodeURIComponent(pathname), req, res);
      return;
    }
    if (req.method !== 'GET') {
      if (req.headers['x-pawst'] !== '1') fail(403, 'Blocked request.');
      const origin = req.headers.origin;
      if (origin && !sameSite(origin, req.headers.host)) fail(403, 'Blocked request.');
    }
    let matched = null;
    let params = {};
    for (const candidate of routes) {
      if (candidate.method !== req.method) continue;
      const hit = pathname.match(candidate.regex);
      if (hit) { matched = candidate; params = Object.fromEntries(candidate.keys.map((key, i) => [key, decodeURIComponent(hit[i + 1])])); break; }
    }
    if (!matched) fail(404, 'Not found.');
    seen.route = matched.name;
    seen.external = matched.external;
    seen.quiet = matched.quiet;
    const me = currentUser(req);
    if (matched.auth && !me) fail(401, 'Please sign in first.');
    if (matched.auth === 'admin' && me.role !== 'pawther') fail(403, 'Only PAWTHER can do that.');
    const body = req.method === 'GET' ? {} : await readBody(req, matched.limit || 64_000);
    const ip = clientIp(req);
    const result = await matched.handler({ req, res, params, query: url.searchParams, body, me, ip });
    if (result === RAW) return;
    await sendJson(req, res, 200, result);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : error instanceof URIError ? 400 : 500;
    if (status === 500) log('error', 'unexpected_error', { id: seen.id, route: seen.route, message: error.message, stack: error.stack });
    if (res.headersSent) { res.end(); return; }
    await sendJson(req, res, status, { error: status === 500 ? `Something went wrong in the dreamworld. (Code ${seen.id})` : error.message });
  }
});

server.listen(PORT, HOST, () => {
  markRunning();
  console.log(`\n  🐾 PAWST is live at ${PUBLIC_URL}`);
  console.log(`  Powered by PAWTHER. Pawramedic AI: ${aiEnabled() ? 'on' : 'rules only (set ANTHROPIC_API_KEY to enable)'}\n`);
});

if (SECURE_COOKIE && !TRUST_PROXY) log('warn', 'proxy_not_set', { message: 'PUBLIC_URL uses https but TRUST_PROXY is not set. If a proxy handles https, set TRUST_PROXY=1 so login limits see each visitor.' });

function stop(code) {
  try { flushDb(); } catch (error) { log('error', 'save_failed', { message: error.message }); }
  markStopped();
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { log('info', 'stopped', { signal }); stop(0); });
process.on('uncaughtException', (error) => { log('error', 'crashed', { message: error.message, stack: error.stack }); stop(1); });
server.on('error', (error) => { log('error', 'server_error', { message: error.message }); if (!server.listening) process.exit(1); });
