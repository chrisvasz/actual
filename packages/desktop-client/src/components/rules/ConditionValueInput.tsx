import { TagMultiAutocomplete } from '#components/autocomplete/TagMultiAutocomplete';
import { BetweenAmountInput } from '#components/util/AmountInput';
import { BetweenDateInput } from '#components/util/BetweenDateInput';
import { GenericInput } from '#components/util/GenericInput';
import { useDateFormat } from '#hooks/useDateFormat';

import { hasListValue, isRecurConfig } from './ruleDrafts';
import type { ConditionDraft } from './ruleDrafts';

type ConditionValueInputProps = {
  condition: ConditionDraft;
  onChange: (condition: ConditionDraft) => void;
};

/** The input for a condition's value, which depends on its type and op */
export function ConditionValueInput({
  condition,
  onChange,
}: ConditionValueInputProps) {
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const { inputKey } = condition;

  switch (condition.type) {
    case 'id':
      return hasListValue(condition) ? (
        <GenericInput
          key={inputKey}
          type="id"
          field={condition.field}
          op={condition.op}
          multi
          value={condition.value}
          onChange={value => onChange({ ...condition, value, error: null })}
        />
      ) : (
        <GenericInput
          key={inputKey}
          type="id"
          field={condition.field}
          op={condition.op}
          value={condition.value}
          onChange={value => onChange({ ...condition, value, error: null })}
        />
      );

    case 'string':
      if (hasListValue(condition)) {
        return (
          <GenericInput
            key={inputKey}
            type="string"
            multi
            value={condition.value}
            onChange={value => onChange({ ...condition, value, error: null })}
          />
        );
      }
      if (condition.op === 'hasTags' || condition.op === 'hasAnyTag') {
        return (
          <TagMultiAutocomplete
            key={inputKey}
            value={condition.value}
            setValue={value => onChange({ ...condition, value, error: null })}
          />
        );
      }
      return (
        <GenericInput
          key={inputKey}
          type="string"
          value={condition.value}
          onChange={value => onChange({ ...condition, value, error: null })}
        />
      );

    case 'number':
      return condition.op === 'isbetween' ? (
        <BetweenAmountInput
          key={inputKey}
          defaultValue={condition.value}
          onChange={value => onChange({ ...condition, value, error: null })}
        />
      ) : (
        <GenericInput
          key={inputKey}
          type="number"
          numberFormatType="currency"
          value={condition.value}
          onChange={value => onChange({ ...condition, value, error: null })}
        />
      );

    case 'date':
      if (condition.op === 'isbetween') {
        return (
          <BetweenDateInput
            key={inputKey}
            value={condition.value}
            dateFormat={dateFormat}
            onChange={value => onChange({ ...condition, value, error: null })}
          />
        );
      }
      // A recurring date comes from a schedule
      const date = condition.value;
      if (isRecurConfig(date)) {
        return (
          <GenericInput
            key={inputKey}
            type="date"
            field="date"
            value={date}
            onChange={value => onChange({ ...condition, value, error: null })}
          />
        );
      }
      return (
        <GenericInput
          key={inputKey}
          type="date"
          field="date"
          value={date ?? ''}
          onChange={(value: string) =>
            onChange({ ...condition, value, error: null })
          }
        />
      );

    case 'boolean':
      return (
        <GenericInput
          key={inputKey}
          type="boolean"
          value={condition.value}
          onChange={value => onChange({ ...condition, value, error: null })}
        />
      );

    default: {
      const unknownCondition: never = condition;
      throw new Error(
        `Unknown condition type: ${JSON.stringify(unknownCondition)}`,
      );
    }
  }
}
