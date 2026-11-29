import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Where global setup saves the demo budget's browser storage. Keyed by
 * base URL so runs against different servers don't share a copy.
 */
export function testBudgetStatePath(baseURL: string) {
  const key = createHash('sha256').update(baseURL).digest('hex').slice(0, 12);
  return path.join(tmpdir(), `actual-e2e-test-budget-${key}.json`);
}
