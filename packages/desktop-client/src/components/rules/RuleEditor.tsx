import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import { Button } from '@actual-app/components/button';
import {
  SvgAdd,
  SvgDelete,
  SvgSubtract,
} from '@actual-app/components/icons/v0';
import { SvgInformationOutline } from '@actual-app/components/icons/v1';
import { Menu } from '@actual-app/components/menu';
import { Select } from '@actual-app/components/select';
import { SpaceBetween } from '@actual-app/components/space-between';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { getFieldError, getValidOps } from '@actual-app/core/shared/rules';
import type { ScheduleStatusType } from '@actual-app/core/shared/schedules';
import type {
  NewRuleEntity,
  RuleConditionOp,
  RuleEntity,
  ScheduleEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';
import { v4 as uuidv4 } from 'uuid';

import { FinancialText } from '#components/FinancialText';
import { StatusBadge } from '#components/schedules/StatusBadge';
import { SimpleTransactionsTable } from '#components/transactions/SimpleTransactionsTable';
import { DisplayId } from '#components/util/DisplayId';
import { GenericInput } from '#components/util/GenericInput';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import type { UseFormatResult } from '#hooks/useFormat';
import { useSchedules } from '#hooks/useSchedules';
import { SelectedProvider, useSelected } from '#hooks/useSelected';
import { aqlQuery } from '#queries/aqlQuery';
import { disableUndo, enableUndo } from '#undo';
import { friendlyOp, getAllocationMethods, mapField } from '#util/rule';

import { ConditionValueInput } from './ConditionValueInput';
import {
  changeActionOp,
  changeConditionField,
  changeConditionOp,
  changeSetActionField,
  fromActionDraft,
  fromConditionDraft,
  isRecurConfig,
  makeSetActionDraft,
  newConditionDraft,
  toActionDraft,
  toConditionDraft,
} from './ruleDrafts';
import type {
  ActionDraft,
  ConditionDraft,
  ConditionFieldChoice,
  EditableActionOp,
  RuleField,
  SplitAmountActionDraft,
} from './ruleDrafts';
import { SetValueInput } from './SetValueInput';

type ActionSplit = { id: string; actions: ActionDraft[] };

function getTransactionFields(
  conditions: ConditionDraft[],
  actions: ActionDraft[],
): string[] {
  const fields = ['date'];

  if (conditions.find(c => c.field === 'imported_payee')) {
    fields.push('imported_payee');
  }

  fields.push('payee');

  // Notes actions change the notes field
  const actionFields = actions.flatMap(a => {
    if (a.op === 'set') {
      return [a.field];
    }
    if (a.op === 'prepend-notes' || a.op === 'append-notes') {
      return ['notes'];
    }
    return [];
  });
  const firstActionField =
    actions.length > 0 &&
    actionFields.length > 0 &&
    actions[0].op !== 'set-split-amount' &&
    actions[0].op !== 'link-schedule'
      ? actionFields[0]
      : undefined;
  if (actionFields.includes('category')) {
    fields.push('category');
  } else if (
    firstActionField &&
    !['payee', 'date', 'amount'].includes(firstActionField)
  ) {
    fields.push(firstActionField);
  }

  fields.push('amount');

  return fields;
}

type FieldSelectProps<T extends string> = {
  fields: [T, string][];
  style?: CSSProperties;
  value: T;
  onChange: (value: T) => void;
};

export function FieldSelect<T extends string>({
  fields,
  style,
  value,
  onChange,
}: FieldSelectProps<T>) {
  return (
    <View style={style} data-testid="field-select">
      <Select
        bare
        options={fields}
        value={value}
        onChange={onChange}
        className={css({
          color: theme.pageTextPositive,
          '&[data-hovered]': { color: theme.pageTextPositive },
        })}
      />
    </View>
  );
}

type OpSelectProps<T extends string> = {
  ops: T[];
  type?: string;
  style?: CSSProperties;
  value: T;
  formatOp?: (op: T, type?: string) => string;
  onChange: (name: 'op', value: T) => void;
};

export function OpSelect<T extends string>({
  ops,
  type,
  style,
  value,
  formatOp = friendlyOp,
  onChange,
}: OpSelectProps<T>) {
  const options: Array<readonly [T, string] | typeof Menu.line> = ops
    // We don't support the `contains`, `doesNotContain`, `matches` operators
    // for the id type rules yet
    // TODO: Add matches op support for payees, accounts, categories.
    .filter(op =>
      type === 'id'
        ? ![
            'contains',
            'matches',
            'doesNotContain',
            'hasTags',
            'hasAnyTag',
          ].includes(op)
        : true,
    )
    .map(op => [op, formatOp(op, type)] as const);

  if (type === 'string' || type === 'id') {
    options.splice(Math.ceil(options.length / 2), 0, Menu.line);
  }

  return (
    <View data-testid="op-select">
      <Select
        bare
        options={options}
        value={value}
        onChange={value => onChange('op', value)}
        style={style}
      />
    </View>
  );
}

type AllocationMethod = SplitAmountActionDraft['options']['method'];

type SplitAmountMethodSelectProps = {
  style?: CSSProperties;
  value: AllocationMethod;
  onChange: (value: AllocationMethod) => void;
};
function SplitAmountMethodSelect({
  style,
  value,
  onChange,
}: SplitAmountMethodSelectProps) {
  const methods = getAllocationMethods();
  const options = (Object.keys(methods) as AllocationMethod[]).map(
    method => [method, methods[method]] as const,
  );
  return (
    <View
      style={{ color: theme.pageTextPositive, ...style }}
      data-testid="field-select"
    >
      <Select bare options={options} value={value} onChange={onChange} />
    </View>
  );
}

type EditorButtonsProps = {
  onAdd?: () => void;
  onDelete?: (() => void) | null;
};

function EditorButtons({ onAdd, onDelete }: EditorButtonsProps) {
  return (
    <>
      {onDelete && (
        <Button
          variant="bare"
          onPress={onDelete}
          style={{ padding: 7 }}
          aria-label="Delete entry"
        >
          <SvgSubtract style={{ width: 8, height: 8, color: 'inherit' }} />
        </Button>
      )}
      {onAdd && (
        <Button
          variant="bare"
          onPress={onAdd}
          style={{ padding: 7 }}
          aria-label="Add entry"
        >
          <SvgAdd style={{ width: 10, height: 10, color: 'inherit' }} />
        </Button>
      )}
    </>
  );
}

function FieldError({ type }: { type: string }) {
  return (
    <Text
      style={{
        fontSize: 12,
        textAlign: 'center',
        color: theme.errorText,
        marginBottom: 5,
      }}
    >
      {getFieldError(type)}
    </Text>
  );
}

type EditorProps = {
  error?: string | null;
  style?: CSSProperties;
  children: ReactNode;
};

function Editor({ error, style, children }: EditorProps) {
  return (
    <View style={style} data-testid="editor-row">
      <SpaceBetween gap={5} style={{ alignItems: 'center' }}>
        {children}
      </SpaceBetween>
      {error && <FieldError type={error} />}
    </View>
  );
}

type ConditionEditorProps = {
  ops: RuleConditionOp[];
  condition: ConditionDraft;
  editorStyle?: CSSProperties;
  isSchedule: boolean;
  onChange: (condition: ConditionDraft) => void;
  onDelete: () => void;
  onAdd: () => void;
};

function ConditionEditor({
  ops,
  condition,
  editorStyle,
  isSchedule,
  onChange,
  onDelete,
  onAdd,
}: ConditionEditorProps) {
  const { op, type, options, error } = condition;

  let field: ConditionFieldChoice = condition.field;
  if (field === 'amount' && options) {
    if (options.inflow) {
      field = 'amount-inflow';
    } else if (options.outflow) {
      field = 'amount-outflow';
    }
  }

  return (
    <Editor style={editorStyle} error={error}>
      <FieldSelect
        fields={conditionFields}
        value={field}
        onChange={value => onChange(changeConditionField(condition, value))}
      />
      <OpSelect
        ops={ops}
        value={op}
        type={type}
        onChange={(_, value) => onChange(changeConditionOp(condition, value))}
      />

      <View style={{ flex: 1, minWidth: 80 }}>
        <ConditionValueInput condition={condition} onChange={onChange} />
      </View>

      <SpaceBetween direction="horizontal" gap={0}>
        <EditorButtons
          onAdd={onAdd}
          onDelete={isSchedule && field === 'date' ? null : onDelete}
        />
      </SpaceBetween>
    </Editor>
  );
}

function formatAmount(
  amount: ScheduleEntity['_amount'] | null,
  format: UseFormatResult,
) {
  if (!amount) {
    return format(0, 'financial');
  } else if (typeof amount === 'number') {
    return format(amount, 'financial');
  } else {
    return `${format(amount.num1, 'financial')} to ${format(
      amount.num2,
      'financial',
    )}`;
  }
}

function ScheduleDescription({ id }: { id: ScheduleEntity['id'] }) {
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const format = useFormat();
  const scheduleQuery = q('schedules').filter({ id }).select('*');
  const {
    schedules,
    statusLabels,
    isLoading: isSchedulesLoading,
  } = useSchedules({ query: scheduleQuery });

  if (isSchedulesLoading) {
    return null;
  }

  const [schedule] = schedules;

  // The schedule was deleted
  if (!schedule) {
    return <View style={{ flex: 1 }}>{id}</View>;
  }

  const status = statusLabels.get(schedule.id) as ScheduleStatusType;

  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <SpaceBetween
        gap={5}
        style={{
          marginRight: 15,
        }}
      >
        <SpaceBetween gap={5} style={{ flexWrap: 'nowrap' }}>
          Payee:
          <DisplayId
            type="payees"
            id={schedule._payee}
            noneColor={theme.pageTextLight}
          />
        </SpaceBetween>

        <Text style={{ flexShrink: 0 }}>
          <Text> — </Text>
          Amount:{' '}
          <FinancialText>
            {formatAmount(schedule._amount, format)}
          </FinancialText>
        </Text>

        <Text style={{ flexShrink: 0 }}>
          <Text> — </Text>
          Next: {monthUtils.format(schedule.next_date, dateFormat)}
        </Text>
      </SpaceBetween>
      <StatusBadge status={status} />
    </View>
  );
}

