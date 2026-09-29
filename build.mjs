import * as esbuild from 'esbuild';
import { readFileSync } from 'fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));

// Get all dependencies to mark as external
const external = [
  ...Object.keys(pkg.dependencies || {}),
  ...Object.keys(pkg.devDependencies || {}),
];

// Shebang banner so the bin entrypoints are directly executable via npx
const shebang = { js: '#!/usr/bin/env node' };

// Build main entry point
await esbuild.build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'dist/index.js',
  external,
  banner: shebang,
});

// Build setup entry point
await esbuild.build({
  entryPoints: ['src/setup.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'dist/setup.js',
  external,
  banner: shebang,
});

// Build web server entry point
await esbuild.build({
  entryPoints: ['src/web/server.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'dist/web/server.js',
  external,
});

// Eddington-specific addition (not upstream): headless Docker account
// provisioning entry point. See src/provision-account.ts for why this exists.
await esbuild.build({
  entryPoints: ['src/provision-account.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'dist/provision-account.js',
  external,
  banner: shebang,
});

console.log('Build complete!');
