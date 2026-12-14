import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { FocusScope } from 'react-aria';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { Menu } from '@actual-app/components/menu';
import { Popover } from '@actual-app/components/popover';
import { Select } from '@actual-app/components/select';
import { SpaceBetween } from '@actual-app/components/space-between';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import { getMonthYearFormat } from '@actual-app/core/shared/months';
import {
  FIELD_TYPES,
  getFieldError,
  getValidOps,
  isFieldOfType,
  isRuleField,
} from '@actual-app/core/shared/rules';
import { titleFirst } from '@actual-app/core/shared/util';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type {
  RuleConditionEntity,
  RuleConditionOp,
  TransactionFilterEntity,
} from '@actual-app/core/types/models';
import {
  format as formatDate,
  isValid as isDateValid,
  parse as parseDate,
} from 'date-fns';

import { TagMultiAutocomplete } from '#components/autocomplete/TagMultiAutocomplete';
import { isBetween, isRecurConfig } from '#components/rules/ruleDrafts';
import type {
  Between,
  ConditionOptions,
  RuleField,
} from '#components/rules/ruleDrafts';
import { AmountInput, BetweenAmountInput } from '#components/util/AmountInput';
import { BetweenDateInput } from '#components/util/BetweenDateInput';
import { GenericInput } from '#components/util/GenericInput';
import { useAccountGroups } from '#hooks/useAccountGroups';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useHotkeys } from '#hooks/useHotkeys';
import { usePayees } from '#hooks/usePayees';
import { useTransactionFilters } from '#hooks/useTransactionFilters';
import { mapField } from '#util/rule';

import { CompactFiltersButton } from './CompactFiltersButton';
import { FiltersButton } from './FiltersButton';
import { OpButton } from './OpButton';
import { PayeeFilter } from './PayeeFilter';
import { subfieldFromFilter } from './subfieldFromFilter';
import type { FilterSubfield } from './subfieldFromFilter';
import { subfieldToOptions } from './subfieldToOptions';
import { updateFilterReducer } from './updateFilterReducer';
import type {
  FilterAction,
  FilterState,
  FilterValue,
} from './updateFilterReducer';

/** A filter as the editor submits it, before it's checked and stored */
type FilterCondition = FilterState & { options?: ConditionOptions };

type IdOp = 'is' | 'isNot' | 'oneOf' | 'notOneOf';
type MultiIdOp = 'oneOf' | 'notOneOf';

type AmountInputRef = HTMLInputElement & {
  getCurrentAmount: () => IntegerAmount;
};

let isDatepickerClick = false;

const filterFields: RuleField[] = [
  'date',
  'account',
  'payee',
  'notes',
  'category',
  'amount',
  'cleared',
  'reconciled',
  'transfer',
];

type ConfigureFieldProps = FilterState & {
  initialSubfield?: FilterSubfield;
  dispatch: (action: FilterAction) => void;
  onApply: (cond: FilterCondition) => void;
};

