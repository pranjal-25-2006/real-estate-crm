import { open } from './setup.ts';

if (!process.argv.includes('--yes')) {
  console.error(
    'This erases every Plotline record and account in the database, then restores the demo.\n' +
      'To go ahead: npm run reset -- --yes',
  );
  process.exit(1);
}
const { sql } = await open({ erase: true });
await sql.close();
console.log('Demo data and accounts restored.');