type SetActionField = Extract<
  RuleField,
  'category' | 'payee' | 'notes' | 'cleared' | 'account' | 'date' | 'amount'
>;

const actionFields: SetActionField[] = [
  'category',
  'payee',
  'notes',
  'cleared',
  'account',
  'date',
  'amount',
];

function getActionFields(): [SetActionField, string][] {
  return actionFields.map(field => [field, mapField(field)]);
}
const parentOnlyFields: SetActionField[] = [
  'amount',
  'cleared',
  'account',
  'date',
];
function getSplitActionFields(): [SetActionField, string][] {
  return getActionFields().filter(
    ([field]) => !parentOnlyFields.includes(field),
  );
}

const editableActionOps: EditableActionOp[] = [
  'set',
  'prepend-notes',
  'append-notes',
];

type ActionEditorProps = {
  action: ActionDraft;
  editorStyle?: CSSProperties;
  onChange: (action: ActionDraft) => void;
  onDelete: () => void;
  onAdd: () => void;
};
function ActionEditor({
  action,
  editorStyle,
  onChange,
  onDelete,
  onAdd,
}: ActionEditorProps) {
  return (
    <Editor style={editorStyle} error={action.error}>
      {action.op === 'set' ? (
        <>
          <OpSelect
            ops={editableActionOps}
            value={action.op}
            onChange={(_, op) => onChange(changeActionOp(action, op))}
          />

          <FieldSelect<RuleField>
            fields={
              action.options?.splitIndex
                ? getSplitActionFields()
                : getActionFields()
            }
            value={action.field}
            onChange={field => onChange(changeSetActionField(action, field))}
          />

          <View style={{ flex: 1 }}>
            <SetValueInput action={action} onChange={onChange} />
          </View>
        </>
      ) : action.op === 'set-split-amount' ? (
        <>
          <View
            style={{
              padding: '5px 10px',
              lineHeight: '1em',
              flexShrink: 0,
            }}
          >
            allocate
          </View>

          <SplitAmountMethodSelect
            value={action.options.method}
            onChange={method =>
              onChange({
                ...action,
                options: { ...action.options, method },
                // A remainder split has no value; the others start from the
                // zero their input shows
                value: method === 'remainder' ? null : (action.value ?? 0),
              })
            }
          />

          <View
            style={{
              flex: 1,
              minWidth: action.options.method === 'fixed-percent' ? 45 : 70,
            }}
          >
            {action.options.method !== 'remainder' ? (
              <GenericInput
                key={action.inputKey}
                type="number"
                numberFormatType={
                  action.options.method === 'fixed-percent'
                    ? 'percentage'
                    : 'currency'
                }
                value={action.value ?? 0}
                onChange={value => onChange({ ...action, value })}
              />
            ) : null}
          </View>
        </>
      ) : action.op === 'link-schedule' ? (
        <>
          <View
            style={{
              padding: '5px 10px',
              color: theme.pageTextPositive,
            }}
          >
            {friendlyOp(action.op)}
          </View>
          <ScheduleDescription id={action.value} />
        </>
      ) : (
        <>
          <OpSelect
            ops={editableActionOps}
            value={action.op}
            onChange={(_, op) => onChange(changeActionOp(action, op))}
          />

          <View style={{ flex: 1 }}>
            <GenericInput
              key={action.inputKey}
              type="string"
              value={action.value}
              onChange={value => onChange({ ...action, value })}
            />
          </View>
        </>
      )}

      <SpaceBetween gap={0} style={{ flexShrink: 0 }}>
        <EditorButtons
          onAdd={onAdd}
          onDelete={
            action.op === 'set' ||
            action.op === 'prepend-notes' ||
            action.op === 'append-notes'
              ? onDelete
              : null
          }
        />
      </SpaceBetween>
    </Editor>
  );
}

