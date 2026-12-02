// @ts-strict-ignore
import * as CRDT from '@actual-app/crdt';

import { createTestBudget } from '#mocks/budget';
import { captureBreadcrumb, captureException } from '#platform/exceptions';
import * as asyncStorage from '#platform/server/asyncStorage';
import * as fs from '#platform/server/fs';
import { logger } from '#platform/server/log';
import * as persistence from '#platform/server/persistence';
import { createApp } from '#server/app';
import * as budget from '#server/budget/base';
import {
  loadBudgetState,
  reloadBudgetState,
  unloadBudgetState,
} from '#server/budget/state';
import { clearQueryCells } from '#server/cells/query-cells';
import * as cloudStorage from '#server/cloud-storage';
import * as db from '#server/db';
import * as mappings from '#server/db/mappings';
import { handleBudgetImport } from '#server/importers';
import type { ImportableBudgetType } from '#server/importers';
import { notifyBudgetChanges, notifyChanges } from '#server/live-reads';
import { app as mainApp } from '#server/main-app';
import { mutator } from '#server/mutators';
import * as prefs from '#server/prefs';
import { getServer } from '#server/server-config';
import {
  clearFullSyncTimeout,
  fullSync,
  initialFullSync,
  resumeFullSync,
  setSyncingMode,
  stopFullSync,
} from '#server/sync';
import * as syncMigrations from '#server/sync/migrate';
import { replayPendingMessages } from '#server/sync/replay';
import * as rules from '#server/transactions/transaction-rules';
import { clearUndo } from '#server/undo';
import { updateVersion } from '#server/update';
import {
  idFromBudgetName,
  uniqueBudgetName,
  validateBudgetName,
} from '#server/util/budget-name';
import * as Platform from '#shared/platform';
import type { Budget } from '#types/budget';

import {
  loadBackup as _loadBackup,
  makeBackup as _makeBackup,
  getAvailableBackups,
  startBackupService,
  stopBackupService,
} from './backups';
import * as tabCopies from './tab-copies';

const DEMO_BUDGET_ID = '_demo-budget';
const TEST_BUDGET_ID = '_test-budget';

export type BudgetFileHandlers = {
  'validate-budget-name': typeof handleValidateBudgetName;
  'unique-budget-name': typeof handleUniqueBudgetName;
  'get-budgets': typeof getBudgets;
  'get-remote-files': typeof getRemoteFiles;
  'recompute-budget': typeof recomputeBudget;
  'upload-budget': typeof uploadBudget;
  'download-budget': typeof downloadBudget;
  'sync-budget': typeof syncBudget;
  'load-budget': typeof loadBudget;
  'create-demo-budget': typeof createDemoBudget;
  'close-budget': typeof closeBudget;
  'delete-budget': typeof deleteBudget;
  'duplicate-budget': typeof duplicateBudget;
  'create-budget': typeof createBudget;
  'import-budget': typeof importBudget;
  'export-budget': typeof exportBudget;
  'upload-file-web': typeof uploadFileWeb;
  'backups-get': typeof getBackups;
  'backup-load': typeof loadBackup;
  'backup-make': typeof makeBackup;
  'get-last-opened-backup': typeof getLastOpenedBackup;
};

// Opening and closing budgets swaps global state (prefs, the database,
// services), so these handlers run one at a time: a request waits for the
// one in flight, e.g. opening a budget while the last one is still
// auto-opening at startup. Internal calls use the functions directly, so
// handlers that call each other don't wait on themselves.
let lifecycle: Promise<unknown> = Promise.resolve();

