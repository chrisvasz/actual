// @ts-strict-ignore
import {
  deserializeClock,
  getClock,
  merkle,
  serializeClock,
  Timestamp,
} from '@actual-app/crdt';

import { captureException } from '#platform/exceptions';
import * as asyncStorage from '#platform/server/asyncStorage';
import * as connection from '#platform/server/connection';
import { logger } from '#platform/server/log';
import type { Statement } from '#platform/server/sqlite';
import { applyBudgetChanges, isBudgetStateLoaded } from '#server/budget/state';
import {
  beginQueryCellUpdate,
  triggerQueryCells,
} from '#server/cells/query-cells';
import type { QueryCellUpdate } from '#server/cells/query-cells';
import * as db from '#server/db';
import { PostError, SyncError } from '#server/errors';
import { notifyChanges } from '#server/live-reads';
import { app } from '#server/main-app';
import { flushRunningMutators, runMutator } from '#server/mutators';
import { postBinary } from '#server/post';
import * as prefs from '#server/prefs';
import { getServer } from '#server/server-config';
import * as undo from '#server/undo';
import { isMissingSchemaError } from '#shared/errors';
import { getIn, setIn } from '#shared/util';
import type { MetadataPrefs } from '#types/prefs';

import * as encoder from './encoder';
import { PENDING_MESSAGES_TABLE_SQL } from './messages-pending';
import { rebuildMerkleHash } from './repair';
import {
  deserializeValueSafe,
  isUnknownFormatValue,
  serializeValue,
} from './serialization';
import type { UnknownFormatValue } from './serialization';
import { isError, notifyDeferredMessages, quoteSqlId } from './utils';

export { makeTestMessage } from './make-test-message';
export { resetSync } from './reset';
export { repairSync } from './repair';

const FULL_SYNC_DELAY = 1000;
type SyncingMode = 'enabled' | 'offline' | 'disabled' | 'import';
let SYNCING_MODE: SyncingMode = 'enabled';

export function setSyncingMode(mode: SyncingMode) {
  const prevMode = SYNCING_MODE;
  switch (mode) {
    case 'enabled':
      SYNCING_MODE = 'enabled';
      break;
    case 'offline':
      SYNCING_MODE = 'offline';
      break;
    case 'disabled':
      SYNCING_MODE = 'disabled';
      break;
    case 'import':
      SYNCING_MODE = 'import';
      break;
    default:
      throw new Error('setSyncingMode: invalid mode: ' + mode);
  }
  return prevMode;
}

export function checkSyncingMode(mode: SyncingMode): boolean {
  switch (mode) {
    case 'enabled':
      return SYNCING_MODE === 'enabled' || SYNCING_MODE === 'offline';
    case 'disabled':
      return SYNCING_MODE === 'disabled' || SYNCING_MODE === 'import';
    case 'offline':
      return SYNCING_MODE === 'offline';
    case 'import':
      return SYNCING_MODE === 'import';
    default:
      throw new Error('checkSyncingMode: invalid mode: ' + mode);
  }
}

const deferMessageSql = db.prepared(
  `INSERT INTO messages_pending (timestamp, dataset, row, column, value)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(dataset, row, column) DO UPDATE
       SET timestamp = excluded.timestamp, value = excluded.value
       WHERE excluded.timestamp > messages_pending.timestamp`,
);

// Record a message that can't be applied yet because it targets schema
// from a newer version. It's replayed by `replayPendingMessages` once a
// migration adds the missing table/column. Only the newest value per
// cell is kept — replay is last-write-wins per cell anyway, and this
// bounds the table while the client stays on an old version.

function deferMessage(msg: Message) {
  // The table may not exist yet when the served migration files are
  // older than the code — create it rather than failing the sync batch
  db.execQuery(PENDING_MESSAGES_TABLE_SQL);
  db.runQuery(deferMessageSql(), [
    msg.timestamp.toString(),
    msg.dataset,
    msg.row,
    msg.column,
    serializeValue(msg.value),
  ]);
}