function StageInfo() {
  return (
    <View style={{ position: 'relative', marginLeft: 5 }}>
      <Tooltip
        content="The stage of a rule allows you to force a specific order. Pre rules always run first, and post rules always run last. Within each stage rules are automatically ordered from least to most specific."
        placement="bottom start"
        style={{
          ...styles.tooltip,
          padding: 10,
          color: theme.pageTextLight,
          maxWidth: 450,
          lineHeight: 1.5,
        }}
      >
        <SvgInformationOutline
          style={{ width: 11, height: 11, color: theme.pageTextLight }}
        />
      </Tooltip>
    </View>
  );
}

type StageButtonProps = {
  selected: boolean;
  children: ReactNode;
  style?: CSSProperties;
  onSelect: () => void;
};
function StageButton({
  selected,
  children,
  style,
  onSelect,
}: StageButtonProps) {
  return (
    <Button
      variant="bare"
      style={{
        fontSize: 'inherit',
        ...(selected && {
          backgroundColor: theme.pillBackgroundSelected,
          ':hover': { backgroundColor: theme.pillBackgroundSelected },
        }),
        ...style,
      }}
      onPress={onSelect}
    >
      {children}
    </Button>
  );
}

type ConditionsListProps = {
  conditionsOp: NewRuleEntity['conditionsOp'];
  conditions: ConditionDraft[];
  editorStyle?: CSSProperties;
  isSchedule: boolean;
  onChangeConditions: (conditions: ConditionDraft[]) => void;
};

