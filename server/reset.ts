import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';

const dataDir = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const dbFile = path.join(dataDir, 'lumina.db');
for (const suffix of ['', '-wal', '-shm']) {
  const file = dbFile + suffix;
  if (existsSync(file)) rmSync(file);
}
console.log('Database reset. Run `pnpm db:seed` or start the server to reseed.');
