// Automatic backups of the data file and photos. Restore with: npm run restore
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DATA_DIR, UPLOAD_DIR, changeCount, db } from './store.js';

export const BACKUP_DIR = process.env.PAWST_BACKUP_DIR ? path.resolve(process.env.PAWST_BACKUP_DIR) : path.join(DATA_DIR, 'backups');
const PHOTO_DIR = path.join(BACKUP_DIR, 'uploads');
const EVERY_MS = Math.max(1, Number(process.env.PAWST_BACKUP_HOURS) || 6) * 3_600_000;
const NAME = /^pawst-(\d{4}-\d{2}-\d{2})T[\d-]+Z\.json\.gz$/;
const KEEP_RECENT = 8;
const KEEP_DAYS = 30;

export const listBackups = () => (fs.existsSync(BACKUP_DIR) ? fs.readdirSync(BACKUP_DIR).filter((f) => NAME.test(f)).sort().reverse() : []);
export const readBackup = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(BACKUP_DIR, name))).toString('utf8'));
const files = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);

let savedAt = -1;
export function createBackup() {
  fs.mkdirSync(PHOTO_DIR, { recursive: true });
  const photos = files(UPLOAD_DIR);
  const have = new Set(files(PHOTO_DIR));
  for (const photo of photos) if (!have.has(photo)) fs.copyFileSync(path.join(UPLOAD_DIR, photo), path.join(PHOTO_DIR, photo));
  const createdAt = new Date().toISOString();
  const name = `pawst-${createdAt.replace(/[:.]/g, '-')}.json.gz`;
  const version = changeCount();
  // Sessions are left out, so restoring never revives an old login.
  const packed = zlib.gzipSync(JSON.stringify({ version: 1, createdAt, photos, db: { ...db, sessions: {} } }));
  const target = path.join(BACKUP_DIR, name);
  fs.writeFileSync(`${target}.tmp`, packed);
  fs.renameSync(`${target}.tmp`, target);
  savedAt = version;
  prune();
  return { name, createdAt, bytes: packed.length };
}

// Keeps the newest few plus the last one of each day, then drops photos no kept backup needs.
export function backupsToKeep(names) {
  const keep = new Set(names.slice(0, KEEP_RECENT));
  const days = new Set();
  for (const name of names) {
    const day = name.match(NAME)[1];
    if (days.size < KEEP_DAYS && !days.has(day)) { days.add(day); keep.add(name); }
  }
  return keep;
}
function prune() {
  const names = listBackups();
  const keep = backupsToKeep(names);
  const needed = new Set();
  for (const name of names) {
    if (!keep.has(name)) { fs.rmSync(path.join(BACKUP_DIR, name), { force: true }); continue; }
    for (const photo of readBackup(name).photos) needed.add(photo);
  }
  for (const photo of files(PHOTO_DIR)) if (!needed.has(photo)) fs.rmSync(path.join(PHOTO_DIR, photo), { force: true });
}

export function lastBackup() {
  const [name] = listBackups();
  if (!name) return null;
  const { mtimeMs, size } = fs.statSync(path.join(BACKUP_DIR, name));
  return { name, at: mtimeMs, bytes: size, count: listBackups().length };
}

export function startBackups(onError, onDone) {
  const check = () => {
    try {
      const last = lastBackup();
      if (last && (Date.now() - last.at < EVERY_MS || savedAt === changeCount())) return;
      onDone(createBackup());
    } catch (error) { onError(error); }
  };
  check();
  setInterval(check, 600_000).unref();
}

export function restoreBackup(name, dataFile) {
  const backup = readBackup(name);
  if (backup.version !== 1 || !Array.isArray(backup.db?.users) || !Array.isArray(backup.db?.posts)) throw new Error('That backup is not valid.');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  let kept = null;
  if (fs.existsSync(dataFile)) {
    kept = path.join(DATA_DIR, `pawst.before-restore-${Date.now()}.json`);
    fs.copyFileSync(dataFile, kept);
  }
  const missing = [];
  for (const photo of backup.photos) {
    const target = path.join(UPLOAD_DIR, path.basename(photo));
    if (fs.existsSync(target)) continue;
    const source = path.join(PHOTO_DIR, path.basename(photo));
    if (fs.existsSync(source)) fs.copyFileSync(source, target); else missing.push(photo);
  }
  fs.writeFileSync(`${dataFile}.restore.tmp`, JSON.stringify(backup.db));
  fs.renameSync(`${dataFile}.restore.tmp`, dataFile);
  return { kept, missing, users: backup.db.users.length, posts: backup.db.posts.length };
}
