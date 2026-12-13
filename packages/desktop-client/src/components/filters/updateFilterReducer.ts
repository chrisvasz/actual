import { currentDay } from '@actual-app/core/shared/months';
import { FIELD_TYPES } from '@actual-app/core/shared/rules';
import type {
  RuleConditionEntity,
  RuleConditionOp,
} from '@actual-app/core/types/models';

import { isBetween } from '#components/rules/ruleDrafts';
import type { RuleField } from '#components/rules/ruleDrafts';

/** Any value a filter holds while it's edited; `null` until one is entered */
export type FilterValue = RuleConditionEntity['value'] | null;

/** The filter being edited */
export type FilterState = {
  field: RuleField;
  op: RuleConditionOp;
  value: FilterValue;
};

export type FilterAction =
  | { type: 'set-op'; op: RuleConditionOp }
  | { type: 'set-value'; value: FilterValue };

export function updateFilterReducer(
  state: FilterState,
  action: FilterAction,
): FilterState {
  switch (action.type) {
    case 'set-op': {
      const type = FIELD_TYPES.get(state.field);
      let value = state.value;

      // `isbetween` holds a `{ num1, num2 }` pair instead of a single value
      if (action.op === 'isbetween' && state.op !== 'isbetween') {
        if (type === 'date') {
          const bound =
            typeof value === 'string' && value ? value : currentDay();
          value = { num1: bound, num2: bound };
        } else {
          const bound = typeof value === 'number' && value ? value : 0;
          value = { num1: bound, num2: bound };
        }
      } else if (state.op === 'isbetween' && action.op !== 'isbetween') {
        value = isBetween(value) ? value.num1 : null;
      }

      if (
        (type === 'id' || type === 'string') &&
        state.field !== 'notes' &&
        (action.op === 'contains' ||
          action.op === 'matches' ||
          action.op === 'is' ||
          action.op === 'doesNotContain' ||
          action.op === 'isNot' ||
          action.op === 'hasTags' ||
          action.op === 'hasAnyTag' ||
          action.op === 'onBudget' ||
          action.op === 'offBudget')
      ) {
        // When switching to single-value operators, convert array to first element
        if (Array.isArray(value)) {
          value = value.length > 0 ? value[0] : null;
        }
      } else if (
        (type === 'id' || type === 'string') &&
        state.field !== 'notes' &&
        (action.op === 'oneOf' || action.op === 'notOneOf')
      ) {
        // Convert single value to array when switching to oneOf/notOneOf
        if (value === null || value === undefined) {
          value = [];
        } else if (typeof value === 'string') {
          value = [value];
        }
      }
      return { ...state, op: action.op, value };
    }
    case 'set-value': {
      const type = FIELD_TYPES.get(state.field);
      return {
        ...state,
        value: type === 'number' && action.value == null ? 0 : action.value,
      };
    }
    default: {
      const unknownAction: never = action;
      throw new Error(`Unhandled action: ${JSON.stringify(unknownAction)}`);
    }
  }
}
