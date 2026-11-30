import { useEffect, useState } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import type { BackupStatus } from '@actual-app/core/types/server-handlers';

import { useSyncServerStatus } from './useSyncServerStatus';

// Each request wakes a suspended Fly machine, so poll rarely and lean on the
// focus refresh instead.
const REFRESH_EVERY_MS = 60 * 60 * 1000;

/**
 * The sync server's off-site backup status, refreshed hourly and whenever the
 * window regains focus. Null when there is no server to ask or no one is
 * signed in; 'unknown' when the server is online but the status request
 * failed, so a broken status endpoint does not look like a healthy backup.
 */
export function useBackupStatus(): BackupStatus | 'unknown' | null {
  const serverStatus = useSyncServerStatus();
  const [status, setStatus] = useState<BackupStatus | 'unknown' | null>(null);

  useEffect(() => {
    if (serverStatus !== 'online') {
      setStatus(null);
      return;
    }

    let isCurrent = true;
    async function refresh() {
      const result = await send('get-backup-status');
      if (!isCurrent) {
        return;
      }
      if ('status' in result) {
        setStatus(result.status);
      } else {
        setStatus(result.error === 'network-failure' ? 'unknown' : null);
      }
    }

    void refresh();
    const interval = setInterval(refresh, REFRESH_EVERY_MS);
    window.addEventListener('focus', refresh);
    return () => {
      isCurrent = false;
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [serverStatus]);

  return status;
}

export function isBackupFailing(status: BackupStatus | 'unknown' | null) {
  if (status == null) {
    return false;
  }
  return (
    status === 'unknown' ||
    status.state === 'failing' ||
    status.state === 'stale'
  );
}
