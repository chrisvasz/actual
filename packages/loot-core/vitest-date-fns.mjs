// Test-only: a Vite plugin that points `date-fns` at a single-file bundle of it.
//
// date-fns's index re-exports ~250 modules, and Node takes ~0.6s to load them.
// Vitest isolates each test file in a fresh worker, so every file paid that
// again: about half of loot-core's and desktop-client's test time. One bundled
// file loads in a few milliseconds.
//
// The bundle is built once per date-fns version into node_modules/.cache.

import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'vite';

const require = createRequire(import.meta.url);
const root = path.dirname(fileURLToPath(import.meta.url));

export async function dateFnsBundle() {
  const { version } = require('date-fns/package.json');
  const outDir = path.join(
    root,
    '../../node_modules/.cache/date-fns-bundle',
    version,
  );
  const file = path.join(outDir, 'date-fns.mjs');

  if (!fs.existsSync(file)) {
    // Several test runs can start at once; build into a private directory and
    // move the result into place so none of them sees a half-written file.
    const tmpDir = `${outDir}.${process.pid}.tmp`;
    await build({
      configFile: false,
      logLevel: 'silent',
      build: {
        outDir: tmpDir,
        emptyOutDir: true,
        minify: false,
        lib: {
          // The ES module entry: require.resolve would pick the CommonJS one
          entry: fileURLToPath(import.meta.resolve('date-fns')),
          formats: ['es'],
          fileName: () => 'date-fns.mjs',
        },
      },
    });
    fs.mkdirSync(outDir, { recursive: true });
    fs.renameSync(path.join(tmpDir, 'date-fns.mjs'), file);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // A resolveId hook rather than resolve.alias: this swaps a third-party
  // package for a bundled copy of itself, not a path into our own source
  return {
    name: 'date-fns-bundle',
    enforce: 'pre',
    resolveId: id => (id === 'date-fns' ? file : null),
  };
}
