import type { PayeeEntity } from '@actual-app/core/types/models';

export type PayeeSort = {
  field: 'name' | 'last-used';
  direction: 'asc' | 'desc';
};

/** The list's own order: by name, transfer payees last */
export const DEFAULT_PAYEE_SORT: PayeeSort = {
  field: 'name',
  direction: 'asc',
};

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

/**
 * `payees` in the order `sort` asks for. Transfer payees stay after the
 * others, and a payee never used counts as the oldest.
 */
export function sortPayees<T extends PayeeEntity>(
  payees: readonly T[],
  sort: PayeeSort,
  lastUsed: ReadonlyMap<PayeeEntity['id'], string>,
): T[] {
  const sign = sort.direction === 'asc' ? 1 : -1;
  return [...payees].sort((a, b) => {
    const transferOrder =
      Number(a.transfer_acct != null) - Number(b.transfer_acct != null);
    if (transferOrder !== 0) {
      return transferOrder;
    }
    if (sort.field === 'last-used') {
      const order = (lastUsed.get(a.id) ?? '').localeCompare(
        lastUsed.get(b.id) ?? '',
      );
      if (order !== 0) {
        return sign * order;
      }
    }
    const nameOrder = collator.compare(a.name, b.name);
    return sort.field === 'name' ? sign * nameOrder : nameOrder;
  });
}

/** The sort after clicking `field`'s header */
export function nextPayeeSort(
  current: PayeeSort,
  field: PayeeSort['field'],
): PayeeSort {
  if (current.field === field) {
    return {
      field,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    };
  }
  // Most recently used first
  return { field, direction: field === 'last-used' ? 'desc' : 'asc' };
}
