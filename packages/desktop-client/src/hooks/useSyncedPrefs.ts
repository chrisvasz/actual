import { send } from '@actual-app/core/platform/client/connection';
import type { SyncedPrefs } from '@actual-app/core/types/prefs';

import { useLiveRead } from './useLiveRead';

type SetSyncedPrefsAction = (value: Partial<SyncedPrefs>) => void;

/** The budget's synced prefs, kept current as they change anywhere. */
export function useSyncedPrefs(): [SyncedPrefs, SetSyncedPrefsAction] {
  const prefs = useLiveRead('preferences/get').data ?? NO_PREFS;
  return [prefs, saveSyncedPrefs];
}

function saveSyncedPrefs(prefs: Partial<SyncedPrefs>) {
  for (const [id, value] of Object.entries(prefs)) {
    void send('preferences/save', { id: id as keyof SyncedPrefs, value });
  }
}

const NO_PREFS: SyncedPrefs = {};