function ConditionsList({
  conditionsOp,
  conditions,
  editorStyle,
  isSchedule,
  onChangeConditions,
}: ConditionsListProps) {
  function addCondition(index: number) {
    // (remove the inflow and outflow pseudo-fields since they'd be a pain to get right)
    let fields = conditionFields
      .map(f => f[0])
      .filter(
        (f): f is RuleField => f !== 'amount-inflow' && f !== 'amount-outflow',
      );

    // suggest a sensible next field: the same if 'or' or different if 'and'
    if (conditions.length && conditionsOp === 'or') {
      fields = [conditions[0].field];
    } else {
      fields = fields.filter(
        f => !conditions.some(c => c.field.includes(f) || f.includes(c.field)),
      );
    }
    const field: RuleField = fields[0] || 'payee';

    const copy = [...conditions];
    copy.splice(index + 1, 0, newConditionDraft(field));
    onChangeConditions(copy);
  }

  function addInitialCondition() {
    addCondition(-1);
  }

  function removeCondition(cond: ConditionDraft) {
    onChangeConditions(conditions.filter(c => c !== cond));
  }

  function updateCondition(cond: ConditionDraft, next: ConditionDraft) {
    onChangeConditions(conditions.map(c => (c === cond ? next : c)));
  }

  return conditions.length === 0 ? (
    <Button style={{ alignSelf: 'flex-start' }} onPress={addInitialCondition}>
      Add condition
    </Button>
  ) : (
    <SpaceBetween direction="vertical" gap={10} data-testid="condition-list">
      {conditions.map((cond, i) => {
        let ops = getValidOps(cond.field);

        // Hack for now, these ops should be the only ones available
        // for recurring dates
        if (cond.type === 'date' && isRecurConfig(cond.value)) {
          ops = ['is', 'isapprox'];
        } else if (cond.options?.inflow || cond.options?.outflow) {
          ops = ops.filter(op => op !== 'isbetween');
        }

        return (
          <View key={i} style={{ width: '100%' }}>
            <ConditionEditor
              editorStyle={editorStyle}
              ops={ops}
              condition={cond}
              isSchedule={isSchedule}
              onChange={next => updateCondition(cond, next)}
              onDelete={() => removeCondition(cond)}
              onAdd={() => addCondition(i)}
            />
          </View>
        );
      })}
    </SpaceBetween>
  );
}

