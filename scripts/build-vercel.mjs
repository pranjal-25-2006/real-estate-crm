// Writes the public demo in Vercel's Build Output format: the client as static files and the API as one function.
// https://vercel.com/docs/build-output-api
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { build as bundle } from 'esbuild';
import { build } from 'vite';

const out = '.vercel/output',
  fn = `${out}/functions/api.func`;
await rm(out, { recursive: true, force: true });
await build({ configFile: 'web/vite.config.ts' });
await mkdir(fn, { recursive: true });
await cp('dist', `${out}/static`, { recursive: true });
await bundle({
  entryPoints: ['server/vercel.ts'],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  legalComments: 'none',
  external: ['pg-native'],
  // Some packages are CommonJS inside and expect these to exist.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url), __filename = import.meta.filename, __dirname = import.meta.dirname;",
  },
});
await cp('server/schema.sql', `${fn}/schema.sql`); // read when the function starts
await writeFile(
  `${fn}/.vc-config.json`,
  JSON.stringify(
    {
      runtime: 'nodejs24.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      supportsResponseStreaming: true,
      maxDuration: 60,
      regions: [process.env.FUNCTION_REGION ?? 'sin1'], // Singapore, beside the database. Each request makes several queries, so the distance matters.
    },
    null,
    2,
  ),
);
const security = {
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
};
await writeFile(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '/api(/.*)?', dest: '/api' },
        {
          src: '/assets/(.*)',
          headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
          continue: true,
        },
        { src: '/(.*)', headers: security, continue: true },
        { handle: 'filesystem' },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log(`Wrote ${out}`);
