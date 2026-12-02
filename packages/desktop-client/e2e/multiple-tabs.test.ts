import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { BrowserContext, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { BudgetPage } from './page-models/budget-page';

const ROOT = path.join(__dirname, '..', '..', '..');
const PASSWORD = 'tabs-e2e-password';

// A sync server of its own, so the test doesn't depend on one running
let server: ChildProcess;
let serverUrl: string;
let dataDir: string;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const address = probe.address();
      probe.close(() =>
        typeof address === 'object' && address
          ? resolve(address.port)
          : reject(new Error('No port')),
      );
    });
  });
}

async function startSyncServer() {
  execFileSync('yarn', ['workspace', '@actual-app/sync-server', 'build'], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  const port = await freePort();
  dataDir = mkdtempSync(path.join(tmpdir(), 'actual-tabs-e2e-'));
  server = spawn(
    process.execPath,
    [path.join(ROOT, 'packages/sync-server/build/app.js')],
    {
      cwd: ROOT,
      env: { ...process.env, ACTUAL_DATA_DIR: dataDir, ACTUAL_PORT: `${port}` },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  await new Promise<void>((resolve, reject) => {
    let output = '';
    const onData = (data: Buffer) => {
      output += data.toString();
      if (output.includes('Listening on')) {
        resolve();
      }
    };
    server.stdout?.on('data', onData);
    server.stderr?.on('data', onData);
    server.once('exit', code =>
      reject(new Error(`Sync server exited (${code}): ${output}`)),
    );
  });
  serverUrl = `http://localhost:${port}`;
  const res = await fetch(`${serverUrl}/account/bootstrap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  expect(res.ok).toBe(true);
}

async function connectToServer(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect to a sync server' }).click();
  const urlInput = page.getByPlaceholder('https://example.com');
  await urlInput.fill(serverUrl);
  await urlInput.press('Enter');
  const passwordInput = page.getByPlaceholder('Password');
  await passwordInput.fill(PASSWORD);
  await passwordInput.press('Enter');
}

async function openBudget(page: Page) {
  await page.goto('/');
  const budgetPage = new BudgetPage(page);
  await budgetPage.waitFor();
  return budgetPage;
}

// The CRDT node id a timestamp was made by
function nodeOf(timestamp: string | undefined) {
  return timestamp?.split('-').pop();
}

// The budget's metadata.json as stored in IndexedDB
function storedMetadata(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('actual');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const store = db.transaction('budgetFiles').objectStore('budgetFiles');
      const keys = await new Promise<IDBValidKey[]>(resolve => {
        const request = store.getAllKeys();
        request.onsuccess = () => resolve(request.result);
      });
      const key = keys.find(k => String(k).endsWith('/metadata.json'));
      if (key == null) {
        return null;
      }
      const bytes = await new Promise<Uint8Array>(resolve => {
        const request = store.get(key);
        request.onsuccess = () => resolve(request.result);
      });
      return JSON.parse(new TextDecoder().decode(bytes));
    } finally {
      db.close();
    }
  });
}

function categoryRow(budgetPage: BudgetPage, name: string) {
  return budgetPage.budgetTable
    .getByTestId('row')
    .filter({ hasText: name })
    .first();
}

test.describe('A budget open in two tabs', () => {
  let context: BrowserContext;

  test.beforeAll(async () => {
    await startSyncServer();
  });

  test.afterAll(() => {
    server?.kill();
    if (dataDir) {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  test.afterEach(async () => {
    await context?.close();
  });

  test('tabs share changes through the server, and a tab with unsent changes asks before closing', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    context = await browser.newContext();

    // Tab A: connect to the server and create a synced budget
    const pageA = await context.newPage();
    await connectToServer(pageA);
    await pageA.getByRole('button', { name: 'Start budgeting' }).click();
    const budgetA = new BudgetPage(pageA);
    await budgetA.waitFor();
    await expect(pageA.getByText('Synced')).toBeVisible();
    const nodeA = nodeOf((await storedMetadata(pageA))?.lastSyncedTimestamp);
    expect(nodeA).toMatch(/^[0-9a-f]{16}$/i);

    // Tab B opens the same budget (in memory)
    const pageB = await context.newPage();
    const budgetB = await openBudget(pageB);

    // B's prefs, synced under its own node id, stay out of storage
    await expect(pageB.getByText('Synced')).toBeVisible();
    expect(nodeOf((await storedMetadata(pageA))?.lastSyncedTimestamp)).toBe(
      nodeA,
    );

    // Edits reach the other tab both ways
    await budgetB.setBudgetedAmount('Food', '123');
    await expect(categoryRow(budgetA, 'Food')).toContainText('123.00', {
      timeout: 20_000,
    });
    await budgetA.setBudgetedAmount('Bills', '67');
    await expect(categoryRow(budgetB, 'Bills')).toContainText('67.00', {
      timeout: 20_000,
    });

    // B can't reach the server and makes an edit: closing asks first
    await pageB.route('**/sync/sync', route => route.abort());
    await budgetB.setBudgetedAmount('General', '45');
    await expect(pageB.getByText('Offline')).toBeVisible({ timeout: 20_000 });
    const dialog = pageB.waitForEvent('dialog');
    await pageB.close({ runBeforeUnload: true });
    const prompt = await dialog;
    expect(prompt.type()).toBe('beforeunload');
    await prompt.dismiss();
    expect(pageB.isClosed()).toBe(false);

    // Once it's back online, the edit goes out and B closes without asking
    await pageB.unroute('**/sync/sync');
    // (The app syncs again when the tab comes back into view)
    await pageB.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    );
    await expect(categoryRow(budgetA, 'General')).toContainText('45.00', {
      timeout: 20_000,
    });
    await expect(pageB.getByText('Synced')).toBeVisible({ timeout: 20_000 });
    pageB.on('dialog', () => {
      throw new Error('Asked before closing a synced tab');
    });
    await pageB.close({ runBeforeUnload: true });
    await expect.poll(() => pageB.isClosed()).toBe(true);

    // Nothing B did was stored
    const stored = await storedMetadata(pageA);
    expect(stored?.resetClock).not.toBe(true);
    expect(nodeOf(stored?.lastSyncedTimestamp)).toBe(nodeA);
  });
});
