import type { ConditionOptions, RuleField } from '#components/rules/ruleDrafts';

/** What the filter editor's field picker shows for a field */
export type FilterSubfield =
  | RuleField
  | 'month'
  | 'year'
  | 'amount-inflow'
  | 'amount-outflow';

export function subfieldFromFilter({
  field,
  options,
  value,
}: {
  field: RuleField;
  options?: ConditionOptions;
  value: unknown;
}): FilterSubfield {
  if (field === 'date') {
    if (typeof value === 'string') {
      if (value.length === 7) {
        return 'month';
      } else if (value.length === 4) {
        return 'year';
      }
    }
  }

  if (field === 'amount') {
    if (options && options.inflow) {
      return 'amount-inflow';
    } else if (options && options.outflow) {
      return 'amount-outflow';
    }
  }

  return field;
}