function ConfigureField({
  field: initialField,
  initialSubfield = initialField,
  op,
  value,
  dispatch,
  onApply,
}: ConfigureFieldProps) {
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const accounts = useAccounts();
  const categories = useCategories();
  const payees = usePayees();
  const accountGroups = useAccountGroups();
  const field =
    initialField === 'category_group'
      ? 'category'
      : initialField === 'account_group'
        ? 'account'
        : initialField;
  const [subfield, setSubfield] = useState<FilterSubfield>(initialSubfield);
  const isAccountGroup = field === 'account' && subfield === 'account_group';
  const fieldOptions = subfieldToOptions(field, subfield);
  const inputRef = useRef<AmountInputRef>(null);
  const prevOp = useRef<RuleConditionOp | null>(null);
  const prevSubfield = useRef<FilterSubfield | null>(null);

  useEffect(() => {
    if (prevOp.current !== op && inputRef.current) {
      inputRef.current.focus();
    }
    prevOp.current = op;
  }, [op]);

  useEffect(() => {
    if (prevSubfield.current !== subfield && inputRef.current) {
      inputRef.current.focus();
    }
    prevSubfield.current = subfield;
  }, [subfield]);

  const type = FIELD_TYPES.get(field);
  const isBetweenOp = (op: RuleConditionOp) => op === 'isbetween';
  // Ranges aren't offered on the inflow/outflow subfields, matching the rules
  // editor (see `ConditionsList` in `RuleEditor`)
  let ops = getValidOps(isAccountGroup ? 'account_group' : field).filter(
    op => !isBetweenOp(op) || !(fieldOptions?.inflow || fieldOptions?.outflow),
  );

  // Month and year fields are quite hacky right now! Figure out how
  // to clean this up later
  if (subfield === 'month' || subfield === 'year') {
    ops = ['is'];
  }

  const formattedValue = useMemo((): FilterValue => {
    if (
      field === 'date' &&
      subfield === 'month' &&
      typeof value === 'string' &&
      /^\d{4}-\d{2}$/.test(value)
    ) {
      const date = parseDate(value, 'yyyy-MM', new Date());
      if (isDateValid(date)) {
        return formatDate(date, getMonthYearFormat(dateFormat));
      }
    }
    return value;
  }, [value, field, subfield, dateFormat]);

  // For ops that filter based on IDs
  const isIdOp = (op: RuleConditionOp): op is IdOp =>
    ['is', 'isNot', 'oneOf', 'notOneOf'].includes(op);
  // For ops that use exact matching with a single stored ID value
  const isSingleIdOp = (op: RuleConditionOp) => ['is', 'isNot'].includes(op);
  // For ops that use exact matching with multiple stored ID values
  const isMultiIdOp = (op: RuleConditionOp): op is MultiIdOp =>
    ['oneOf', 'notOneOf'].includes(op);
  // For ops that use text matching and expect a string input
  const isTextOp = (op: RuleConditionOp) =>
    ['contains', 'matches', 'doesNotContain'].includes(op);
  // For account ops that do not use an input value but should preserve the current value in state
  const isNoValueAccountOp = (op: RuleConditionOp) =>
    ['onBudget', 'offBudget'].includes(op);
  const isTagOp = (op: RuleConditionOp) =>
    ['hasAnyTag', 'hasTags'].includes(op);

  // Convert stored ID value into text
  const resolveIdToText = (field: string, subfield: string, value: unknown) => {
    if (typeof value !== 'string') {
      return '';
    }
    if (field === 'account' && subfield === 'account_group') {
      return accountGroups.find(group => group.id === value)?.name ?? '';
    }
    if (field === 'account') {
      const account = accounts.find(account => account.id === value);
      return account?.name ?? '';
    }
    if (field === 'payee') {
      const payee = payees.find(payee => payee.id === value);
      return payee?.name ?? '';
    }
    if (field === 'category' && subfield === 'category_group') {
      const group = categories.grouped.find(group => group.id === value);
      return group?.name ?? '';
    }
    if (field === 'category' && subfield === 'category') {
      for (const group of categories.grouped) {
        const category = group.categories?.find(
          category => category.id === value,
        );
        if (category) {
          return category.name;
        }
      }
    }
    return '';
  };

  // Convert text into stored ID value
  const resolveTextToId = (field: string, subfield: string, value: unknown) => {
    if (typeof value !== 'string') {
      return null;
    }
    if (field === 'account' && subfield === 'account_group') {
      const matches = accountGroups.filter(group => group.name === value);
      return matches.length === 1 ? matches[0].id : null;
    }
    if (field === 'account') {
      const matches = accounts.filter(account => account.name === value);
      return matches.length === 1 ? matches[0].id : null;
    }
    if (field === 'payee') {
      const matches = payees.filter(payee => payee.name === value);
      return matches.length === 1 ? matches[0].id : null;
    }
    if (field === 'category' && subfield === 'category_group') {
      const matches = categories.grouped.filter(group => group.name === value);
      return matches.length === 1 ? matches[0].id : null;
    }
    if (field === 'category' && subfield === 'category') {
      const matches = [];
      for (const group of categories.grouped) {
        for (const category of group.categories || []) {
          if (category.name === value) {
            matches.push(category);
          }
        }
      }
      return matches.length === 1 ? matches[0].id : null;
    }
    return null;
  };

  const isIdField =
    field === 'account' || field === 'payee' || field === 'category';

  // Converting values when switching between ops is a bit tricky, so we have some specific rules:
  const setOp = (nextOp: RuleConditionOp) => {
    // Single ID -> Text: Convert stored ID to text with one to one mapping
    if (isIdField && isSingleIdOp(op) && isTextOp(nextOp)) {
      dispatch({
        type: 'set-value',
        value: resolveIdToText(field, subfield, value),
      });
    }
    // Text -> Single ID: Only convert if there is a single exact match
    if (isIdField && isTextOp(op) && isSingleIdOp(nextOp)) {
      const resolvedValue = resolveTextToId(field, subfield, value);
      if (resolvedValue) {
        dispatch({
          type: 'set-value',
          value: resolvedValue,
        });
      }
    }
    // Multi ID -> Text: If there is exactly one selected ID, convert it to text; otherwise clear the value
    if (isIdField && isMultiIdOp(op) && isTextOp(nextOp)) {
      if (Array.isArray(value) && value.length === 1) {
        dispatch({
          type: 'set-value',
          value: resolveIdToText(field, subfield, value[0]) || '',
        });
      } else {
        dispatch({
          type: 'set-value',
          value: '',
        });
      }
    }
    // Text -> Multi ID: Only convert if there is a single exact match and wrap in array
    if (isIdField && isTextOp(op) && isMultiIdOp(nextOp)) {
      const resolvedValue = resolveTextToId(field, subfield, value);
      if (resolvedValue) {
        dispatch({
          type: 'set-value',
          value: resolvedValue ? [resolvedValue] : [],
        });
      }
    }
    // No-value Account -> Text: Preserve the old value while the no-value op is selected,
    // then convert when switching back to text
    if (field === 'account' && isNoValueAccountOp(op) && isTextOp(nextOp)) {
      if (Array.isArray(value)) {
        dispatch({
          type: 'set-value',
          value:
            value.length === 1
              ? resolveIdToText(field, subfield, value[0]) || ''
              : '',
        });
      } else {
        dispatch({
          type: 'set-value',
          value: resolveIdToText(field, subfield, value) || '',
        });
      }
    }
    // No-value Account -> Single-ID: If preserved value is text, resolve to an ID;
    // If it is already a single ID string, keep as-is
    if (field === 'account' && isNoValueAccountOp(op) && isSingleIdOp(nextOp)) {
      if (typeof value === 'string') {
        const resolvedValue = resolveTextToId(field, subfield, value);
        dispatch({
          type: 'set-value',
          value: resolvedValue || value,
        });
      } else {
        dispatch({
          type: 'set-value',
          value: '',
        });
      }
    }
    // No-value Account -> Multi-ID: If the preserved value is text, resolve to a single ID and wrap;
    // if the preserved value is already a single ID string, wrap it directly;
    // otherwise clear
    if (field === 'account' && isNoValueAccountOp(op) && isMultiIdOp(nextOp)) {
      if (typeof value === 'string') {
        const resolvedValue = resolveTextToId(field, subfield, value);

        dispatch({
          type: 'set-value',
          value: resolvedValue ? [resolvedValue] : [value],
        });
      } else {
        dispatch({
          type: 'set-value',
          value: [],
        });
      }
    }
    dispatch({ type: 'set-op', op: nextOp });
  };

  const subfieldSelectOptions = (
    field: 'amount' | 'date' | 'category' | 'account',
  ): Array<readonly [FilterSubfield, string]> => {
    switch (field) {
      case 'account':
        return [
          ['account', 'Account'],
          ['account_group', 'Account group'],
        ];

      case 'amount':
        return [
          ['amount', 'Amount'],
          ['amount-inflow', 'Amount (inflow)'],
          ['amount-outflow', 'Amount (outflow)'],
        ];

      case 'date':
        return [
          ['date', 'Date'],
          ['month', 'Month'],
          ['year', 'Year'],
        ];

      case 'category':
        return [
          ['category', 'Category'],
          ['category_group', 'Category group'],
        ];

      default:
        return [];
    }
  };

  return (
    <FocusScope>
      <View style={{ marginBottom: 10 }}>
        <SpaceBetween style={{ alignItems: 'flex-start' }}>
          {field === 'amount' ||
          field === 'date' ||
          field === 'category' ||
          field === 'account' ? (
            <Select
              options={subfieldSelectOptions(field)}
              value={subfield}
              onChange={sub => {
                setSubfield(sub);

                // Account and group ids don't mix, and a group only takes
                // `is` and `isNot`.
                if (
                  field === 'account' &&
                  (sub === 'account_group') !== isAccountGroup
                ) {
                  dispatch({ type: 'set-op', op: 'is' });
                  dispatch({ type: 'set-value', value: '' });
                  return;
                }

                if (
                  sub === 'month' ||
                  sub === 'year' ||
                  // `isbetween` isn't offered for inflow/outflow amounts
                  (isBetweenOp(op) &&
                    (sub === 'amount-inflow' || sub === 'amount-outflow'))
                ) {
                  dispatch({ type: 'set-op', op: 'is' });
                }
              }}
            />
          ) : (
            <View
              style={{
                flexDirection: 'row',
                width: '100%',
                alignItems: 'center',
                padding: 0,
              }}
            >
              <View style={{ flexGrow: 1 }}>{titleFirst(mapField(field))}</View>
            </View>
          )}
        </SpaceBetween>
      </View>

      <View
        style={{
          color: theme.pageTextLight,
          marginBottom: 10,
        }}
      >
        {field === 'saved' && 'Existing filters will be cleared'}
      </View>

      <SpaceBetween
        gap={5}
        style={{ alignItems: 'flex-start', marginBottom: 15 }}
      >
        {type === 'boolean' ? (
          <>
            <OpButton
              key="true"
              op="true"
              isSelected={value === true}
              onPress={() => {
                dispatch({ type: 'set-op', op: 'is' });
                dispatch({ type: 'set-value', value: true });
              }}
            />
            <OpButton
              key="false"
              op="false"
              isSelected={value === false}
              onPress={() => {
                dispatch({ type: 'set-op', op: 'is' });
                dispatch({ type: 'set-value', value: false });
              }}
            />
          </>
        ) : (
          <>
            {ops.slice(0, 3).map(currOp => (
              <OpButton
                key={currOp}
                op={currOp}
                isSelected={currOp === op}
                onPress={() => setOp(currOp)}
              />
            ))}
            {ops.slice(3, ops.length).map(currOp => (
              <OpButton
                key={currOp}
                op={currOp}
                isSelected={currOp === op}
                onPress={() => setOp(currOp)}
              />
            ))}
          </>
        )}
      </SpaceBetween>

      <Form
        onSubmit={e => {
          e.preventDefault();

          let submitValue = value;

          if (field === 'amount' && !isBetweenOp(op) && inputRef.current) {
            try {
              if (inputRef.current.getCurrentAmount) {
                submitValue = inputRef.current.getCurrentAmount();
              } else {
                const rawValue = inputRef.current.value || '';
                const parsed = format.fromEdit(rawValue, null);
                if (parsed == null) {
                  submitValue = value; // keep previous if parsing failed
                } else {
                  submitValue =
                    fieldOptions?.inflow || fieldOptions?.outflow
                      ? Math.abs(parsed)
                      : parsed;
                }
              }
            } catch {
              submitValue = value;
            }
          }

          onApply({
            // Category and account filters are stored on the field the
            // picker chose
            field: groupField(),
            op,
            value: submitValue,
            options: fieldOptions,
          });
        }}
      >
        {field === 'amount' && isBetweenOp(op) && (
          <View style={{ marginTop: 10 }}>
            <BetweenAmountInput
              defaultValue={amountRange(value)}
              zeroSign="+"
              onChange={v => dispatch({ type: 'set-value', value: v })}
            />
          </View>
        )}
        {field === 'amount' && !isBetweenOp(op) && (
          <AmountInput
            ref={inputRef}
            value={typeof value === 'number' ? value : 0}
            zeroSign="+"
            sign={
              fieldOptions?.inflow || fieldOptions?.outflow ? '+' : undefined
            }
            style={{ marginTop: 10 }}
            onUpdate={v => dispatch({ type: 'set-value', value: v })}
          />
        )}
        {field === 'date' && isBetweenOp(op) && (
          <View style={{ marginTop: 10 }}>
            <BetweenDateInput
              value={dateRange(value)}
              dateFormat={dateFormat}
              onChange={v => dispatch({ type: 'set-value', value: v })}
            />
          </View>
        )}
        {field !== 'amount' &&
          !isBetweenOp(op) &&
          type !== 'boolean' &&
          (field !== 'notes' || !isTagOp(op)) &&
          (field !== 'payee' || !isIdOp(op)) &&
          (field !== 'account' || !isNoValueAccountOp(op)) &&
          valueInput()}
        {field === 'payee' && isIdOp(op) && (
          <PayeeFilter
            value={
              typeof formattedValue === 'string' ||
              isStringArray(formattedValue)
                ? formattedValue
                : null
            }
            op={op}
            onChange={v => dispatch({ type: 'set-value', value: v })}
          />
        )}
        {field === 'notes' && isTagOp(op) && (
          <TagMultiAutocomplete
            value={typeof formattedValue === 'string' ? formattedValue : ''}
            setValue={v => dispatch({ type: 'set-value', value: v })}
          />
        )}
        <SpaceBetween
          style={{
            marginTop: 15,
            justifyContent: 'flex-end',
            alignItems: 'center',
          }}
        >
          <View style={{ flex: 1 }} />
          <Button variant="primary" type="submit">
            Apply
          </Button>
        </SpaceBetween>
      </Form>
    </FocusScope>
  );

  /** The field to store, which is the group field when its subfield is picked */
  function groupField(): RuleField {
    if (field === 'category' && subfield === 'category_group') {
      return 'category_group';
    }
    if (isAccountGroup) {
      return 'account_group';
    }
    return field;
  }

  /** The input for id, string, date and saved-filter values */
  function valueInput() {
    const style = { marginTop: 10 };
    const onChange = (v: FilterValue) =>
      dispatch({ type: 'set-value', value: v });
    const isMulti = isMultiIdOp(op);
    const idField = groupField();

    // Text ops on id fields match names, so they take a string
    if (type === 'id' && !isTextOp(op) && isFieldOfType(idField, 'id')) {
      return isMulti ? (
        <GenericInput
          ref={inputRef}
          type="id"
          field={idField}
          op={op}
          multi
          value={isStringArray(formattedValue) ? formattedValue : []}
          style={style}
          onChange={onChange}
        />
      ) : (
        <GenericInput
          ref={inputRef}
          type="id"
          field={idField}
          op={op}
          value={typeof formattedValue === 'string' ? formattedValue : ''}
          style={style}
          onChange={onChange}
        />
      );
    }
    if (type === 'id' || type === 'string') {
      return isMulti ? (
        <GenericInput
          ref={inputRef}
          type="string"
          multi
          value={isStringArray(formattedValue) ? formattedValue : []}
          style={style}
          onChange={onChange}
        />
      ) : (
        <GenericInput
          ref={inputRef}
          type="string"
          value={typeof formattedValue === 'string' ? formattedValue : ''}
          style={style}
          onChange={onChange}
        />
      );
    }
    if (type === 'date') {
      // A recurring date comes from a schedule's rule
      return subfield === 'date' && isRecurConfig(formattedValue) ? (
        <GenericInput
          ref={inputRef}
          type="date"
          field="date"
          value={formattedValue}
          style={style}
          onChange={onChange}
        />
      ) : (
        <GenericInput
          ref={inputRef}
          type="date"
          field={
            subfield === 'month' || subfield === 'year' ? subfield : 'date'
          }
          value={typeof formattedValue === 'string' ? formattedValue : ''}
          style={style}
          onChange={onChange}
        />
      );
    }
    if (type === 'saved') {
      return (
        <GenericInput
          ref={inputRef}
          type="saved"
          field="saved"
          value={typeof formattedValue === 'string' ? formattedValue : ''}
          style={style}
          onChange={onChange}
        />
      );
    }
    return null;
  }
}