// Returns false when the message was deferred because it references
// schema this client doesn't have yet (sent by a newer version).
// Deferral only makes sense for inbound messages; for locally-created
// messages a missing table/column is a bug and must surface as an
// apply-failure.
function apply(
  prepare: (sql: string) => Statement,
  msg: Message,
  prev?: boolean,
  deferUnknownSchema?: boolean,
): boolean {
  const { dataset, row, column, value } = msg;

  if (dataset === 'prefs') {
    // Do nothing, it doesn't exist in the db
  } else if (dataset === 'spreadsheet_cells') {
    // Legacy dataset keyed by `name`, not `id`, so the write below
    // could never apply; it's a derived cache, so ignore the message
  } else if (isUnknownFormatValue(value)) {
    // The value was serialized by a newer version in a format this one
    // can't decode — defer it whole, like a missing table/column
    if (deferUnknownSchema) {
      deferMessage(msg);
      return false;
    }
    throw new SyncError('invalid-schema', {
      error: { message: 'Unknown value format: ' + value.raw, stack: '' },
      query: {
        sql: `INSERT INTO ${quoteSqlId(dataset)} (id, ${quoteSqlId(column)}) VALUES (?, ?)`,
        params: [row, value.raw],
      },
    });
  } else {
    let query;
    try {
      if (prev) {
        query = {
          sql: `UPDATE ${quoteSqlId(dataset)} SET ${quoteSqlId(column)} = ? WHERE id = ?`,
          params: [value, row],
        };
      } else {
        query = {
          sql: `INSERT INTO ${quoteSqlId(dataset)} (id, ${quoteSqlId(column)}) VALUES (?, ?)`,
          params: [row, value],
        };
      }

      db.runQuery(prepare(query.sql), query.params);
    } catch (error) {
      if (deferUnknownSchema && isMissingSchemaError(error)) {
        deferMessage(msg);
        return false;
      }
      throw new SyncError('invalid-schema', {
        error: { message: error.message, stack: error.stack },
        query,
      });
    }
  }
  return true;
}

// TODO: convert to `whereIn`
function fetchAll(table: string, ids: string[]) {
  let results = [];

  // was 500, but that caused a stack overflow in Safari
  const batchSize = 100;

  for (let i = 0; i < ids.length; i += batchSize) {
    const partIds = ids.slice(i, i + batchSize);
    let sql;
    let column = `${quoteSqlId(table)}.id`;

    // We have to provide *mapped* data so the budget works. The functions
    // which apply budget changes based on data changes assume data has been
    // mapped. The only mapped data that the budget is concerned about is
    // categories. This is kind of annoying, but we manually map it here
    if (table === 'transactions') {
      sql = `
        SELECT t.*, c.transferId AS category
        FROM transactions t
        LEFT JOIN category_mapping c ON c.id = t.category
      `;
      column = 't.id';
    } else {
      sql = `SELECT * FROM ${quoteSqlId(table)}`;
    }

    sql += ` WHERE `;
    sql += partIds.map(() => `${column} = ?`).join(' OR ');

    try {
      const rows = db.runQuery(sql, partIds, true);
      results = results.concat(rows);
    } catch (error) {
      if (isMissingSchemaError(error)) {
        // The table comes from a newer version of the app; its messages
        // will be deferred by `apply`
        break;
      }
      throw new SyncError('invalid-schema', {
        error: {
          message: error.message,
          stack: error.stack,
        },
        query: { sql, params: partIds },
      });
    }
  }

  return results;
}

// TODO make this type stricter.
type DataMap = Map<string, unknown>;

function fetchData(idsPerTable: Record<string, string[]>): DataMap {
  const data: DataMap = new Map();

  for (const table of Object.keys(idsPerTable)) {
    const rows = fetchAll(table, idsPerTable[table]);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      setIn(data, [table, row.id], row);
    }
  }

  return data;
}
type SyncListener = (oldData: DataMap, newData: DataMap) => unknown;
let _syncListeners: SyncListener[] = [];

export function addSyncListener(func: SyncListener) {
  _syncListeners.push(func);

  return () => {
    _syncListeners = _syncListeners.filter(f => f !== func);
  };
}

// Cells per `messages_crdt` lookup in `compareMessages`. The last chunk
// is padded up to one of these sizes, so there's one statement per size.
// 100 terms is well inside SQLITE_MAX_EXPR_DEPTH and still uses the
// messages_crdt_search index.
const COMPARE_CHUNKS = [1, 10, 100].map(size => ({
  size,
  sql: db.prepared(
    'SELECT dataset, row, column, timestamp FROM messages_crdt WHERE ' +
      Array(size)
        .fill('(dataset = ? AND row = ? AND column = ? AND timestamp >= ?)')
        .join(' OR '),
  ),
}));