function getActions(splits: ActionSplit[]) {
  return splits.flatMap(s => s.actions);
}

function getSplitIndex(action: ActionDraft): number {
  return action.op === 'link-schedule' ? 0 : (action.options?.splitIndex ?? 0);
}

function withSplitIndex(action: ActionDraft, splitIndex: number): ActionDraft {
  switch (action.op) {
    case 'link-schedule':
      return action;
    case 'set-split-amount':
      return { ...action, options: { ...action.options, splitIndex } };
    default:
      return { ...action, options: { ...action.options, splitIndex } };
  }
}

// TODO:
// * Dont touch child transactions?

const conditionFields: [ConditionFieldChoice, string][] = [
  ...(
    [
      'imported_payee',
      'account',
      'account_group',
      'category',
      'category_group',
      'date',
      'payee',
      'notes',
      'amount',
    ] as const
  ).map((field): [ConditionFieldChoice, string] => [field, mapField(field)]),
  ['amount-inflow', mapField('amount', { inflow: true })],
  ['amount-outflow', mapField('amount', { outflow: true })],
  ['cleared', mapField('cleared')],
];

type RuleEditorProps = {
  rule: RuleEntity | NewRuleEntity;
  onSave?: (rule: RuleEntity) => void;
  onCancel?: () => void;
  onDelete?: () => void;
  style?: CSSProperties;
};

