import type { PayeeEntity } from '@actual-app/core/types/models';

import { useLiveRead } from './useLiveRead';

/** The date (YYYY-MM-DD) of each payee's latest transaction. */
export function usePayeeLastUsed(): Map<PayeeEntity['id'], string> {
  const lastUsed = useLiveRead('payees-get-last-used').data;
  return new Map(Object.entries(lastUsed ?? {}));
}
