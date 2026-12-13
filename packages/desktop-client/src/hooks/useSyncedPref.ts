import type { SyncedPrefs } from '@actual-app/core/types/prefs';

import { useSyncedPrefs } from './useSyncedPrefs';

type SetSyncedPrefAction<K extends keyof SyncedPrefs> = (
  value: SyncedPrefs[K],
) => void;

export function useSyncedPref<K extends keyof SyncedPrefs>(
  prefName: K,
): [SyncedPrefs[K], SetSyncedPrefAction<K>] {
  const [prefs, setPrefs] = useSyncedPrefs();
  return [prefs[prefName], value => setPrefs({ [prefName]: value })];
}
