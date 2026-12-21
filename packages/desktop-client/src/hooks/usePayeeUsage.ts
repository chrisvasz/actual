import { useSyncExternalStore } from 'react';

import type { PayeeEntity } from '@actual-app/core/types/models';

import { getLiveRead } from '#queries/liveStore';

// One object, so a field with no counts read keeps the same ones
const NO_USAGE: Readonly<Record<PayeeEntity['id'], number>> = {};

const noSubscription = () => () => {
  // Nothing to stop listening to
};
const noUsage = () => undefined;

/**
 * How many transactions each payee had in the past year. Read and kept
 * current only while `enabled`: counting re-runs on every transaction
 * write, so a payee field that isn't being edited shouldn't listen.
 */
export function usePayeeUsage(
  enabled: boolean,
): Readonly<Record<PayeeEntity['id'], number>> {
  const handle = getLiveRead('payees-get-usage');
  const result = useSyncExternalStore(
    enabled ? handle.subscribe : noSubscription,
    enabled ? handle.getSnapshot : noUsage,
  );
  return result?.data ?? NO_USAGE;
}
