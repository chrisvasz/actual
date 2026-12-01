import type { PayeeEntity } from './payee';

/**
 * What a policy covers, which decides what its coverage means: a disability
 * policy pays a monthly benefit, any other kind a lump sum.
 */
export type PolicyKind = 'life' | 'disability' | 'identity_theft' | 'other';

/** How often a policy's premium is paid */
export type PremiumPeriod = 'month' | 'year';

/**
 * An insurance policy, like term life or long-term disability. It isn't an
 * account: it has no transactions or balance, so it stays out of net worth.
 */
export type PolicyEntity = {
  id: string;
  name: string;
  kind: PolicyKind;
  insurer: string | null;
  policy_number: string | null;
  /** The insurer's web page for the policy, an http(s) URL; null when not set */
  url: string | null;
  /** Whose life or income the policy covers */
  insured: string | null;
  beneficiary: string | null;
  /**
   * What the policy pays, in integer cents: a monthly benefit for a
   * disability policy, else a lump sum; null when not set
   */
  coverage: number | null;
  /** Each premium in integer cents; null for one the policy holder doesn't pay */
  premium: number | null;
  premium_period: PremiumPeriod;
  /** The payee premiums are paid to, whose transactions are the payments; null when not set */
  payee: PayeeEntity['id'] | null;
  /** The month coverage started, like 2021-03; null when not set */
  term_start: string | null;
  /** The month coverage ends, like 2041-03; null when it has no set end */
  term_end: string | null;
  notes: string | null;
  sort_order: number;
};

/** A policy's fields as a client sends them, without its id or order */
export type PolicyFields = Omit<PolicyEntity, 'id' | 'sort_order'>;
