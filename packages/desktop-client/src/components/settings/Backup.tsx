import { SvgExclamationSolid } from '@actual-app/components/icons/v1';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import type { BackupStatus } from '@actual-app/core/types/server-handlers';
import { formatDistanceToNow } from 'date-fns';

import { Alert } from '#components/alerts';
import { isBackupFailing, useBackupStatus } from '#hooks/useBackupStatus';

import { BackupRestore } from './BackupRestore';
import { Setting } from './UI';

/**
 * Where the off-site backup stands: when it last succeeded, and, when it is
 * failing or overdue, what went wrong. Hidden when the server has no backup
 * configured or there is no server. When the status cannot be read, it says
 * so and still offers a restore.
 */
export function BackupSettings() {
  const status = useBackupStatus();
  if (!status || (status !== 'unknown' && status.state === 'disabled')) {
    return null;
  }

  if (status === 'unknown') {
    return (
      <Setting primaryAction={<BackupRestore />}>
        <Alert
          icon={SvgExclamationSolid}
          color={theme.errorText}
          backgroundColor={theme.errorBackground}
          style={{ boxShadow: 'none' }}
        >
          <strong>Backup status unknown.</strong> The server did not answer when
          asked how the off-site backup is going. Check the server's logs.
        </Alert>
      </Setting>
    );
  }

  return (
    <Setting primaryAction={<BackupRestore />}>
      <Text>
        <strong>Off-site backup</strong> copies the server's data to{' '}
        {describeRemote(status.remote)} every night at {status.schedule}, if
        anything changed.
      </Text>
      {isBackupFailing(status) && (
        <Alert
          icon={SvgExclamationSolid}
          color={theme.errorText}
          backgroundColor={theme.errorBackground}
          style={{ boxShadow: 'none' }}
        >
          {failureMessage(status)}
        </Alert>
      )}
      {status.state === 'retrying' && (
        <Alert
          icon={SvgExclamationSolid}
          color={theme.warningText}
          backgroundColor={theme.warningBackground}
          style={{ boxShadow: 'none' }}
        >
          <strong>
            {nights(status.failedNights)} in a row failed to back up
          </strong>
          {lastError(status)}. It will retry every hour, and warns in the
          sidebar after {ALERT_AFTER_NIGHTS} failed nights.
        </Alert>
      )}
      <Text style={{ color: theme.pageTextSubdued }}>
        {lastSuccess(status)}
      </Text>
    </Setting>
  );
}

function failureMessage(status: BackupStatus) {
  if (status.state === 'stale') {
    return (
      <>
        <strong>Backup overdue.</strong> Changes have gone {ALERT_AFTER_NIGHTS}{' '}
        nights without a backup.
      </>
    );
  }
  return (
    <>
      <strong>Backup failing for {nights(status.failedNights)} in a row</strong>
      {lastError(status)}
    </>
  );
}

function lastError(status: BackupStatus) {
  if (!status.lastError) {
    return null;
  }
  return (
    <>
      : <span style={{ fontFamily: 'monospace' }}>{status.lastError}</span>
    </>
  );
}

function nights(count: number) {
  return count === 1 ? '1 night' : `${count} nights`;
}

function lastSuccess(status: BackupStatus) {
  if (status.lastSuccessAt == null) {
    return status.state === 'pending'
      ? 'The first backup has not run yet.'
      : 'No backup has succeeded yet.';
  }
  return (
    <>
      Last backup {ago(status.lastSuccessAt)}
      {status.lastSuccessFile && <> ({status.lastSuccessFile})</>}.
    </>
  );
}

// Mirrors ALERT_AFTER_NIGHTS in the sync server's drive-backup.ts.
const ALERT_AFTER_NIGHTS = 3;

function ago(time: number) {
  return formatDistanceToNow(time, { addSuffix: true });
}

function describeRemote(remote: string) {
  const [name, folder] = remote.split(':');
  const place = name === 'gdrive' ? 'Google Drive' : name;
  return folder ? `${place} (${folder})` : place;
}
