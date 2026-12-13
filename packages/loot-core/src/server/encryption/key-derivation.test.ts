import { pbkdf2Sync } from 'node:crypto';

// The '#server/...' alias resolves to the Node implementation in tests; the
// relative import is the Web Crypto implementation used in the browser.
import * as nodeInternals from '#server/encryption/encryption-internals';

import * as browserInternals from './encryption-internals';
import { PBKDF2_ITERATIONS } from './key-derivation';

describe('key derivation', () => {
  const secret = 'mypassword';
  const salt = 'salt';
  const expected = pbkdf2Sync(
    secret,
    salt,
    PBKDF2_ITERATIONS,
    32,
    'sha512',
  ).toString('base64');

  test('uses at least the OWASP PBKDF2-SHA512 work factor', () => {
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(210_000);
  });

  test('browser and node derive the same key', async () => {
    const browserKey = await browserInternals.createKey({ secret, salt });
    const nodeKey = await nodeInternals.createKey({ secret, salt });

    expect(browserKey.base64).toBe(expected);
    expect(nodeKey.base64).toBe(expected);
  });
});