const insertCrdtMessageSql = db.prepared(
  `INSERT INTO messages_crdt (timestamp, dataset, row, column, value)
     VALUES (?, ?, ?, ?, ?)`,
);
const saveClockSql = db.prepared(
  'INSERT OR REPLACE INTO messages_clock (id, clock) VALUES (1, ?)',
);

type CompareKey = {
  dataset: string;
  row: string;
  column: string;
  timestamp: string;
};

function cellKey(dataset: string, row: string, column: string): string {
  return `${dataset}\0${row}\0${column}`;
}

// Filters out messages that are already in the crdt log and flags a
// message as "old" when a later value for the same cell already exists.
// Old messages aren't applied but still go into the merkle trie.
//
// This does one query per chunk of distinct cells rather than one per
// message, since bulk edits and incoming syncs can carry thousands of
// messages.
function compareMessages(messages: Message[]): Message[] {
  if (messages.length === 0) {
    return [];
  }

  // The oldest timestamp per cell in this batch. Log rows at or after
  // it cover every message for that cell.
  const cells = new Map<string, CompareKey>();
  for (const message of messages) {
    const { dataset, row, column } = message;
    const timestampStr = message.timestamp.toString();
    const key = cellKey(dataset, row, column);
    const existing = cells.get(key);
    if (!existing || timestampStr < existing.timestamp) {
      cells.set(key, { dataset, row, column, timestamp: timestampStr });
    }
  }

  const loggedTimestamps = new Map<string, string[]>();
  const cellList = [...cells.values()];
  const largestChunk = COMPARE_CHUNKS[COMPARE_CHUNKS.length - 1].size;
  for (let start = 0; start < cellList.length; start += largestChunk) {
    const chunk = cellList.slice(start, start + largestChunk);
    const { size: chunkSize, sql } =
      COMPARE_CHUNKS.find(({ size }) => size >= chunk.length) ??
      COMPARE_CHUNKS[COMPARE_CHUNKS.length - 1];
    // Pad with a repeated cell so the statement shape matches a bucket
    while (chunk.length < chunkSize) {
      chunk.push(chunk[chunk.length - 1]);
    }

    const params = chunk.flatMap(cell => [
      cell.dataset,
      cell.row,
      cell.column,
      cell.timestamp,
    ]);
    const rows = db.runQuery<
      Pick<db.DbCrdtMessage, 'dataset' | 'row' | 'column' | 'timestamp'>
    >(sql(), params, true);

    for (const logged of rows) {
      const key = cellKey(logged.dataset, logged.row, logged.column);
      const timestamps = loggedTimestamps.get(key);
      if (timestamps) {
        timestamps.push(logged.timestamp);
      } else {
        loggedTimestamps.set(key, [logged.timestamp]);
      }
    }
  }

  const newMessages: Message[] = [];
  for (const message of messages) {
    const timestampStr = message.timestamp.toString();
    const logged = loggedTimestamps.get(
      cellKey(message.dataset, message.row, message.column),
    );

    if (!logged) {
      newMessages.push(message);
    } else if (logged.includes(timestampStr)) {
      // Exactly this message is already in the log: nothing to do
    } else if (logged.some(timestamp => timestamp > timestampStr)) {
      // A later message for this cell exists, so this one is old
      newMessages.push({ ...message, old: true });
    } else {
      newMessages.push(message);
    }
  }

  return newMessages;
}

// This is the fast path `apply` function when in "import" mode.
// There's no need to run through the whole sync system when
// importing, but **there is a caveat**: because we don't run sync
// listeners importers should not rely on any functions that use any
// projected state (like rules). We can't fire those because they
// depend on having both old and new data which we don't quere here
function applyMessagesForImport(messages: Message[]): void {
  db.transaction(() =>
    db.withStatements(prepare => {
      for (let i = 0; i < messages.length; i++) {
        const msg = messages[i];
        const { dataset } = msg;

        if (!msg.old) {
          try {
            apply(prepare, msg);
          } catch {
            apply(prepare, msg, true);
          }

          if (dataset === 'prefs') {
            throw new Error('Cannot set prefs while importing');
          }
        }
      }
    }),
  );
}

export type Message = {
  column: string;
  dataset: string;
  old?: unknown;
  row: string;
  timestamp: Timestamp;
  value: string | number | null | UnknownFormatValue;
};

