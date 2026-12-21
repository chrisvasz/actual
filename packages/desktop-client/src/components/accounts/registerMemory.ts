import type {
  RuleConditionEntity,
  TransactionFilterEntity,
} from '@actual-app/core/types/models';

import type { SavedFilter } from '#components/filters/SavedFilterMenuButton';

export type ConditionEntity =
  | Partial<RuleConditionEntity>
  | TransactionFilterEntity;

/** How a register was left: put back when it's opened again in this tab. */
export type RegisterView = {
  search: string;
  filterConditions: ConditionEntity[];
  filterConditionsOp: 'and' | 'or';
  filterId: SavedFilter | undefined;
  sort: {
    ascDesc: 'asc' | 'desc';
    field: string;
    prevField?: string | undefined;
    prevAscDesc?: 'asc' | 'desc' | undefined;
  } | null;
  isReconciling: boolean;
};

/** What was typed into an account's open reconcile panel. */
export type ReconcileDraft = { date: string; balance: string };

// Kept for this tab's session only: a reload starts every register afresh
const views = new Map<string, RegisterView>();
const reconcileDrafts = new Map<string, ReconcileDraft>();

export function rememberRegisterView(key: string, view: RegisterView) {
  const isDefault =
    view.search === '' &&
    view.filterConditions.length === 0 &&
    view.sort === null &&
    !view.isReconciling;
  if (isDefault) {
    views.delete(key);
  } else {
    views.set(key, view);
  }
}

export function recallRegisterView(key: string): RegisterView | undefined {
  return views.get(key);
}

export function rememberReconcileDraft(
  accountId: string,
  draft: ReconcileDraft,
) {
  reconcileDrafts.set(accountId, draft);
}

export function recallReconcileDraft(
  accountId: string,
): ReconcileDraft | undefined {
  return reconcileDrafts.get(accountId);
}

export function forgetReconcileDraft(accountId: string) {
  reconcileDrafts.delete(accountId);
}
