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

  test("tabs share changes through the server, and a closed tab's unsent change isn't lost", async ({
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

    // Tab B opens the same budget (from its own copy)
    const pageB = await context.newPage();
    const budgetB = await openBudget(pageB);

    // An edit in B reaches A
    await budgetB.setBudgetedAmount('Food', '123');
    await expect(categoryRow(budgetA, 'Food')).toContainText('123.00', {
      timeout: 20_000,
    });

    // B can't reach the server, makes an edit and closes
    await pageB.route('**/sync/sync', route => route.abort());
    await budgetB.setBudgetedAmount('General', '45');
    await expect(categoryRow(budgetB, 'General')).toContainText('45.00');
    await expect(pageB.getByText('Offline')).toBeVisible({ timeout: 20_000 });
    await expect(categoryRow(budgetA, 'General')).not.toContainText('45.00');
    await pageB.close();

    // A takes the closed tab's change over
    await expect(categoryRow(budgetA, 'General')).toContainText('45.00', {
      timeout: 20_000,
    });

    // ...and sends it on: another device downloads the budget with it
    const otherDevice = await browser.newContext();
    try {
      const pageD = await otherDevice.newPage();
      await connectToServer(pageD);
      await pageD.getByText('My Finances').click();
      const budgetD = new BudgetPage(pageD);
      await budgetD.waitFor();
      await expect(categoryRow(budgetD, 'General')).toContainText('45.00', {
        timeout: 20_000,
      });
      await expect(categoryRow(budgetD, 'Food')).toContainText('123.00');
    } finally {
      await otherDevice.close();
    }
  });
});