export function applyMessages(
  messages: Message[],
  isReceived = false,
): Message[] | undefined {
  if (checkSyncingMode('import')) {
    applyMessagesForImport(messages);
    return undefined;
  }

  // It's important to not mutate the clock while processing the
  // messages. We only want to mutate it if the transaction succeeds.
  // The merkle variable will be updated while applying the messages and
  // we'll apply it afterwards.
  let clock;
  let currentMerkle;
  if (checkSyncingMode('enabled')) {
    clock = getClock();
    currentMerkle = clock.merkle;
  }

  const prefsToSet: MetadataPrefs = {};
  const deferredMessages = new Set<Message>();
  const idsPerTable: Record<string, string[]> = {};
  let oldData: DataMap = new Map();
  let newData: DataMap = new Map();
  let cellUpdate: QueryCellUpdate | null = null;

  // Everything that touches the database runs in one transaction: the
  // crdt lookup, reading the affected rows before and after, and the
  // writes themselves. This transaction is **crucial**: it guarantees
  // that everything is atomically committed to the database, and if
  // any part of it fails everything aborts and nothing is changed. We
  // avoid any side effects to in-memory objects, and apply them after
  // this succeeds.
  //
  // `immediate` takes the write lock before the reads below, so a
  // file-backed database can't be changed by another connection between
  // them.
  const applyInTransaction = (prepare: (sql: string) => Statement) => {
    if (checkSyncingMode('enabled')) {
      // Compare the messages with the existing crdt. This filters out
      // already applied messages and determines if a message is old or
      // not. An "old" message doesn't need to be applied, but it still
      // needs to be put into the merkle trie to maintain the hash.
      messages = compareMessages(messages);
    }

    messages = [...messages].sort((m1, m2) => {
      const t1 = m1.timestamp ? m1.timestamp.toString() : '';
      const t2 = m2.timestamp ? m2.timestamp.toString() : '';
      if (t1 < t2) {
        return -1;
      } else if (t1 > t2) {
        return 1;
      }
      return 0;
    });

    messages.forEach(msg => {
      if (msg.dataset === 'prefs') {
        return;
      }

      if (idsPerTable[msg.dataset] == null) {
        idsPerTable[msg.dataset] = [];
      }
      idsPerTable[msg.dataset].push(msg.row);
    });

    oldData = fetchData(idsPerTable);
    // Query cells updated from the changed rows read them before the write
    if (isBudgetStateLoaded()) {
      cellUpdate = beginQueryCellUpdate(idsPerTable);
    }

    // Now that we have all of the data, go through and apply the
    // messages carefully.
    const added = new Set();
    // A local write of the value its cell already holds changes nothing,
    // so it's skipped: it takes no undo step and doesn't sync
    const unchanged = new Set<Message>();
    const written = new Map<string, unknown>();

    for (const msg of messages) {
      const { dataset, row, column, timestamp, value } = msg;

      if (!isReceived) {
        const key = cellKey(dataset, row, column);
        const oldRow = getIn(oldData, [dataset, row]);
        const current = written.has(key) ? written.get(key) : oldRow?.[column];
        if (
          (oldRow || written.has(key)) &&
          (current ?? null) === (value ?? null)
        ) {
          unchanged.add(msg);
          continue;
        }
        written.set(key, value);
      }

      if (!msg.old) {
        const applied = apply(
          prepare,
          msg,
          getIn(oldData, [dataset, row]) || added.has(dataset + row),
          // Inbound messages may come from a newer version of the app, so
          // unknown-schema errors defer instead of failing the batch
          isReceived,
        );

        if (applied) {
          if (dataset === 'prefs') {
            // An unknown-format pref value can't be stored or replayed
            // (prefs aren't a table) — leave the local pref as-is
            if (!isUnknownFormatValue(value)) {
              prefsToSet[row] = value;
            }
          } else {
            // Keep track of which items have been added it in this sync
            // so it knows whether they already exist in the db or not. We
            // ignore any changes to the spreadsheet.
            added.add(dataset + row);
          }
        } else {
          // Deferred messages must not be tracked in `added`: their
          // row wasn't created, so a later message for a known column
          // still needs to INSERT it
          deferredMessages.add(msg);
        }
      }

      if (checkSyncingMode('enabled')) {
        db.runQuery(insertCrdtMessageSql(), [
          timestamp.toString(),
          dataset,
          row,
          column,
          serializeValue(value),
        ]);

        currentMerkle = merkle.insert(currentMerkle, timestamp);
      }
    }

    if (checkSyncingMode('enabled')) {
      currentMerkle = merkle.prune(currentMerkle);

      // Save the clock in the db first (queries might throw
      // exceptions)
      db.runQuery(saveClockSql(), [
        serializeClock({ ...clock, merkle: currentMerkle }),
      ]);
    }

    messages = messages.filter(msg => !unchanged.has(msg));
    newData = fetchData(idsPerTable);
  };
  const applyWithStatements = () => db.withStatements(applyInTransaction);
  if (isReceived) {
    receiveInTransaction(messages, applyWithStatements);
  } else {
    db.transaction(applyWithStatements, { immediate: true });
  }

  if (checkSyncingMode('enabled')) {
    // Update the in-memory clock.
    clock.merkle = currentMerkle;
  }

  // The transaction succeeded, so we can update in-memory objects now
  undo.appendMessages(messages, oldData);

  // Save any synced prefs
  if (Object.keys(prefsToSet).length > 0) {
    void prefs.savePrefs(prefsToSet, { avoidSync: true });
    connection.send('prefs-updated');
  }

  // Only tables that actually changed — deferred messages wrote
  // nothing, so they must not mark the client's reads stale
  const written = messages.filter(
    msg => !msg.old && !deferredMessages.has(msg),
  );
  const tables = getTablesFromMessages(written);

  // The query cells the change changed, and whether it can have changed
  // budget values, reported with it. They're reported even if something
  // below fails: the budget and query cells have already taken the change
  // in. In testing, sometimes no budget is loaded, and that's ok
  let cells: string[] = [];
  let budget = false;
  try {
    if (isBudgetStateLoaded()) {
      try {
        budget = applyBudgetChanges(oldData, newData);
      } finally {
        // Query cells are adjusted by each change rather than run in full,
        // so missing one would leave them wrong until the budget is
        // reopened.
        cells = triggerQueryCells(
          new Set([
            ...oldData.keys(),
            ...newData.keys(),
            ...Object.keys(idsPerTable),
          ]),
          cellUpdate,
        );
      }
    }

    _syncListeners.forEach(func => func(oldData, newData));
    app.events.emit('sync', { type: 'applied', tables });
  } finally {
    if (written.length > 0 || cells.length > 0 || budget) {
      notifyChanges({
        tables,
        ids: getIdsFromMessages(written),
        cells,
        budget,
      });
    }
  }

  if (deferredMessages.size > 0) {
    notifyDeferredMessages();
  }

  // Deferred messages wrote nothing, so they don't count as received
  // — this also keeps their tables out of the `success` event in
  // `fullSync`. Old messages stay: they were processed (merkled),
  // just superseded.
  return deferredMessages.size === 0
    ? messages
    : messages.filter(msg => !deferredMessages.has(msg));
}

