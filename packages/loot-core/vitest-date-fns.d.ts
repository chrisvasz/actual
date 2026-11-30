// Type declarations for ./vitest-date-fns.mjs (a Node-only test helper).

import type { Plugin } from 'vite';

/** A Vite plugin that resolves `date-fns` to a single-file bundle of it. */
export function dateFnsBundle(): Promise<Plugin>;