export function RuleEditor({
  rule: defaultRule,
  onSave: originalOnSave,
  onDelete,
  onCancel,
  style,
}: RuleEditorProps) {
  const [conditions, setConditions] = useState(() =>
    defaultRule.conditions.map(toConditionDraft),
  );
  const [actionSplits, setActionSplits] = useState(() =>
    defaultRule.actions.map(toActionDraft).reduce<ActionSplit[]>(
      (acc, action) => {
        const splitIndex = getSplitIndex(action);
        acc[splitIndex] = acc[splitIndex] ?? {
          id: uuidv4(),
          actions: [],
        };
        acc[splitIndex].actions.push(action);
        return acc;
      },
      // The pre-split group is always there
      [{ id: uuidv4(), actions: [] }],
    ),
  );
  const [stage, setStage] = useState(defaultRule.stage);
  const [conditionsOp, setConditionsOp] = useState(defaultRule.conditionsOp);
  const [transactions, setTransactions] = useState<TransactionEntity[]>([]);
  const scrollableEl = useRef<HTMLDivElement>(null);

  const isSchedule = getActions(actionSplits).some(
    action => action.op === 'link-schedule',
  );

  useEffect(() => {
    // Disable undo while this modal is open
    disableUndo();
    return () => enableUndo();
  }, []);

  useEffect(() => {
    // Flash the scrollbar
    if (scrollableEl.current) {
      const el = scrollableEl.current;
      const top = el.scrollTop;
      el.scrollTop = top + 1;
      el.scrollTop = top;
    }

    // Run it here
    async function run() {
      const { filters } = await send('make-filters-from-conditions', {
        conditions: conditions.map(fromConditionDraft),
      });

      if (filters.length > 0) {
        const conditionsOpKey = conditionsOp === 'or' ? '$or' : '$and';
        const parentOnlyCondition =
          actionSplits.length > 1 ? { is_child: false } : {};
        const { data: transactions } = await aqlQuery(
          q('transactions')
            .filter({ [conditionsOpKey]: filters, ...parentOnlyCondition })
            .select('*'),
        );
        setTransactions(transactions);
      } else {
        setTransactions([]);
      }
    }
    void run();
  }, [actionSplits, conditions, conditionsOp]);

  const selectedInst = useSelected('transactions', transactions, []);

  function addInitialAction() {
    addActionToSplitAfterIndex(0, -1);
  }

  function addActionToSplitAfterIndex(splitIndex: number, actionIndex: number) {
    const split = actionSplits[splitIndex] ?? { id: uuidv4(), actions: [] };

    let newAction: ActionDraft;
    if (splitIndex && split.actions.length === 0) {
      newAction = {
        op: 'set-split-amount',
        options: { method: 'remainder', splitIndex },
        value: null,
        inputKey: uuidv4(),
      };
    } else {
      const usedFields = split.actions.flatMap(a =>
        a.op === 'set' ? [a.field] : [],
      );
      const fieldsArray =
        splitIndex === 0 ? getActionFields() : getSplitActionFields();
      const field =
        fieldsArray.map(f => f[0]).find(f => !usedFields.includes(f)) ||
        'category';
      newAction = makeSetActionDraft(field, '', {
        inputKey: uuidv4(),
        options: { splitIndex },
      });
    }

    const actionsCopy = [...split.actions];
    actionsCopy.splice(actionIndex + 1, 0, newAction);
    const copy = [...actionSplits];
    copy[splitIndex] = { ...split, actions: actionsCopy };
    setActionSplits(copy);
  }

  function onChangeAction(action: ActionDraft, next: ActionDraft) {
    setActionSplits(
      actionSplits.map(({ id, actions }) => ({
        id,
        actions: actions.map(a => (a === action ? next : a)),
      })),
    );
  }

  function onChangeStage(stage: NewRuleEntity['stage']) {
    setStage(stage);
  }

  function onChangeConditionsOp(value: NewRuleEntity['conditionsOp']) {
    setConditionsOp(value);
  }

  function onRemoveAction(action: ActionDraft) {
    setActionSplits(splits =>
      splits.map(({ id, actions }) => ({
        id,
        actions: actions.filter(a => a !== action),
      })),
    );
  }

  function onRemoveSplit(splitIndexToRemove: number) {
    setActionSplits(splits => {
      const copy: ActionSplit[] = [];
      splits.forEach(({ id }, index) => {
        if (index === splitIndexToRemove) {
          return;
        }
        copy.push({ id, actions: [] });
      });
      getActions(splits).forEach(action => {
        const currentSplitIndex = getSplitIndex(action);
        if (currentSplitIndex === splitIndexToRemove) {
          return;
        }
        const newSplitIndex =
          currentSplitIndex > splitIndexToRemove
            ? currentSplitIndex - 1
            : currentSplitIndex;
        copy[newSplitIndex].actions.push(withSplitIndex(action, newSplitIndex));
      });
      return copy;
    });
  }

  function onApply() {
    const selectedTransactions = transactions.filter(({ id }) =>
      selectedInst.items.has(id),
    );
    void send('rule-apply-actions', {
      transactions: selectedTransactions,
      actions: getActions(actionSplits).map(fromActionDraft),
    }).then(() => {
      // This makes it refetch the transactions
      setActionSplits([...actionSplits]);
    });
  }

  async function onSave() {
    const rule = {
      ...defaultRule,
      stage,
      conditionsOp,
      conditions: conditions.map(fromConditionDraft),
      actions: getActions(actionSplits).map(fromActionDraft),
    };

    const result =
      'id' in rule
        ? await send('rule-update', rule)
        : await send('rule-add', rule);

    if ('error' in result) {
      const { conditionErrors, actionErrors } = result.error;
      if (conditionErrors) {
        setConditions(
          conditions.map((condition, i) => ({
            ...condition,
            error: conditionErrors[i],
          })),
        );
      }

      if (actionErrors) {
        let usedErrorIdx = 0;
        setActionSplits(
          actionSplits.map(item => ({
            ...item,
            actions: item.actions.map(action => ({
              ...action,
              error: actionErrors[usedErrorIdx++] ?? null,
            })),
          })),
        );
      }
    } else {
      // If adding a rule, we got back an id
      originalOnSave?.({ ...rule, id: result.id });
    }
  }

  // Enable editing existing split rules even if the feature has since been disabled.
  const showSplitButton = actionSplits.length > 0;

  return (
    <View style={style}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: 15,
          padding: '0 20px',
        }}
      >
        <Text style={{ marginRight: 15 }}>Stage of rule:</Text>

        <SpaceBetween gap={5} style={{ alignItems: 'center' }}>
          <StageButton
            selected={stage === 'pre'}
            onSelect={() => onChangeStage('pre')}
          >
            Pre
          </StageButton>
          <StageButton
            selected={stage === null}
            onSelect={() => onChangeStage(null)}
          >
            Default
          </StageButton>
          <StageButton
            selected={stage === 'post'}
            onSelect={() => onChangeStage('post')}
          >
            Post
          </StageButton>

          <StageInfo />
        </SpaceBetween>
      </View>

      <View
        innerRef={scrollableEl}
        style={{
          borderBottom: '1px solid ' + theme.tableBorder,
          padding: '0 20px 20px 20px',
          overflow: 'auto',
          maxHeight: 'calc(100% - 300px)',
          minHeight: 100,
          position: 'relative',
          zIndex: 2,
        }}
      >
        <View style={{ flexShrink: 0 }}>
          <View style={{ marginBottom: 30 }}>
            <Text style={{ marginBottom: 15 }}>
              If{' '}
              <FieldSelect
                data-testid="conditions-op"
                style={{ display: 'inline-flex' }}
                fields={[
                  ['and', 'all'],
                  ['or', 'any'],
                ]}
                value={conditionsOp}
                onChange={onChangeConditionsOp}
              />{' '}
              of these conditions match:
            </Text>

            <ConditionsList
              conditionsOp={conditionsOp}
              conditions={conditions}
              editorStyle={styles.editorPill}
              isSchedule={isSchedule}
              onChangeConditions={conds => setConditions(conds)}
            />
          </View>

          <Text style={{ marginBottom: 15 }}>Then apply these actions:</Text>
          <View style={{ flex: 1 }}>
            {actionSplits.length === 0 && (
              <Button
                style={{ alignSelf: 'flex-start' }}
                onPress={addInitialAction}
              >
                Add action
              </Button>
            )}
            <SpaceBetween
              direction="vertical"
              gap={10}
              data-testid="action-split-list"
            >
              {actionSplits.map(({ id, actions }, splitIndex) => (
                <View
                  key={id}
                  style={{ width: '100%' }}
                  nativeStyle={
                    actionSplits.length > 1
                      ? {
                          borderColor: theme.tableBorder,
                          borderWidth: '1px',
                          borderRadius: '5px',
                          padding: '5px',
                        }
                      : {}
                  }
                >
                  {actionSplits.length > 1 && (
                    <SpaceBetween
                      gap={5}
                      style={{ justifyContent: 'space-between' }}
                    >
                      <Text
                        style={{
                          ...styles.smallText,
                          marginBottom: '10px',
                        }}
                      >
                        {splitIndex === 0
                          ? 'Apply to all'
                          : `${'Split'} ${splitIndex}`}
                      </Text>
                      {splitIndex && (
                        <Button
                          variant="bare"
                          onPress={() => onRemoveSplit(splitIndex)}
                          style={{
                            width: 20,
                            height: 20,
                          }}
                          aria-label="Delete split"
                        >
                          <SvgDelete
                            style={{
                              width: 8,
                              height: 8,
                              color: 'inherit',
                            }}
                          />
                        </Button>
                      )}
                    </SpaceBetween>
                  )}
                  <SpaceBetween
                    direction="vertical"
                    gap={10}
                    data-testid="action-list"
                  >
                    {actions.map((action, actionIndex) => (
                      <View key={actionIndex} style={{ width: '100%' }}>
                        <ActionEditor
                          action={action}
                          editorStyle={styles.editorPill}
                          onChange={next => onChangeAction(action, next)}
                          onDelete={() => onRemoveAction(action)}
                          onAdd={() =>
                            addActionToSplitAfterIndex(splitIndex, actionIndex)
                          }
                        />
                      </View>
                    ))}
                  </SpaceBetween>

                  {actions.length === 0 && (
                    <Button
                      style={{ alignSelf: 'flex-start', marginTop: 5 }}
                      onPress={() => addActionToSplitAfterIndex(splitIndex, -1)}
                    >
                      Add action
                    </Button>
                  )}
                </View>
              ))}
            </SpaceBetween>
            {showSplitButton && (
              <Button
                style={{ alignSelf: 'flex-start', marginTop: 15 }}
                onPress={() => {
                  addActionToSplitAfterIndex(actionSplits.length, -1);
                }}
                data-testid="add-split-transactions"
              >
                {actionSplits.length > 1
                  ? 'Add another split'
                  : 'Split into multiple transactions'}
              </Button>
            )}
          </View>
        </View>
      </View>

      <SelectedProvider instance={selectedInst}>
        <View
          style={{
            padding: '20px',
            flex: 1,
            position: 'relative',
            zIndex: 1,
          }}
        >
          <SpaceBetween
            gap={5}
            style={{
              flexDirection: 'row',
              flexWrap: 'nowrap',
              justifyContent: 'space-between',
              marginBottom: 12,
            }}
          >
            <Text style={{ color: theme.pageTextLight, marginBottom: 0 }}>
              This rule applies to these transactions:
            </Text>

            <Button
              isDisabled={selectedInst.items.size === 0}
              onPress={onApply}
            >
              Apply actions ({selectedInst.items.size})
            </Button>
          </SpaceBetween>

          <SimpleTransactionsTable
            transactions={transactions}
            fields={getTransactionFields(conditions, getActions(actionSplits))}
            style={{
              border: '1px solid ' + theme.tableBorder,
              borderRadius: '6px 6px 0 0',
            }}
          />

          <SpaceBetween
            style={{
              marginTop: 20,
              justifyContent: onDelete ? 'space-between' : 'flex-end',
            }}
          >
            {onDelete && <Button onPress={onDelete}>Delete</Button>}

            <SpaceBetween>
              <Button onPress={onCancel}>Cancel</Button>
              <Button variant="primary" onPress={onSave}>
                Save
              </Button>
            </SpaceBetween>
          </SpaceBetween>
        </View>
      </SelectedProvider>
    </View>
  );
}
