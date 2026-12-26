// npm run restore            lists backups
// npm run restore -- latest  restores the newest one (or give a file name from the list)
import { DB_FILE, runningServer } from './store.js';
import { BACKUP_DIR, listBackups, restoreBackup } from './backup.js';

const names = listBackups();
const wanted = process.argv[2];
if (!names.length) {
  console.log(`No backups found in ${BACKUP_DIR}`);
} else if (!wanted) {
  console.log(`Backups in ${BACKUP_DIR}, newest first:\n${names.map((n) => `  ${n}`).join('\n')}\n\nTo restore the newest: npm run restore -- latest`);
} else {
  const name = wanted === 'latest' ? names[0] : wanted;
  const pid = runningServer();
  if (!names.includes(name)) { console.error('That backup is not in the list. Run "npm run restore" to see them.'); process.exitCode = 1; }
  else if (pid && process.argv[3] !== '--force') { console.error(`PAWST looks like it is still running (process ${pid}). Stop it first, or it would overwrite the restored data. If it is not running, add --force.`); process.exitCode = 1; }
  else {
    const result = restoreBackup(name, DB_FILE);
    console.log(`Restored ${name}: ${result.users} Pawfiles and ${result.posts} posts. Everyone will need to log in again.`);
    if (result.kept) console.log(`The data from before the restore was kept at ${result.kept}`);
    if (result.missing.length) console.log(`${result.missing.length} photo(s) were not in the backup.`);
  }
}