function oneAtATime<Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
): (...args: Args) => Promise<Result> {
  return (...args) => {
    const result = lifecycle.then(() => fn(...args));
    lifecycle = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
}

export const app = createApp<BudgetFileHandlers>();
app.method('validate-budget-name', handleValidateBudgetName);
app.method('unique-budget-name', handleUniqueBudgetName);
app.method('get-budgets', getBudgets);
app.method('get-remote-files', getRemoteFiles);
app.method('recompute-budget', mutator(recomputeBudget));
app.method('upload-budget', uploadBudget);
app.method('download-budget', oneAtATime(downloadBudget));
app.method('sync-budget', syncBudget);
app.method('load-budget', oneAtATime(loadBudget));
app.method('create-demo-budget', oneAtATime(createDemoBudget));
app.method('close-budget', oneAtATime(closeBudget));
app.method('delete-budget', oneAtATime(deleteBudget));
app.method('duplicate-budget', oneAtATime(duplicateBudget));
app.method('create-budget', oneAtATime(createBudget));
app.method('import-budget', importBudget);
app.method('export-budget', exportBudget);
app.method('upload-file-web', uploadFileWeb);
app.method('backups-get', getBackups);
app.method('backup-load', loadBackup);
app.method('backup-make', makeBackup);
app.method('get-last-opened-backup', getLastOpenedBackup);

async function handleValidateBudgetName({ name }: { name: string }) {
  return validateBudgetName(name);
}

async function handleUniqueBudgetName({ name }: { name: string }) {
  return uniqueBudgetName(name);
}

async function getBudgets() {
  // Another tab may have added or removed budgets
  await fs.rescan();
  const paths = await fs.listDir(fs.getDocumentDir());
  const budgets: (Budget | null)[] = await Promise.all(
    paths.map(async name => {
      const prefsPath = fs.join(fs.getDocumentDir(), name, 'metadata.json');
      if (await fs.exists(prefsPath)) {
        let prefs;
        try {
          prefs = JSON.parse(await fs.readFile(prefsPath));
        } catch (e) {
          logger.log('Error parsing metadata:', e.stack);
          return null;
        }

        // We treat the directory name as the canonical id so that if
        // the user moves it around/renames/etc, nothing breaks. The
        // id is stored in prefs just for convenience (and the prefs
        // will always update to the latest given id)
        if (name !== DEMO_BUDGET_ID) {
          return {
            id: name,
            ...(prefs.cloudFileId ? { cloudFileId: prefs.cloudFileId } : {}),
            ...(prefs.encryptKeyId ? { encryptKeyId: prefs.encryptKeyId } : {}),
            ...(prefs.groupId ? { groupId: prefs.groupId } : {}),
            name: prefs.budgetName || '(no name)',
          } satisfies Budget;
        }
      }

      return null;
    }),
  );

  return budgets.filter(Boolean) as Budget[];
}

async function getRemoteFiles() {
  return cloudStorage.listRemoteFiles();
}

async function recomputeBudget() {
  reloadBudgetState();
}

async function uploadBudget({ id }: { id?: Budget['id'] } = {}): Promise<{
  error?: { reason: string };
}> {
  if (id) {
    if (prefs.getPrefs()) {
      throw new Error('upload-budget: id given but prefs already loaded');
    }

    await prefs.loadPrefs(id);
  }

  try {
    await cloudStorage.upload();
  } catch (e) {
    logger.log(e);
    if (e.type === 'FileUploadError') {
      return { error: e };
    }
    captureException(e);
    return { error: { reason: 'internal' } };
  } finally {
    if (id) {
      prefs.unloadPrefs();
    }
  }

  return {};
}

async function downloadBudget({
  cloudFileId,
  localId,
}: {
  cloudFileId: Budget['cloudFileId'];
  localId?: Budget['id'];
}): Promise<{ id?: Budget['id']; error?: { reason: string; meta?: unknown } }> {
  let result;
  if (localId && (await tabCopies.isOpenInAnotherTab(localId))) {
    return { error: { reason: 'budget-open-in-another-tab' } };
  }
  try {
    if (localId) {
      await closeBudget();
    }
    result = await cloudStorage.download(cloudFileId, localId);
  } catch (e) {
    if (e.type === 'FileDownloadError') {
      if (e.reason === 'file-exists' && e.meta.id) {
        await prefs.loadPrefs(e.meta.id);
        const name = prefs.getPrefs().budgetName;
        prefs.unloadPrefs();

        e.meta = { ...e.meta, name };
      }

      return { error: e };
    } else {
      captureException(e);
      return { error: { reason: 'internal' } };
    }
  }

  const id = result.id;
  await closeBudget();
  await loadBudget({ id });
  result = await syncBudget();

  if (result.error) {
    return result;
  }
  return { id };
}

// open and sync, but don't close
async function syncBudget() {
  setSyncingMode('enabled');
  const result = await initialFullSync();

  return result;
}

async function loadBudget({ id }: { id: Budget['id'] }) {
  const currentPrefs = prefs.getPrefs();

  if (currentPrefs) {
    if (currentPrefs.id === id) {
      // If it's already loaded, do nothing
      return {};
    } else {
      // Otherwise, close the currently loaded budget
      await closeBudget();
    }
  }

  const res = await _loadBudget(id);

  return res;
}

async function createDemoBudget() {
  // Make sure the read only flag isn't leftover (normally it's
  // reset when signing in, but you don't have to sign in for the
  // demo budget)
  await asyncStorage.setItem('readOnly', '');

  return createBudget({
    budgetName: 'Demo Budget',
    testMode: true,
    testBudgetId: DEMO_BUDGET_ID,
  });
}

async function closeBudget() {
  // A tab with the budget in memory loses what it hasn't sent once the
  // budget closes
  if (tabCopies.isInMemory() && !tabCopies.isFullySynced()) {
    try {
      await fullSync();
    } catch (e) {
      captureException(e);
    }
  }
  await stopFullSync();
  try {
    return await unloadBudget();
  } finally {
    resumeFullSync();
  }
}

async function unloadBudget() {
  captureBreadcrumb({ message: 'Closing budget' });

  unloadBudgetState();
  clearQueryCells();

  clearFullSyncTimeout();
  await mainApp.stopServices();

  try {
    // Wait for the last commits to reach storage
    await persistence.flush();
  } catch (e) {
    captureException(e);
  }
  db.closeDatabase();
  // A sync started while the next budget loads must find syncing off until
  // `_loadBudget` turns it back on, or it would apply this budget's clock
  // to that one. Not earlier: edits made while closing must still be logged
  setSyncingMode('disabled');
  notifyChanges('all');

  try {
    await asyncStorage.setItem('lastBudget', '');
  } catch {
    // This might fail if we are shutting down after failing to load a
    // budget. We want to unload whatever has already been loaded but
    // be resilient to anything failing
  }

  prefs.unloadPrefs();
  // After the prefs go: nothing may save a tab's in-memory prefs over the
  // budget's own once it lets go of it
  tabCopies.releaseBudget();

  stopBackupService();
  return 'ok';
}

async function deleteBudget({
  id,
  cloudFileId,
}: {
  id?: Budget['id'];
  cloudFileId?: Budget['cloudFileId'];
}) {
  // If it's a cloud file, you can delete it from the server by
  // passing its cloud id
  if (cloudFileId) {
    await cloudStorage.removeFile(cloudFileId).catch(() => {
      // Ignore errors
    });
  }

  // If a local file exists, you can delete it by passing its local id
  if (id) {
    if (prefs.getPrefs()?.id === id) {
      await closeBudget();
    }
    if (await tabCopies.isOpenInAnotherTab(id)) {
      return 'fail';
    }
    try {
      const budgetDir = fs.getBudgetDir(id);
      await fs.removeDirRecursively(budgetDir);
    } catch {
      return 'fail';
    }
  }

  return 'ok';
}

async function duplicateBudget({
  id,
  newName,
  cloudSync,
  open,
}: {
  id: Budget['id'];
  newName: Budget['name'];
  cloudSync: boolean;
  open: 'none' | 'original' | 'copy';
}): Promise<Budget['id']> {
  const { valid, message } = await validateBudgetName(newName);
  if (!valid) throw new Error(message);

  const budgetDir = fs.getBudgetDir(id);

  const newId = await idFromBudgetName(newName);

  // copy metadata from current budget
  // replace id with new budget id and budgetName with new budget name
  const metadataText = await fs.readFile(fs.join(budgetDir, 'metadata.json'));
  const metadata = JSON.parse(metadataText);
  metadata.id = newId;
  metadata.budgetName = newName;
  [
    'cloudFileId',
    'groupId',
    'lastUploaded',
    'encryptKeyId',
    'lastSyncedTimestamp',
  ].forEach(item => {
    if (metadata[item]) delete metadata[item];
  });

  try {
    const newBudgetDir = fs.getBudgetDir(newId);
    await fs.mkdir(newBudgetDir);

    // write metadata for new budget
    await fs.writeFile(
      fs.join(newBudgetDir, 'metadata.json'),
      JSON.stringify(metadata),
    );

    await fs.copyFile(
      fs.join(budgetDir, 'db.sqlite'),
      fs.join(newBudgetDir, 'db.sqlite'),
    );
  } catch (error) {
    // Clean up any partially created files
    try {
      const newBudgetDir = fs.getBudgetDir(newId);
      if (await fs.exists(newBudgetDir)) {
        await fs.removeDirRecursively(newBudgetDir);
      }
    } catch {} // Ignore cleanup errors
    throw new Error(`Failed to duplicate budget file: ${error.message}`);
  }

  // load in and validate
  const { error } = await _loadBudget(newId);
  if (error) {
    logger.log('Error duplicating budget: ' + error);
    return error;
  }

  if (cloudSync) {
    try {
      await cloudStorage.upload();
    } catch (error) {
      logger.warn('Failed to sync duplicated budget to cloud:', error);
      // Ignore any errors uploading. If they are offline they should
      // still be able to create files.
    }
  }

  await closeBudget();
  if (open === 'original') await _loadBudget(id);
  if (open === 'copy') await _loadBudget(newId);

  return newId;
}

async function createBudget({
  budgetName,
  avoidUpload,
  testMode,
  testBudgetId,
}: {
  budgetName?: Budget['name'];
  avoidUpload?: boolean;
  testMode?: boolean;
  testBudgetId?: Budget['name'];
} = {}) {
  let id;
  if (testMode) {
    budgetName = budgetName || 'Test Budget';
    id = testBudgetId || TEST_BUDGET_ID;

    // Its files can't be replaced under another tab that has it open
    if (await tabCopies.isOpenInAnotherTab(id)) {
      return { error: 'budget-open-in-another-tab' as const };
    }
    if (await fs.exists(fs.getBudgetDir(id))) {
      // Close the budget first if it's currently loaded, so the
      // database is properly shut down before we remove its files.
      if (prefs.getPrefs()?.id === id) {
        await closeBudget();
      }
      await fs.removeDirRecursively(fs.getBudgetDir(id));
    }
  } else {
    // Generate budget name if not given
    if (!budgetName) {
      budgetName = await uniqueBudgetName();
    }

    id = await idFromBudgetName(budgetName);
  }

  const budgetDir = fs.getBudgetDir(id);
  await fs.mkdir(budgetDir);

  // Create the initial database
  await fs.copyFile(fs.bundledDatabasePath, fs.join(budgetDir, 'db.sqlite'));

  // Create the initial prefs file
  await fs.writeFile(
    fs.join(budgetDir, 'metadata.json'),
    JSON.stringify(prefs.getDefaultPrefs(id, budgetName)),
  );

  // Load it in
  const { error } = await _loadBudget(id);
  if (error) {
    logger.log('Error creating budget: ' + error);
    return { error };
  }

  if (!avoidUpload && !testMode) {
    try {
      await cloudStorage.upload();
    } catch {
      // Ignore any errors uploading. If they are offline they should
      // still be able to create files.
    }
  }

  if (testMode) {
    await createTestBudget(mainApp.handlers);
  }

  return {};
}

async function importBudget({
  filepath,
  buffer,
  filename,
  type,
}: {
  type: ImportableBudgetType;
  /** Path to the file to import, on the engine's filesystem. */
  filepath?: string;
  /** Raw contents of the file to import; alternative to `filepath`. */
  buffer?: ArrayBuffer;
  /**
   * Original name of the imported file; only used together with `buffer`.
   */
  filename?: string;
}): Promise<{ error?: string; meta?: unknown; id?: string }> {
  try {
    let contents: Buffer;
    let name: string;
    if (filepath != null) {
      if (!(await fs.exists(filepath))) {
        throw new Error(`File not found at the provided path: ${filepath}`);
      }

      contents = Buffer.from(await fs.readFile(filepath, 'binary'));
      name = filepath;
    } else if (buffer != null) {
      contents = Buffer.from(buffer);
      name = filename || 'budget-import';
    } else {
      throw new Error('Either `filepath` or `buffer` must be given');
    }

    const results = await handleBudgetImport(type, name, contents);
    if (results && results.error) {
      return results;
    }
    // A successful import leaves the imported budget loaded
    return { id: prefs.getPrefs()?.id };
  } catch (err) {
    // Wrap instead of mutating: some errors (e.g. DOMException) have a
    // getter-only `message`, and assigning to it throws a TypeError
    captureException(
      new Error('Error importing budget: ' + err?.message, { cause: err }),
    );
    return { error: 'internal-error' };
  }
}

async function exportBudget() {
  try {
    const exported = await cloudStorage.exportBuffer();
    return {
      data: exported?.data ?? null,
      warnings: exported?.warnings ?? [],
    };
  } catch (err) {
    // Wrap instead of mutating: some errors (e.g. DOMException) have a
    // getter-only `message`, and assigning to it throws a TypeError
    captureException(
      new Error('Error exporting budget: ' + err?.message, { cause: err }),
    );
    return { error: 'internal-error' };
  }
}

async function _loadBudget(id: Budget['id']): Promise<{
  error?:
    | 'budget-not-found'
    | 'loading-budget'
    | 'out-of-sync-migrations'
    | 'out-of-sync-data'
    | 'opening-budget'
    | 'budget-open-in-another-tab';
}> {
  let dir: string;
  try {
    dir = fs.getBudgetDir(id);
  } catch (e) {
    captureException(
      new Error('`getBudgetDir` failed in `loadBudget`: ' + e.message),
    );
    return { error: 'budget-not-found' };
  }

  captureBreadcrumb({ message: 'Loading budget ' + dir });

  if (!(await fs.exists(dir))) {
    captureException(new Error('budget directory does not exist'));
    return { error: 'budget-not-found' };
  }

  // Another tab may have the budget open; then this one opens it in memory
  try {
    const claim = await tabCopies.claimBudget(id);
    if (claim === 'open-in-another-tab') {
      return { error: 'budget-open-in-another-tab' };
    }
  } catch (e) {
    captureException(e);
    tabCopies.releaseBudget();
    return { error: 'opening-budget' };
  }

  try {
    await prefs.loadPrefs(id);
    await db.openDatabase(id);
  } catch (e) {
    captureBreadcrumb({ message: 'Error loading budget ' + id });
    captureException(e);
    await closeBudget();
    return { error: 'opening-budget' };
  }

  // Older versions didn't tag the file with the current user, so do
  // so now
  if (!prefs.getPrefs().userId) {
    const userId = await asyncStorage.getItem('user-token');
    await prefs.savePrefs({ userId });
  }

  try {
    await updateVersion();
  } catch (e) {
    logger.warn('Error updating', e);
    let result;
    if (e.message.includes('out-of-sync-migrations')) {
      result = { error: 'out-of-sync-migrations' };
    } else if (e.message.includes('out-of-sync-data')) {
      result = { error: 'out-of-sync-data' };
    } else {
      captureException(e);
      logger.info('Error updating budget ' + id, e);
      logger.log('Error updating budget', e);
      result = { error: 'loading-budget' };
    }

    await closeBudget();
    return result;
  }

  try {
    // Apply sync messages deferred from a newer app version, now that
    // migrations have run. Skipped without a sync server: serverless
    // edits aren't in the crdt log, so replay couldn't tell whether a
    // pending value is stale.
    if (getServer()) {
      replayPendingMessages();
    }
  } catch (e) {
    // Failing to replay shouldn't block loading the budget; the
    // messages stay pending
    captureException(e);
  }

  db.loadClock();

  const loadedClock = CRDT.getClock().timestamp.toString();
  if (prefs.getPrefs().resetClock) {
    // If we need to generate a fresh clock, we need to generate a new
    // client id. This happens when the database is transferred to a
    // new device.
    //
    // TODO: The client id should be stored elsewhere. It shouldn't
    // work this way, but it's fine for now.
    CRDT.getClock().timestamp.setNode(CRDT.makeClientId());
    db.runQuery(
      'INSERT OR REPLACE INTO messages_clock (id, clock) VALUES (1, ?)',
      [CRDT.serializeClock(CRDT.getClock())],
    );
  }

  // After migrations, so new tables and indexes get stats too. The
  // write is saved with the flush below.
  try {
    db.optimizeDatabase();
  } catch (e) {
    // Stale stats only cost speed, so they shouldn't block loading
    captureException(e);
  }

  // Make migrations and the clock setup durable before anything builds
  // on them. If that fails, don't open.
  try {
    await persistence.flush();
  } catch (e) {
    captureException(e);
    await closeBudget();
    return { error: 'opening-budget' };
  }

  // Only now that the new client id is saved: losing it after clearing
  // the flag would leave this device sending messages as the one the
  // file came from
  if (prefs.getPrefs().resetClock) {
    // A tab with the budget in memory has sent as much as the budget it
    // loaded, under its new node id
    const isSynced =
      tabCopies.isInMemory() &&
      prefs.getPrefs().lastSyncedTimestamp === loadedClock;
    await prefs.savePrefs({
      resetClock: false,
      ...(isSynced
        ? { lastSyncedTimestamp: CRDT.getClock().timestamp.toString() }
        : {}),
    });
  }

  if (!Platform.isBrowser && process.env.NODE_ENV !== 'test') {
    startBackupService(id);
  }

  try {
    clearQueryCells();
    await loadBudgetState(notifyBudgetChanges);
  } catch (e) {
    captureException(e);
    await closeBudget();
    return { error: 'opening-budget' };
  }

  await budget.createAllBudgets();

  // Load all the in-memory state
  mappings.loadMappings();
  rules.loadRules();
  syncMigrations.listen();
  mainApp.startServices();

  clearUndo();

  // Ensure that syncing is enabled
  if (process.env.NODE_ENV !== 'test') {
    if (id === DEMO_BUDGET_ID) {
      setSyncingMode('disabled');
    } else {
      if (getServer()) {
        setSyncingMode('enabled');
      } else {
        setSyncingMode('disabled');
      }

      await asyncStorage.setItem('lastBudget', id);

      // The tab that owns the budget's files uploads them
      if (!tabCopies.isInMemory()) {
        await cloudStorage.possiblyUpload();
      }

      tabCopies.startSyncNudges();
    }
  } else {
    // we're in a test - disable the sync
    setSyncingMode('disabled');
  }

  notifyChanges('all');
  app.events.emit('load-budget', { id });

  return {};
}

async function uploadFileWeb({
  filename,
  contents,
}: {
  filename: string;
  contents: ArrayBuffer;
}) {
  if (!Platform.isBrowser) {
    return null;
  }

  const safeName = filename.split(/[/\\]/).pop()?.replaceAll('\0', '');
  if (!safeName || safeName === '.' || safeName === '..') {
    throw new Error('Invalid upload filename');
  }
  await fs.writeFile(fs.join('/uploads', safeName), contents);
  return {};
}

async function getBackups({ id }) {
  return getAvailableBackups(id);
}

async function loadBackup({ id, backupId }) {
  await _loadBackup(id, backupId);
}

async function makeBackup({ id }) {
  await _makeBackup(id);
}

async function getLastOpenedBackup() {
  const id = await asyncStorage.getItem('lastBudget');
  if (id && id !== '') {
    const budgetDir = fs.getBudgetDir(id);

    // We never want to give back a budget that does not exist on the
    // filesystem anymore, so first check that it exists
    if (await fs.exists(budgetDir)) {
      return id;
    }
  }
  return null;
}
