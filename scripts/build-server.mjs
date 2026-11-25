import esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['server.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: 'dist-server/server.cjs',
  external: ['better-sqlite3', 'vite'],
});

console.log('Built embedded server bundle: dist-server/server.cjs');