/**
 * Props for the shared report filter picker.
 * Note: the `include` and `exclude` props only control which fields are shown in the picker, they do not limit the fields that can be applied as filters. Additionally, if both `include` and `exclude` are provided, `include` acts as the allowlist before `exclude` is applied.
 */
type FilterButtonProps = {
  /** Gets the new condition, or the saved filter that was picked */
  onApply: (cond: RuleConditionEntity | TransactionFilterEntity) => void;
  compact?: boolean;
  hover?: boolean;
  /** Fields hidden from the picker unless allowed by `include`. */
  exclude?: string[];
  /** If both are provided, `include` acts as the allowlist before `exclude` is applied. */
  include?: string[];
};

/**
 * Returns whether a filter field should be shown in the picker.
 *
 * If both `include` and `exclude` are provided, `include` acts as the
 * allowlist before `exclude` is applied.
 */
function shouldShowFilterField(
  field: string,
  include?: string[],
  exclude?: string[],
) {
  if (include && !include.includes(field)) {
    return false;
  }

  return exclude ? !exclude.includes(field) : true;
}

type FilterButtonState = {
  fieldsOpen: boolean;
  condOpen: boolean;
  /** The filter being configured, once a field is picked */
  filter: FilterState | null;
};

type FilterButtonAction =
  | FilterAction
  | { type: 'close' }
  | { type: 'select-field' }
  | { type: 'configure'; field: RuleField };