// Receiving the batch's latest timestamp inside the transaction advances
// the clock once per batch and includes it in the saved `messages_clock`
// row. If the transaction fails, the clock is restored along with it.
function receiveInTransaction(
  messages: Message[],
  applyInTransaction: () => void,
) {
  let latest: Timestamp | null = null;
  for (const { timestamp } of messages) {
    if (
      latest === null ||
      timestamp.millis() > latest.millis() ||
      (timestamp.millis() === latest.millis() &&
        timestamp.counter() > latest.counter())
    ) {
      latest = timestamp;
    }
  }

  const clock = getClock();
  const savedMillis = clock.timestamp.millis();
  const savedCounter = clock.timestamp.counter();
  try {
    db.transaction(
      () => {
        if (latest !== null) {
          Timestamp.recv(latest);
        }
        applyInTransaction();
      },
      { immediate: true },
    );
  } catch (e) {
    clock.timestamp.setMillis(savedMillis);
    clock.timestamp.setCounter(savedCounter);
    throw e;
  }
}

export async function receiveMessages(messages: Message[]): Promise<Message[]> {
  try {
    return await runMutator(async () => applyMessages(messages, true));
  } catch (e) {
    if (e instanceof Timestamp.ClockDriftError) {
      throw new SyncError('clock-drift');
    }
    throw e;
  }
}

