import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

await esbuild.build({
  entryPoints: ['server.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: 'dist-server/server.cjs',
  external: ['vite'],
});

// Copy sql-wasm.wasm alongside server.cjs so Electron packaged EXE loads it offline
const srcWasm = path.resolve('node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const destWasm = path.resolve('dist-server', 'sql-wasm.wasm');
if (fs.existsSync(srcWasm)) {
  fs.copyFileSync(srcWasm, destWasm);
  console.log('Copied sql-wasm.wasm to dist-server/sql-wasm.wasm');
}

console.log('Built embedded server bundle: dist-server/server.cjs');
