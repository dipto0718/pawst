// Tiny JSON-file datastore. Writes are debounced and atomic (temp file + rename).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);
// Built into Node 24.7 and later. Older versions keep using scrypt.
const argon2Async = crypto.argon2 ? promisify(crypto.argon2) : null;
const ARGON = { memory: 19_456, passes: 2, parallelism: 1 };
const argonKey = (password, nonce, { memory, passes, parallelism }) => argon2Async('argon2id', { message: password, nonce, memory, passes, parallelism, tagLength: 32 });

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.PAWST_DATA_DIR ? path.resolve(process.env.PAWST_DATA_DIR) : path.join(ROOT, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const DB_FILE = path.join(DATA_DIR, 'pawst.json');
const PID_FILE = path.join(DATA_DIR, 'server.pid');

export const uid = (bytes = 9) => crypto.randomBytes(bytes).toString('base64url');

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  if (argon2Async) {
    const key = await argonKey(password, salt, ARGON);
    return ['argon2id', ARGON.memory, ARGON.passes, ARGON.parallelism, salt.toString('hex'), key.toString('hex')].join('$');
  }
  const key = await scryptAsync(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  if (!stored) return false;
  if (stored.startsWith('argon2id$')) {
    if (!argon2Async) throw new Error('This account needs Node 24.7 or later to log in.');
    const [, memory, passes, parallelism, saltHex, keyHex] = stored.split('$');
    const key = await argonKey(password, Buffer.from(saltHex, 'hex'), { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) });
    return crypto.timingSafeEqual(Buffer.from(keyHex, 'hex'), key);
  }
  const [saltHex, keyHex] = stored.split(':');
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

// Accounts created before Argon2id are upgraded the next time they log in.
export const needsRehash = (stored) => Boolean(argon2Async) && !stored.startsWith('argon2id$');

export let db = null;

export function loadDb(seed) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try {
      db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch {
      throw new Error(`The data file ${DB_FILE} is damaged. Run "npm run restore -- latest" to go back to the newest backup.`);
    }
  } else {
    db = {
      users: [], sessions: {}, posts: [], products: [], orders: [], lessons: [],
      caretakers: [], bookings: [], vets: [], consults: [], rooms: {}, sos: [],
      reports: [], matches: [],
    };
    seed(db);
    flushDb();
  }
  return db;
}

// Finds people by id without scanning the whole list for every post and comment.
const userIndex = new Map();
export function userById(id) {
  const hit = userIndex.get(id);
  if (hit) return hit;
  const found = db.users.find((u) => u.id === id);
  if (found) userIndex.set(id, found);
  return found;
}

let timer = null;
let changes = 0;
let saveError = null;
export const changeCount = () => changes;
export const lastSaveError = () => saveError;
export function saveDb() {
  changes += 1;
  clearTimeout(timer);
  timer = setTimeout(trySave, 150);
}
// Antivirus or a full disk can block a save for a moment, so keep the data in memory and try again.
function trySave() {
  try {
    flushDb();
  } catch (error) {
    if (!saveError) console.error(JSON.stringify({ time: new Date().toISOString(), level: 'error', event: 'save_failed', message: error.message }));
    saveError = error.message;
    timer = setTimeout(trySave, 2000);
  }
}

export function flushDb() {
  clearTimeout(timer);
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, DB_FILE);
  saveError = null;
}

export const markRunning = () => fs.writeFileSync(PID_FILE, String(process.pid));
export const markStopped = () => { if (runningServer() === process.pid) fs.rmSync(PID_FILE, { force: true }); };
export function runningServer() {
  let pid;
  try { pid = Number(fs.readFileSync(PID_FILE, 'utf8')); } catch { return null; }
  if (!pid) return null;
  try { process.kill(pid, 0); return pid; } catch (error) { return error.code === 'EPERM' ? pid : null; }
}
