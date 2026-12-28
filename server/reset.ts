import { rmSync } from 'node:fs';
import { open } from './setup.ts';

const path = process.env.DB_PATH ?? 'data/plotline.db';
for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, { force: true });
open();
console.log('Demo data and accounts restored.');
