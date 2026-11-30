import { useEffect, useState } from 'react';

import { Button } from '@actual-app/components/button';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type {
  BackupBudget,
  BackupEntry,
} from '@actual-app/core/types/server-handlers';
import { format } from 'date-fns';

import { closeBudget } from '#budgetfiles/budgetfilesSlice';
import { useDispatch } from '#redux';

type Restored = { fileId: string; name: string };

/**
 * Picks a backup from Google Drive and restores one of its budgets as a new
 * budget on the server, next to the current one. Nothing is overwritten.
 */
export function BackupRestore() {
  const dispatch = useDispatch();
  const [isOpen, setIsOpen] = useState(false);
  const [backups, setBackups] = useState<BackupEntry[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [budgets, setBudgets] = useState<BackupBudget[] | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restored, setRestored] = useState<Restored | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    let isCurrent = true;
    void send('backup-list').then(result => {
      if (!isCurrent) {
        return;
      }
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setError(null);
      setBackups(result.data);
      setSelected(result.data[0]?.name ?? null);
    });
    return () => {
      isCurrent = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!selected) {
      return;
    }
    let isCurrent = true;
    setBudgets(null);
    setError(null);
    void send('backup-list-budgets', { backup: selected }).then(result => {
      if (!isCurrent) {
        return;
      }
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setBudgets(result.data);
    });
    return () => {
      isCurrent = false;
    };
  }, [selected]);

  async function onRestore(budget: BackupBudget) {
    if (!selected) {
      return;
    }
    setRestoringId(budget.fileId);
    setError(null);
    let result;
    try {
      result = await send('backup-restore-budget', {
        backup: selected,
        fileId: budget.fileId,
      });
    } catch (thrown) {
      result = {
        error: thrown instanceof Error ? thrown.message : String(thrown),
      };
    } finally {
      setRestoringId(null);
    }
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setRestored(result.data);
  }

  function onClose() {
    setIsOpen(false);
    setBackups(null);
    setSelected(null);
    setBudgets(null);
    setRestored(null);
    setError(null);
  }

  function onClose() {
    setIsOpen(false);
    setBackups(null);
    setSelected(null);
    setBudgets(null);
    setRestored(null);
    setError(null);
  }

  if (!isOpen) {
    return (
      <Button onPress={() => setIsOpen(true)}>Restore from a backup…</Button>
    );
  }

  if (restored) {
    return (
      <View style={{ gap: 10, alignItems: 'flex-start' }}>
        <Text>
          Restored as <strong>{restored.name}</strong>. It's in your budget list
          next to the original. Open it to check it, then delete whichever copy
          you don't need.
        </Text>
        <Button variant="primary" onPress={() => void dispatch(closeBudget())}>
          Go to budget list
        </Button>
      </View>
    );
  }

  return (
    <View style={{ gap: 10, width: '100%' }}>
      <Text>
        Restoring adds the budget as a new copy. Your current budgets are not
        changed.
      </Text>
      {backups == null && !error && <Text>Loading backups from Drive…</Text>}
      {backups?.length === 0 && <Text>There are no backups in Drive yet.</Text>}
      {backups != null && backups.length > 0 && selected && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text>Backup from</Text>
          <Select
            value={selected}
            onChange={setSelected}
            options={backups.map(
              backup => [backup.name, describeBackup(backup)] as const,
            )}
          />
        </View>
      )}
      {selected && budgets == null && !error && (
        <Text style={{ color: theme.pageTextSubdued }}>
          Opening that backup…
        </Text>
      )}
      {budgets?.length === 0 && <Text>This backup has no budgets.</Text>}
      {budgets?.map(budget => (
        <View
          key={budget.fileId}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '6px 0',
            borderTop: `1px solid ${theme.tableBorder}`,
          }}
        >
          <Text>
            {budget.name}
            {budget.isDeleted && (
              <Text style={{ color: theme.pageTextSubdued }}> (deleted)</Text>
            )}
            {budget.isEncrypted && (
              <Text style={{ color: theme.pageTextSubdued }}>
                {' '}
                (encrypted: needs the password it had when backed up)
              </Text>
            )}
          </Text>
          <Button
            isDisabled={restoringId != null}
            onPress={() => void onRestore(budget)}
          >
            {restoringId === budget.fileId
              ? 'Restoring…'
              : 'Restore as new budget'}
          </Button>
        </View>
      ))}
      {error && <Text style={{ color: theme.errorText }}>{error}</Text>}
      <Button
        variant="bare"
        style={{ alignSelf: 'flex-start' }}
        onPress={onClose}
      >
        Cancel
      </Button>
    </View>
  );
}

function describeBackup(backup: BackupEntry) {
  const when = format(new Date(backup.takenAt), 'MMM d, yyyy h:mm a');
  const size =
    backup.size >= 1024 * 1024
      ? `${(backup.size / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(backup.size / 1024))} KB`;
  return `${when} · ${size}`;
}