async function errorHandler(e: Error) {
  captureException(e);

  if (e instanceof SyncError) {
    if (e.reason === 'invalid-schema') {
      // We know this message came from a local modification, and it
      // couldn't apply, which doesn't make any sense. Must be a bug
      // in the code. Send a specific error type for it for a custom
      // message.
      app.events.emit('sync', {
        type: 'error',
        subtype: 'apply-failure',
        meta: e.meta,
      });
    } else {
      app.events.emit('sync', { type: 'error', meta: e.meta });
    }
  } else if (e instanceof Timestamp.ClockDriftError) {
    app.events.emit('sync', {
      type: 'error',
      subtype: 'clock-drift',
      meta: { message: e.message },
    });
  }
}

function _sendMessages(messages: Message[]): void {
  try {
    applyMessages(messages);
  } catch (e) {
    void errorHandler(e);
    throw e;
  }

  scheduleFullSync();
}

let IS_BATCHING = false;
let _BATCHED: Message[] = [];

function takeBatched(): Message[] {
  IS_BATCHING = false;
  const batched = _BATCHED;
  _BATCHED = [];
  return batched;
}

export function batchMessages(func: () => void): void {
  if (IS_BATCHING) {
    func();
    return;
  }

  IS_BATCHING = true;
  let batched: Message[] = [];

  try {
    func();
  } catch (e) {
    void errorHandler(e);
    throw e;
  } finally {
    batched = takeBatched();
  }

  if (batched.length > 0) {
    _sendMessages(batched);
  }
}

// Batches messages until `endMessageBatch`, across any number of
// handler calls. Only for work that awaits handlers in between, like the
// API's batch-budget-start/end; use `batchMessages` everywhere else.
// Returns false when a batch is already open: the messages then join
// it, and the caller must not end it
export function startMessageBatch(): boolean {
  if (IS_BATCHING) {
    return false;
  }
  IS_BATCHING = true;
  return true;
}

export function endMessageBatch(): void {
  const batched = takeBatched();
  if (batched.length > 0) {
    _sendMessages(batched);
  }
}

// Ends a batch opened by `startMessageBatch` without applying it, for
// when the work in it failed. Like `batchMessages`, reports the error
// (the caller rethrows it) and drops everything queued since the start
export function discardMessageBatch(error: Error): void {
  takeBatched();
  void errorHandler(error);
}

export function sendMessages(messages: Message[]): void {
  if (IS_BATCHING) {
    _BATCHED = _BATCHED.concat(messages);
  } else {
    _sendMessages(messages);
  }
}

export function getMessagesSince(since: string): Message[] {
  return db.runQuery(
    'SELECT timestamp, dataset, row, column, value FROM messages_crdt WHERE timestamp > ?',
    [since],
    true,
  );
}

export function clearFullSyncTimeout(): void {
  if (syncTimeout) {
    clearTimeout(syncTimeout);
    syncTimeout = null;
  }
}

let syncTimeout = null;

// Tests sync right away instead of after a delay, one sync after
// another. `waitForScheduledSyncs` waits for them to finish.
let testSyncs: Promise<void> = Promise.resolve();
const testSyncErrors: Error[] = [];

export function scheduleFullSync(): void {
  clearFullSyncTimeout();

  // A timer set while the budget closes would fire during the next load
  if (isFullSyncStopped) {
    return;
  }

  if (checkSyncingMode('enabled') && !checkSyncingMode('offline')) {
    if (process.env.NODE_ENV === 'test') {
      testSyncs = testSyncs.then(async () => {
        try {
          const res = await fullSync();
          if (isError(res)) {
            testSyncErrors.push(
              new Error(res.error.message, { cause: res.error }),
            );
          }
        } catch (e) {
          testSyncErrors.push(e instanceof Error ? e : new Error(String(e)));
        }
      });
    } else {
      syncTimeout = setTimeout(fullSync, FULL_SYNC_DELAY);
    }
  }
}

// Test only: waits for the syncs `scheduleFullSync` started, and throws
// the first error any of them hit
export async function waitForScheduledSyncs(): Promise<void> {
  await testSyncs;
  const [failure] = testSyncErrors.splice(0);
  if (failure) {
    throw failure;
  }
}

// The ids of the rows `messages` wrote, by the table they're in
function getIdsFromMessages(messages: Message[]): Record<string, string[]> {
  const ids = new Map<string, Set<string>>();
  for (const { dataset, row } of messages) {
    let rows = ids.get(dataset);
    if (!rows) {
      rows = new Set();
      ids.set(dataset, rows);
    }
    rows.add(row);
  }
  return Object.fromEntries(
    [...ids].map(([dataset, rows]) => [dataset, [...rows]]),
  );
}

