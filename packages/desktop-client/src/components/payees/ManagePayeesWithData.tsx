import React, { useEffect } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import * as undo from '@actual-app/core/platform/client/undo';
import type { Diff } from '@actual-app/core/shared/util';
import type { NewRuleEntity, PayeeEntity } from '@actual-app/core/types/models';

import { useNavigate } from '#hooks/useNavigate';
import { useOrphanedPayees } from '#hooks/useOrphanedPayees';
import { usePayeeLastUsed } from '#hooks/usePayeeLastUsed';
import { usePayeeRuleCounts } from '#hooks/usePayeeRuleCounts';
import { usePayees } from '#hooks/usePayees';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import { clearPendingUndo } from '#undo';

import { ManagePayees } from './ManagePayees';

type ManagePayeesWithDataProps = {
  initialSelectedIds: string[];
};

export function ManagePayeesWithData({
  initialSelectedIds,
}: ManagePayeesWithDataProps) {
  // Live reads: each follows the changes (merges, renames, undo, sync) that
  // concern it
  const payees = usePayees();
  const orphanedPayees = useOrphanedPayees();
  const ruleCounts = usePayeeRuleCounts();
  const lastUsed = usePayeeLastUsed();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    // An undo that opened this screen is left pending for it. Its changes
    // already show, so just clear it, or a later screen would act on it
    const lastUndoEvent = undo.getUndoState('undoEvent');
    if (lastUndoEvent) {
      clearPendingUndo(lastUndoEvent);
    }
  }, []);

  function onViewRules(id: PayeeEntity['id']) {
    dispatch(
      pushModal({ modal: { name: 'manage-rules', options: { payeeId: id } } }),
    );
  }

  function onViewTransactions(ids: Array<PayeeEntity['id']>) {
    const filterConditions = [
      ids.length === 1
        ? { field: 'payee', op: 'is', value: ids[0], type: 'id' }
        : { field: 'payee', op: 'oneOf', value: ids, type: 'id' },
    ];
    void navigate('/accounts', { state: { filterConditions } });
  }

  function onCreateRule(id: PayeeEntity['id']) {
    const rule: NewRuleEntity = {
      stage: null,
      conditionsOp: 'and',
      conditions: [
        {
          field: 'payee',
          op: 'is',
          value: id,
          type: 'id',
        },
      ],
      actions: [
        {
          op: 'set',
          field: 'category',
          value: null,
          type: 'id',
        },
      ],
    };
    dispatch(pushModal({ modal: { name: 'edit-rule', options: { rule } } }));
  }

  return (
    <ManagePayees
      payees={payees}
      ruleCounts={ruleCounts}
      lastUsed={lastUsed}
      orphanedPayees={orphanedPayees}
      initialSelectedIds={initialSelectedIds}
      onBatchChange={async (changes: Diff<PayeeEntity>) => {
        await send('payees-batch-change', changes);
      }}
      onMerge={async ([targetId, ...mergeIds]) => {
        await send('payees-merge', { targetId, mergeIds });
      }}
      onViewRules={onViewRules}
      onCreateRule={onCreateRule}
      onViewTransactions={onViewTransactions}
    />
  );
}
