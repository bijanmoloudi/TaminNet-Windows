import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const rawEdition = String(process.env.TAMINNET_BUILD_EDITION || '').trim().toUpperCase();
const bakedEdition = rawEdition === 'BRANCH' || rawEdition === 'HQ' ? rawEdition : '';
const defineMap = {
  __TAMINNET_BUILD_EDITION__: JSON.stringify(bakedEdition),
};

// 1. Build minified embedded Express + SQLite server bundle (no sourcemaps)
await esbuild.build({
  entryPoints: ['server.ts'],
  bundle: true,
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  platform: 'node',
  format: 'cjs',
  outfile: 'dist-server/server.cjs',
  external: ['vite'],
  define: defineMap,
});

// 2. Build minified Electron main process bundle with compile-time locked edition
await esbuild.build({
  entryPoints: ['electron/main.cjs'],
  bundle: true,
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  platform: 'node',
  format: 'cjs',
  outfile: 'dist-server/electron-main.cjs',
  external: ['electron'],
  define: defineMap,
});

// Copy sql-wasm.wasm alongside server.cjs so Electron packaged EXE loads it offline
const srcWasm = path.resolve('node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const destWasm = path.resolve('dist-server', 'sql-wasm.wasm');
if (fs.existsSync(srcWasm)) {
  fs.copyFileSync(srcWasm, destWasm);
  console.log('Copied sql-wasm.wasm to dist-server/sql-wasm.wasm');
}

console.log(
  `Built minified server & Electron entry bundles (edition=${bakedEdition || 'DEV'}) in dist-server/`
);