function getTablesFromMessages(messages: Message[]): string[] {
  return messages.reduce((acc, message) => {
    const dataset =
      message.dataset === 'schedules_next_date' ? 'schedules' : message.dataset;

    if (!acc.includes(dataset)) {
      acc.push(dataset);
    }
    return acc;
  }, []);
}

// Like `fullSync`, but reports only the error, for an initial sync before
// working with a file.
export async function initialFullSync(): Promise<{
  error?: { message: string; reason: string; meta: unknown };
}> {
  const result = await fullSync();
  if (isError(result)) {
    return result;
  }
  return {};
}

type FullSyncResult =
  | { messages: Message[] }
  | { error: { message: string; reason: string; meta: unknown } };

let runningFullSync: Promise<FullSyncResult> | null = null;
let isFullSyncStopped = false;
export function fullSync(): Promise<FullSyncResult> {
  if (isFullSyncStopped) {
    return Promise.resolve({ messages: [] });
  }
  runningFullSync ??= runFullSync().finally(() => {
    runningFullSync = null;
  });
  return runningFullSync;
}

// Stops new syncs, then waits for the running sync and all queued mutators so
// the budget can be closed.
export async function stopFullSync(): Promise<void> {
  isFullSyncStopped = true;
  clearFullSyncTimeout();
  await Promise.allSettled([runningFullSync]);
  await flushRunningMutators();
}

export function resumeFullSync(): void {
  clearFullSyncTimeout();
  isFullSyncStopped = false;
}

async function runFullSync(): Promise<FullSyncResult> {
  app.events.emit('sync', { type: 'start' });
  let messages;

  try {
    messages = await _fullSync(null, 0, null);
  } catch (e) {
    logger.log(e);

    if (e instanceof SyncError) {
      if (e.reason === 'out-of-sync') {
        captureException(e);

        app.events.emit('sync', {
          type: 'error',
          subtype: 'out-of-sync',
          meta: e.meta,
        });
      } else if (e.reason === 'invalid-schema') {
        app.events.emit('sync', {
          type: 'error',
          subtype: 'invalid-schema',
          meta: e.meta,
        });
      } else if (
        e.reason === 'decrypt-failure' ||
        e.reason === 'encrypt-failure'
      ) {
        app.events.emit('sync', {
          type: 'error',
          subtype: e.reason,
          meta: e.meta,
        });
      } else if (e.reason === 'clock-drift') {
        app.events.emit('sync', {
          type: 'error',
          subtype: 'clock-drift',
          meta: e.meta,
        });
      } else {
        app.events.emit('sync', { type: 'error', meta: e.meta });
      }
    } else if (e instanceof PostError) {
      logger.log(e);
      if (e.reason === 'unauthorized') {
        app.events.emit('sync', { type: 'unauthorized' });

        // Set the user into read-only mode
        void asyncStorage.setItem('readOnly', 'true');
      } else if (e.reason === 'network-failure') {
        app.events.emit('sync', { type: 'error', subtype: 'network' });
      } else {
        app.events.emit('sync', { type: 'error', subtype: e.reason });
      }
    } else {
      captureException(e);
      // TODO: Send the message to the client and allow them to expand & view it
      app.events.emit('sync', { type: 'error' });
    }

    return { error: { message: e.message, reason: e.reason, meta: e.meta } };
  }

  const tables = getTablesFromMessages(messages);

  app.events.emit('sync', {
    type: 'success',
    tables,
    syncDisabled: checkSyncingMode('disabled'),
  });
  return { messages };
}

