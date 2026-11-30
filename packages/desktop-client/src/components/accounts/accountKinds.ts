import type { AccountKind } from '@actual-app/core/types/models';

/** Each kind of account to pick from, a standard account first */
export const ACCOUNT_KIND_OPTIONS: Array<readonly [AccountKind | '', string]> =
  [
    ['', 'Standard'],
    ['loan', 'Loan'],
    ['mortgage', 'Mortgage'],
    ['401k', '401(k)'],
    ['hsa', 'HSA'],
    ['investment', 'Investment'],
  ];

/** Whether the kind is a loan with an interest rate and payment */
export function hasLoanTerms(
  kind: AccountKind | '' | null | undefined,
): kind is 'loan' | 'mortgage' {
  return kind === 'loan' || kind === 'mortgage';
}

/** Whether the kind tracks contributions against a yearly limit */
export function hasContributionLimit(
  kind: AccountKind | '' | null | undefined,
): kind is '401k' | 'hsa' {
  return kind === '401k' || kind === 'hsa';
}

/** Whether the kind projects its balance to a target year */
export function hasProjection(
  kind: AccountKind | '' | null | undefined,
): kind is '401k' | 'investment' {
  return kind === '401k' || kind === 'investment';
}