function filterButtonReducer(
  state: FilterButtonState,
  action: FilterButtonAction,
): FilterButtonState {
  switch (action.type) {
    case 'select-field':
      return { ...state, fieldsOpen: true, condOpen: false };
    case 'configure': {
      const { field } = action;
      const type = FIELD_TYPES.get(field);
      const ops = getValidOps(field);
      return {
        fieldsOpen: false,
        condOpen: true,
        filter: {
          field,
          op: ops[0],
          value: type === 'boolean' ? true : null,
        },
      };
    }
    case 'close':
      return { fieldsOpen: false, condOpen: false, filter: null };
    default:
      return state.filter
        ? { ...state, filter: updateFilterReducer(state.filter, action) }
        : state;
  }
}

/**
 * Shared filter picker used by reports to choose and apply filter conditions.
 */
export function FilterButton({
  onApply,
  compact,
  hover,
  exclude,
  include,
}: FilterButtonProps) {
  const filters = useTransactionFilters();
  const triggerRef = useRef<HTMLDivElement>(null);
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';

  const [state, dispatch] = useReducer(filterButtonReducer, {
    fieldsOpen: false,
    condOpen: false,
    filter: null,
  });

  async function onValidateAndApply(filter: FilterCondition) {
    let { value } = filter;

    if (filter.field === 'date' && filter.options) {
      if (filter.options.month) {
        const date = parseFilterDate(value, getMonthYearFormat(dateFormat));
        if (date) {
          value = formatDate(date, 'yyyy-MM');
        } else {
          alert('Invalid date format');
          return;
        }
      } else if (filter.options.year) {
        const date = parseFilterDate(value, 'yyyy');
        if (date) {
          value = formatDate(date, 'yyyy');
        } else {
          alert('Invalid date format');
          return;
        }
      }
    }

    const cond = toConditionEntity({ ...filter, value });

    const { error } =
      cond.field === 'saved'
        ? { error: null }
        : await send('rule-validate', {
            conditions: [cond],
            actions: [],
          });

    const saved = filters.find(f => cond.value === f.id);

    if (error && error.conditionErrors.length > 0) {
      const field = titleFirst(mapField(cond.field));
      alert(field + ': ' + getFieldError(error.conditionErrors[0]));
    } else {
      onApply(saved ? saved : cond);
      dispatch({ type: 'close' });
    }
  }
  useHotkeys('f', () => dispatch({ type: 'select-field' }));

  const filterMenuItems: ComponentProps<typeof Menu>['items'] = filterFields
    .filter(field => shouldShowFilterField(field, include, exclude))
    .sort((a, b) => a.localeCompare(b))
    .map(field => ({
      name: field,
      text: titleFirst(mapField(field)),
    }));

  if (shouldShowFilterField('saved', include, exclude)) {
    filterMenuItems.push(Menu.line);
    filterMenuItems.push({
      name: 'saved',
      text: titleFirst(mapField('saved')),
    });
  }

  return (
    <View>
      <View ref={triggerRef}>
        <Tooltip
          style={{
            ...styles.tooltip,
            lineHeight: 1.5,
            padding: '6px 10px',
          }}
          content={<Text>Filters</Text>}
          placement="bottom start"
          triggerProps={{
            // The full-size button already reads "Filter"
            isDisabled: !compact || !hover,
          }}
        >
          {compact ? (
            <CompactFiltersButton
              onPress={() => dispatch({ type: 'select-field' })}
            />
          ) : (
            <FiltersButton onPress={() => dispatch({ type: 'select-field' })} />
          )}
        </Tooltip>
      </View>

      <Popover
        triggerRef={triggerRef}
        placement="bottom start"
        isOpen={state.fieldsOpen}
        onOpenChange={() => dispatch({ type: 'close' })}
        data-testid="filters-select-tooltip"
      >
        <Menu
          onMenuSelect={name => {
            if (typeof name === 'string' && isRuleField(name)) {
              dispatch({ type: 'configure', field: name });
            }
          }}
          items={filterMenuItems}
        />
      </Popover>

      <Popover
        triggerRef={triggerRef}
        placement="bottom start"
        isOpen={state.condOpen}
        onOpenChange={() => {
          dispatch({ type: 'close' });
        }}
        shouldCloseOnInteractOutside={element => {
          // Datepicker selections for some reason register 2x clicks
          // We want to keep the popover open after selecting a date.
          // So we ignore the "close" event on selection + the subsequent event.
          if (element instanceof HTMLElement && element.dataset.pikaYear) {
            isDatepickerClick = true;
            return false;
          }
          if (isDatepickerClick) {
            isDatepickerClick = false;
            return false;
          }

          if (
            element instanceof HTMLElement &&
            (element.closest('[data-testid="account-autocomplete-modal"]') ||
              element.closest('[data-testid="payee-autocomplete-modal"]') ||
              element.closest('[data-testid="category-autocomplete-modal"]'))
          ) {
            return false;
          }

          return true;
        }}
        style={{
          width: 275,
          padding: 15,
          color: theme.menuItemText,
          zIndex: '2500 !important',
        }}
        data-testid="filters-menu-tooltip"
      >
        {state.filter && (
          <ConfigureField
            field={state.filter.field}
            op={state.filter.op}
            value={state.filter.value}
            dispatch={dispatch}
            onApply={onValidateAndApply}
          />
        )}
      </Popover>
    </View>
  );
}

