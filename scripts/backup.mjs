import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const dataDir = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const backupDir = process.env.BACKUP_DIR || path.join(dataDir, 'backups');
const keep = Number(process.env.BACKUP_KEEP || 30);
if (!Number.isSafeInteger(keep) || keep < 1) throw Error('BACKUP_KEEP must be a positive integer');
mkdirSync(backupDir, { recursive: true });

const source = path.join(dataDir, 'lumina.db');
if (!existsSync(source)) {
  console.error(`Database not found: ${source}`);
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const target = path.join(backupDir, `lumina-${stamp}.db`);
const db = new DatabaseSync(source);
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
db.close();

const files = readdirSync(backupDir)
  .filter((name) => name.startsWith('lumina-') && name.endsWith('.db'))
  .map((name) => ({ name, path: path.join(backupDir, name), time: statSync(path.join(backupDir, name)).mtimeMs }))
  .sort((a, b) => b.time - a.time);

for (const file of files.slice(keep)) {
  unlinkSync(file.path);
}

console.log(`Backup created: ${target}`);
console.log(`Retention: ${keep} snapshots`);
