import * as monthUtils from '@actual-app/core/shared/months';
import type {
  PolicyEntity,
  PolicyFields,
  PolicyKind,
} from '@actual-app/core/types/models';

/** Each kind of policy, in the order the page groups them */
export const POLICY_KIND_OPTIONS: Array<readonly [PolicyKind, string]> = [
  ['life', 'Life'],
  ['disability', 'Disability'],
  ['identity_theft', 'Identity theft'],
  ['other', 'Other'],
];

export type PolicyGroup = {
  kind: PolicyKind;
  label: string;
  policies: PolicyEntity[];
  /** The group's coverage added up: monthly for disability, else lump sums */
  coverage: number;
};

/** Policies grouped by kind, in `POLICY_KIND_OPTIONS` order, empty groups left out */
export function groupPolicies(
  policies: readonly PolicyEntity[],
): PolicyGroup[] {
  return POLICY_KIND_OPTIONS.map(([kind, label]) => {
    const ofKind = policies.filter(policy => policy.kind === kind);
    return {
      kind,
      label,
      policies: ofKind,
      coverage: ofKind.reduce((sum, policy) => sum + (policy.coverage ?? 0), 0),
    };
  }).filter(group => group.policies.length > 0);
}

/** Whether a policy's coverage is a monthly benefit rather than a lump sum */
export function paysMonthly(kind: PolicyKind): boolean {
  return kind === 'disability';
}

/** What a policy's premiums cost in a year, in integer cents */
export function yearlyPremium(policy: PolicyEntity): number {
  if (policy.premium == null) {
    return 0;
  }
  return policy.premium_period === 'year'
    ? policy.premium
    : policy.premium * 12;
}

/** A term month, like 2041-03, as "Mar 2041" */
export function monthLabel(month: string): string {
  return monthUtils.format(month, 'MMM yyyy');
}

/** Whole years from `today`'s month to `end`, never below zero */
export function yearsLeft(end: string, today: string): number {
  return Math.max(
    0,
    Math.floor(monthUtils.differenceInCalendarMonths(end, today) / 12),
  );
}

/**
 * How far through its term a policy is, from 0 to 1, or null without both
 * term months
 */
export function termProgress(
  policy: Pick<PolicyEntity, 'term_start' | 'term_end'>,
  today: string,
): number | null {
  const { term_start, term_end } = policy;
  if (!term_start || !term_end) {
    return null;
  }
  const total = monthUtils.differenceInCalendarMonths(term_end, term_start);
  if (total <= 0) {
    return null;
  }
  const done = monthUtils.differenceInCalendarMonths(today, term_start);
  return Math.min(1, Math.max(0, done / total));
}

/**
 * A month typed as 2041-03, 2041-3 or 3/2041, as 2041-03; null when empty,
 * undefined when it can't be read
 */
export function parseMonth(value: string): string | null | undefined {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  const yearFirst = /^(\d{4})-(\d{1,2})$/.exec(trimmed);
  const monthFirst = /^(\d{1,2})\/(\d{4})$/.exec(trimmed);
  const year = yearFirst?.[1] ?? monthFirst?.[2];
  const month = Number(yearFirst?.[2] ?? monthFirst?.[1]);
  if (!year || !(month >= 1 && month <= 12)) {
    return undefined;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * The fields that differ from the policy as stored, so saving writes only
 * what was edited. Empty text and zero amounts count as unset, as they're
 * stored.
 */
export function changedPolicyFields(
  policy: PolicyEntity,
  fields: PolicyFields,
): Partial<PolicyFields> {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([key, value]) =>
        comparable(value) !== comparable(policy[key as keyof PolicyFields]),
    ),
  );
}

function comparable(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.trim() || null;
  }
  return value === 0 ? null : value;
}