type FilterEditorProps = FilterState & {
  options?: ConditionOptions;
  onSave: (cond: RuleConditionEntity) => void;
  onClose: () => void;
};

export function FilterEditor({
  field,
  op,
  value,
  options,
  onSave,
  onClose,
}: FilterEditorProps) {
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';

  const [state, dispatch] = useReducer(updateFilterReducer, {
    field,
    op,
    value,
  });

  return (
    <ConfigureField
      field={state.field}
      initialSubfield={subfieldFromFilter({ field, options, value })}
      op={state.op}
      value={state.value}
      dispatch={dispatch}
      onApply={filter => {
        let { value } = filter;

        if (filter.field === 'date' && filter.options) {
          if (
            filter.options.month &&
            typeof value === 'string' &&
            !/\d{4}-\d{2}/.test(value)
          ) {
            const date = parseFilterDate(value, getMonthYearFormat(dateFormat));
            if (date) {
              value = formatDate(date, 'yyyy-MM');
            } else {
              alert('Invalid date format');
              return;
            }
          } else if (filter.options.year) {
            const date = parseFilterDate(value, 'yyyy');
            if (date) {
              value = formatDate(date, 'yyyy');
            } else {
              alert('Invalid date format');
              return;
            }
          }
        }

        onSave(toConditionEntity({ ...filter, value }));
        onClose();
      }}
    />
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(v => typeof v === 'string');
}

function amountRange(value: FilterValue): Between<number> {
  return isBetween(value) &&
    typeof value.num1 === 'number' &&
    typeof value.num2 === 'number'
    ? { num1: value.num1, num2: value.num2 }
    : { num1: 0, num2: 0 };
}

function dateRange(value: FilterValue): Between<string> {
  return isBetween(value) &&
    typeof value.num1 === 'string' &&
    typeof value.num2 === 'string'
    ? { num1: value.num1, num2: value.num2 }
    : { num1: '', num2: '' };
}

/** Parses a month or year filter's text, or `null` if it isn't a date */
function parseFilterDate(value: FilterValue, format: string): Date | null {
  if (typeof value !== 'string') {
    return null;
  }
  const date = parseDate(value, format, new Date());
  return isDateValid(date) ? date : null;
}

/** The condition to store, with the empty value its field's type takes */
function toConditionEntity({
  field,
  op,
  value,
  options,
}: FilterCondition): RuleConditionEntity {
  const type = FIELD_TYPES.get(field);
  // The entity type pairs each field with its own ops, which a filter whose
  // field was picked at runtime can't express. `rule-validate` checks it.
  return {
    field,
    op,
    value:
      type === 'string' && value == null
        ? ''
        : type === 'boolean' && value == null
          ? false
          : value,
    options,
    type,
  } as RuleConditionEntity;
}
