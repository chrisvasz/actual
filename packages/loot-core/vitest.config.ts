import { availableParallelism } from 'node:os';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./src/mocks/setup.ts'],
    exclude: [
      'src/platform/server/sqlite/index.test.ts',
      'src/platform/server/fs/index.test.ts',
      'src/platform/server/persistence/index.test.ts',
      'node_modules',
    ],
    onConsoleLog(log: string, type: 'stdout' | 'stderr'): boolean | void {
      // print only console.error
      return type === 'stderr';
    },
    // CI gives these tests a runner of their own, so use all of it
    maxWorkers: process.env.CI ? availableParallelism() : 2,
    reporters: process.env.CI
      ? [
          'default',
          [
            'junit',
            {
              outputFile: './test-results/junit-node.xml',
              suiteName: 'loot-core (node)',
            },
          ],
        ]
      : ['default'],
  },
  ssr: {
    resolve: { conditions: ['node-test', 'module', 'node', 'development'] },
  },
  resolve: {
    conditions: ['node-test', 'module', 'browser', 'development'],
  },
});
