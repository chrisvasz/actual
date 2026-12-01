import { SvgExclamationSolid } from '@actual-app/components/icons/v1';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { Link } from '#components/common/Link';
import { isBackupFailing, useBackupStatus } from '#hooks/useBackupStatus';

/**
 * A red line under the sync status, shown on every page while the off-site
 * backup is failing or overdue, linking to the details in Settings.
 */
export function BackupStatusLine() {
  const status = useBackupStatus();
  if (!isBackupFailing(status)) {
    return null;
  }

  const label =
    status === 'unknown'
      ? 'Backup status unknown'
      : status?.state === 'stale'
        ? 'Backup overdue'
        : 'Backup failing';

  return (
    <View role="alert" style={{ marginTop: 2 }}>
      <Link
        variant="internal"
        to="/settings"
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.xs,
          fontSize: 11,
          fontWeight: 600,
          color: theme.sidebarTextFailed,
          textDecoration: 'none',
          ...styles.ellipsisText,
        }}
      >
        <SvgExclamationSolid width={10} height={10} style={{ flexShrink: 0 }} />
        {label}
      </Link>
    </View>
  );
}
