import { createApp } from '#server/app';
import * as db from '#server/db';
import { SORT_INCREMENT } from '#server/db/sort';
import { liveRead, registerLiveReads } from '#server/live-reads';
import { mutator } from '#server/mutators';
import { undoable } from '#server/undo';
import type {
  PolicyEntity,
  PolicyFields,
  PolicyKind,
  PremiumPeriod,
} from '#types/models';

export type PoliciesHandlers = {
  'policies-get': typeof getPolicies;
  'policy-create': typeof createPolicy;
  'policy-update': typeof updatePolicy;
  'policy-delete': typeof deletePolicy;
};

export const app = createApp<PoliciesHandlers>();
app.method('policies-get', getPolicies);
app.method('policy-create', mutator(undoable(createPolicy)));
app.method('policy-update', mutator(undoable(updatePolicy)));
app.method('policy-delete', mutator(undoable(deletePolicy)));

export const policyLiveReads = registerLiveReads({
  'policies-get': liveRead({
    tables: ['policies'],
    empty: () => [],
    read: readPolicies,
  }),
});

type DbPolicy = {
  id: string;
  name: string | null;
  kind: string | null;
  insurer: string | null;
  policy_number: string | null;
  url: string | null;
  insured: string | null;
  beneficiary: string | null;
  coverage: number | null;
  premium: number | null;
  premium_period: string | null;
  payee: string | null;
  term_start: string | null;
  term_end: string | null;
  notes: string | null;
  sort_order: number | null;
};

const KINDS: readonly PolicyKind[] = ['life', 'disability', 'other'];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function readPolicies(): PolicyEntity[] {
  const rows = db.all<DbPolicy>(
    `SELECT * FROM policies WHERE tombstone = 0 ORDER BY sort_order, id`,
  );
  return rows.map(row => ({
    id: row.id,
    sort_order: row.sort_order ?? 0,
    ...normalizePolicy(row),
  }));
}

/**
 * A policy's fields made safe to store and show: a known kind and premium
 * period, trimmed text with empty text as null, whole non-negative amounts,
 * term months like 2041-03 and an http(s) web address, dropping anything else.
 */
export function normalizePolicy(
  fields: Partial<Record<keyof PolicyFields, unknown>>,
): PolicyFields {
  return {
    name: text(fields.name) ?? 'Untitled policy',
    kind: KINDS.find(kind => kind === fields.kind) ?? 'other',
    insurer: text(fields.insurer),
    policy_number: text(fields.policy_number),
    url: webUrl(fields.url),
    insured: text(fields.insured),
    beneficiary: text(fields.beneficiary),
    coverage: amount(fields.coverage),
    premium: amount(fields.premium),
    premium_period: (fields.premium_period === 'year'
      ? 'year'
      : 'month') satisfies PremiumPeriod,
    payee: text(fields.payee),
    term_start: month(fields.term_start),
    term_end: month(fields.term_end),
    notes: text(fields.notes),
  };
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** A web address, with https:// added when it has no scheme; null if not one */
function webUrl(value: unknown): string | null {
  const trimmed = text(value);
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    return (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.hostname.includes('.')
      ? withScheme
      : null;
  } catch {
    return null;
  }
}

function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

function month(value: unknown): string | null {
  return typeof value === 'string' && MONTH.test(value) ? value : null;
}

async function getPolicies(): Promise<PolicyEntity[]> {
  return readPolicies();
}

async function createPolicy(fields: PolicyFields): Promise<PolicyEntity['id']> {
  const last = db.first<Pick<DbPolicy, 'sort_order'>>(
    `SELECT sort_order FROM policies WHERE tombstone = 0 ORDER BY sort_order DESC, id DESC LIMIT 1`,
  );
  return db.insertWithUUID('policies', {
    ...normalizePolicy(fields),
    sort_order: (last?.sort_order ?? 0) + SORT_INCREMENT,
  });
}

async function updatePolicy({
  id,
  ...fields
}: PolicyFields & Pick<PolicyEntity, 'id'>): Promise<void> {
  db.update('policies', { id, ...normalizePolicy(fields) });
}

async function deletePolicy({
  id,
}: Pick<PolicyEntity, 'id'>): Promise<PolicyEntity['id']> {
  db.delete_('policies', id);
  return id;
}
