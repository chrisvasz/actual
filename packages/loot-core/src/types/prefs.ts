export type FeatureFlag = 'currency';

/**
 * Cross-device preferences. These sync across devices when they are changed.
 */
export type SyncedPrefs = Partial<
  Record<
    | 'upcomingScheduledTransactionLength'
    | 'firstDayOfWeekIdx'
    | 'dateFormat'
    | 'numberFormat'
    | 'hideFraction'
    | 'currencySymbolPosition'
    | 'currencySpaceBetweenAmountAndSymbol'
    | 'defaultCurrencyCode'
    // @deprecated: superseded by `transaction-table-columns-${string}`; only
    // read as a fallback for budgets that never used the column manager
    | `show-balances-${string}`
    // @deprecated: superseded by `transaction-table-columns-${string}`; only
    // read as a fallback for budgets that never used the column manager
    | `hide-cleared-${string}`
    | `hide-reconciled-${string}`
    | 'transaction-table-columns'
    | `transaction-table-columns-${string}`
    | `show-group-${string}`
    | 'sync-transfer-date'
    // TODO: pull from src/components/modals/ImportTransactions.js
    | `parse-date-${string}-${'csv' | 'qif'}`
    | `import-reimport-deleted-${string}`
    | `import-merge-${string}`
    | `import-clear-${string}`
    | `import-start-date-${string}`
    | `csv-mappings-${string}`
    | `csv-delimiter-${string}`
    | `csv-skip-start-lines-${string}`
    | `csv-skip-end-lines-${string}`
    | `csv-in-out-mode-${string}`
    | `csv-out-value-${string}`
    | `csv-has-header-${string}`
    | `csv-encoding-${string}`
    | `import-notes-${string}-${'ofx' | 'qfx' | 'qif' | 'xml'}`
    | `ofx-fallback-missing-payee-${string}`
    | `ofx-swap-payee-memo-${string}`
    | `qif-swap-payee-memo-${string}`
    | `camt-swap-payee-memo-${string}`
    | `flip-amount-${string}-${'csv' | 'qif'}`
    | `flags.${FeatureFlag}`
    | `show-hidden-tags`
    // The payee whose transactions the net worth report leaves out as market
    // changes; empty to include everything
    | 'reports.market-payee'
    // 'false' while the net worth report keeps market changes in, without
    // forgetting the payee
    | 'reports.exclude-market-changes'
    // JSON array of report ids in the order the reports page lists them
    | 'reports.order',
    string
  >
>;

/**
 * Preferences that are stored in the `metadata.json` file along with the
 * core database.
 */
export type MetadataPrefs = Partial<{
  budgetName: string;
  id: string;
  lastUploaded: string;
  cloudFileId: string;
  groupId: string;
  encryptKeyId: string;
  lastSyncedTimestamp: string;
  resetClock: boolean;
  lastScheduleRun: string;
  userId: string; // TODO: delete this (unused)
}>;

/**
 * Local preferences applicable to a single device. Stored in local storage.
 */
export type LocalPrefs = Partial<{
  'ui.showClosedAccounts': boolean;
  'sidebar.accountsOpenState': Record<string, boolean>;
  'sidebar.balanceMode': 'cleared' | 'all';
  'expand-splits': boolean;
  'budget.collapsed': string[];
  'budget.summaryCollapsed': boolean;
  'budget.showHiddenCategories': boolean;
  'budget.startMonth': string;
  'budget.categoryColumnWidth': number;
  'schedules.showCompleted': boolean;
  sidebarWidth: number;
  /** A preset key like `1Y`, or a custom range of `yyyy-MM` months */
  'reports.range': { preset: string } | { start: string; end: string };
  /** The months the runway report averages spending over, like `reports.range` */
  'reports.expenses.range': { preset: string } | { start: string; end: string };
  /** Category groups the expenses report leaves out of its average */
  'reports.expenses.excludedGroups': string[];
  /** Off-budget accounts whose balance counts toward the runway */
  'reports.expenses.runwayAccounts': string[];
  /** The months the spending report covers, like `reports.range` */
  'reports.spending.range': { preset: string } | { start: string; end: string };
  /** Whether the spending report breaks spending down by category or payee */
  'reports.spending.groupBy': 'category' | 'payee';
  /**
   * Category groups and categories the spending report leaves out; a group
   * leaves out all its categories, even ones added later
   */
  'reports.spending.excluded': string[];
  /** The months the income split report covers, like `reports.range` */
  'reports.split.range': { preset: string } | { start: string; end: string };
  /** Expense groups the income split report counts as giving, not spending */
  'reports.split.givingGroups': string[];
  /** Payees every spending report counts as taxes, in any account */
  'reports.split.taxPayees': string[];
  /**
   * Off-budget accounts the spending reports read whole paychecks from, in
   * place of the take-home pay they transfer into the budget
   */
  'reports.split.paycheckAccounts': string[];
  /** The panel open on each account's page, by account id */
  'accounts.openPanels': Record<string, AccountPanel>;
}>;

/** A panel under an account's name and balances */
export type AccountPanel = 'loanPayoff' | 'contributions' | 'projection';

// GlobalPrefs are the parsed global-store.json values
export type GlobalPrefs = Partial<{
  floatingSidebar: boolean;
  maxMonths: number;
  keyId?: string;
  plugins: boolean;
  notifyWhenUpdateIsAvailable: boolean;
  lastSeenNewsDate: string; // YYYY-MM-DD of the newest news entry the user has seen on this device
  showNewsFeed: boolean; // Whether in-app notifications (bell, Notifications page, release toast) are shown.
}>;

// GlobalPrefsJson represents what's saved in the global-store.json file
export type GlobalPrefsJson = Partial<{
  'user-id'?: string;
  'user-key'?: string;
  'encrypt-keys'?: string;
  lastBudget?: string;
  readOnly?: string;
  'server-url'?: string;
  'did-bootstrap'?: boolean;
  'user-token'?: string;
  'floating-sidebar'?: string; // "true" or "false"
  'max-months'?: string; // e.g. "2" or "3"
  'encrypt-key'?: string;
  plugins?: string; // "true" or "false"
  notifyWhenUpdateIsAvailable?: GlobalPrefs['notifyWhenUpdateIsAvailable'];
  lastSeenNewsDate?: GlobalPrefs['lastSeenNewsDate'];
  showNewsFeed?: GlobalPrefs['showNewsFeed'];
}>;

export type ServerPrefs = Record<string, string>;
