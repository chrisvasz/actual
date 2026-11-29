import type { AccountKind } from '@actual-app/core/types/models';

/** Each kind of account to pick from, a standard account first */
export const ACCOUNT_KIND_OPTIONS: Array<readonly [AccountKind | '', string]> =
  [
    ['', 'Standard'],
    ['loan', 'Loan'],
    ['401k', '401(k)'],
    ['hsa', 'HSA'],
  ];

/** Whether the kind tracks contributions against a yearly limit */
export function hasContributionLimit(
  kind: AccountKind | '' | null | undefined,
): kind is '401k' | 'hsa' {
  return kind === '401k' || kind === 'hsa';
}
