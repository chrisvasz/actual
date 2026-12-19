import type { QueryState } from '#shared/query';

// Mirrors BackupStatus in the sync server's src/backup/drive-backup.ts.
export type BackupStatus = {
  state: 'disabled' | 'ok' | 'pending' | 'retrying' | 'failing' | 'stale';
  remote: string;
  schedule: string;
  failedNights: number;
  lastSuccessAt: number | null;
  lastSuccessFile: string | null;
  lastErrorAt: number | null;
  lastError: string | null;
};

// Mirrors BackupEntry and BackupBudget in the sync server's
// src/backup/drive-restore.ts.
export type BackupEntry = {
  name: string;
  takenAt: string;
  size: number;
};

export type BackupBudget = {
  fileId: string;
  name: string;
  isEncrypted: boolean;
  isDeleted: boolean;
};

// Mirrors PayeeCandidate in the sync server's
// src/payees/identify-payee.ts.
export type PayeeCandidate = {
  name: string;
  summary: string;
};

export type ServerHandlers = {
  undo: () => Promise<void>;
  redo: () => Promise<void>;

  'make-filters-from-conditions': (arg: {
    conditions: unknown;
    applySpecialCases?: boolean;
  }) => Promise<{ filters: unknown[] }>;

  // oxlint-disable-next-line typescript/no-explicit-any
  query: (query: QueryState) => Promise<{ data: any; dependencies: string[] }>;

  'get-server-version': () => Promise<
    { error: 'no-server' } | { error: 'network-failure' } | { version: string }
  >;

  'get-server-url': () => Promise<string | null>;

  'backup-list': () => Promise<{ error: string } | { data: BackupEntry[] }>;

  'backup-list-budgets': (arg: {
    backup: string;
  }) => Promise<{ error: string } | { data: BackupBudget[] }>;

  'backup-restore-budget': (arg: {
    backup: string;
    fileId: string;
  }) => Promise<{ error: string } | { data: { fileId: string; name: string } }>;

  'identify-imported-payee': (arg: {
    importedPayee: string;
  }) => Promise<{ error: string } | { data: PayeeCandidate[] }>;

  'get-backup-status': () => Promise<
    | { error: 'no-server' | 'not-logged-in' | 'network-failure' }
    | { status: BackupStatus }
  >;

  'set-server-url': (arg: {
    url: string;
    validate?: boolean;
  }) => Promise<{ error?: string }>;

  'app-focused': () => Promise<void>;

  'app-hidden': () => Promise<void>;
};