async function _fullSync(
  sinceTimestamp: string,
  count: number,
  prevDiffTime: number,
): Promise<Message[]> {
  const {
    id: currentId,
    cloudFileId,
    groupId,
    lastSyncedTimestamp,
  } = prefs.getPrefs() || {};

  clearFullSyncTimeout();

  if (
    checkSyncingMode('disabled') ||
    checkSyncingMode('offline') ||
    !currentId
  ) {
    return [];
  }

  // Snapshot the point at which we are currently syncing
  const currentTime = getClock().timestamp.toString();

  const since =
    sinceTimestamp ||
    lastSyncedTimestamp ||
    // Default to 5 minutes ago
    new Timestamp(Date.now() - 5 * 60 * 1000, 0, '0').toString();

  const messages = getMessagesSince(since);

  const userToken = await asyncStorage.getItem('user-token');

  logger.info(
    'Syncing since',
    since,
    messages.length,
    '(attempt: ' + count + ')',
  );

  const buffer = await encoder.encode(groupId, cloudFileId, since, messages);

  // TODO: There a limit on how many messages we can send because of
  // the payload size. Right now it's at 20MB on the server. We should
  // check the worst case here and make multiple requests if it's
  // really large.
  const resBuffer = await postBinary(
    getServer().SYNC_SERVER + '/sync',
    buffer,
    {
      'X-ACTUAL-TOKEN': userToken,
    },
  );

  // Abort if the file is either no longer loaded, the group id has
  // changed because of a sync reset
  if (!prefs.getPrefs() || prefs.getPrefs().groupId !== groupId) {
    return [];
  }

  const res = await encoder.decode(resBuffer);

  logger.info('Got messages from server', res.messages.length);

  const localTimeChanged = getClock().timestamp.toString() !== currentTime;

  // Apply the new messages
  let receivedMessages: Message[] = [];
  if (res.messages.length > 0) {
    receivedMessages = await receiveMessages(
      res.messages.map(msg => ({
        ...msg,
        value: deserializeValueSafe(msg.value as string),
      })),
    );
  }

  const diffTime = merkle.diff(res.merkle, getClock().merkle);

  if (diffTime !== null) {
    // This is a bit wonky, but we loop until we are in sync with the
    // server. While syncing, either the client or server could change
    // out from under us, so it might take a couple passes to
    // completely sync up. This is a check that stops the loop in case
    // we are corrupted and can't sync up. We try 10 times if we keep
    // getting the same diff time, and add a upper limit of 300 no
    // matter what (just to stop this from ever being an infinite
    // loop).
    //
    // It's slightly possible for the user to add more messages while we
    // are in `receiveMessages`, but `localTimeChanged` would still be
    // false. In that case, we don't reset the counter but it should be
    // very unlikely that this happens enough to hit the loop limit.

    if ((count >= 10 && diffTime === prevDiffTime) || count >= 100) {
      logger.info('SENT -------');
      logger.info(JSON.stringify(messages));
      logger.info('RECEIVED -------');
      logger.info(JSON.stringify(res.messages));

      const rebuiltMerkle = rebuildMerkleHash();

      logger.log(
        count,
        'messages:',
        messages.length,
        messages.length > 0 ? messages[0] : null,
        'res.messages:',
        res.messages.length,
        res.messages.length > 0 ? res.messages[0] : null,
        'clientId',
        getClock().timestamp.node(),
        'groupId',
        groupId,
        'diffTime:',
        diffTime,
        diffTime === prevDiffTime,
        'local clock:',
        getClock().timestamp.toString(),
        getClock().merkle.hash,
        'rebuilt hash:',
        rebuiltMerkle.numMessages,
        rebuiltMerkle.trie.hash,
        'server hash:',
        res.merkle.hash,
        'localTimeChanged:',
        localTimeChanged,
      );

      if (rebuiltMerkle.trie.hash === res.merkle.hash) {
        // Rebuilding the merkle worked... but why?
        const clocks = db.all<db.DbClockMessage>(
          'SELECT * FROM messages_clock',
        );
        if (clocks.length !== 1) {
          logger.log('Bad number of clocks:', clocks.length);
        }
        const hash = deserializeClock(clocks[0].clock).merkle.hash;
        logger.log('Merkle hash in db:', hash);
      }

      throw new SyncError('out-of-sync');
    }

    receivedMessages = receivedMessages.concat(
      await _fullSync(
        new Timestamp(diffTime, 0, '0').toString(),
        // If something local changed while we were syncing, always
        // reset, token the counter. We never want to think syncing failed
        // because we tried to syncing many times and couldn't sync,
        // but it was because the user kept changing stuff in the
        // middle of syncing.
        localTimeChanged ? 0 : count + 1,
        diffTime,
      ),
    );
  } else {
    // All synced up, store the current time as a simple optimization for the next sync
    const requiresUpdate =
      getClock().timestamp.toString() !== lastSyncedTimestamp;

    if (requiresUpdate) {
      await prefs.savePrefs({
        lastSyncedTimestamp: getClock().timestamp.toString(),
      });
    }
  }

  return receivedMessages;
}
