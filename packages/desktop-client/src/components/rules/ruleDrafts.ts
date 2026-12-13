// The rule editor's working copy of conditions and actions. Each kind is its
// own variant, so a value always has the shape its field and op call for.
import {
  getValidOps,
  isFieldOfType,
  isRuleField,
  isValidOp,
} from '@actual-app/core/shared/rules';
import type { FieldOfType } from '@actual-app/core/shared/rules';
import type {
  FieldValueTypes,
  LinkScheduleRuleActionEntity,
  RecurConfig,
  RuleActionEntity,
  RuleConditionEntity,
  RuleConditionOp,
  SetSplitAmountRuleActionEntity,
} from '@actual-app/core/types/models';
import { v4 as uuidv4 } from 'uuid';

/** Fields the editor adds on top of the stored rule. */
type DraftExtras = {
  // Changing it remounts the value input, clearing its local state
  inputKey: string;
  // A validation error from the server, see `getFieldError`
  error?: string | null;
};

export type RuleField = keyof FieldValueTypes;
export type IdField = FieldOfType<'id'>;
type StringField = FieldOfType<'string'>;
type BooleanField = FieldOfType<'boolean'>;

export type Between<T> = { num1: T; num2: T };

type MultiOp = 'oneOf' | 'notOneOf';
type SingleOp = Exclude<RuleConditionOp, MultiOp | 'isbetween'>;

type ConditionValue =
  | { type: 'id'; field: IdField; op: MultiOp; value: string[] }
  | { type: 'id'; field: IdField; op: SingleOp; value: string | null }
  | { type: 'string'; field: StringField; op: MultiOp; value: string[] }
  | { type: 'string'; field: StringField; op: SingleOp; value: string }
  | {
      type: 'number';
      field: 'amount';
      op: 'isbetween';
      value: Between<number>;
    }
  | { type: 'number'; field: 'amount'; op: SingleOp; value: number }
  | { type: 'date'; field: 'date'; op: 'isbetween'; value: Between<string> }
  | {
      type: 'date';
      field: 'date';
      op: SingleOp;
      value: string | RecurConfig | null;
    }
  | { type: 'boolean'; field: BooleanField; op: SingleOp; value: boolean };

export type ConditionOptions = NonNullable<RuleConditionEntity['options']>;

export type ConditionDraft = DraftExtras & {
  options?: ConditionOptions;
} & ConditionValue;

/** A condition field as the field menu offers it */
export type ConditionFieldChoice =
  | RuleField
  | 'amount-inflow'
  | 'amount-outflow';

type SetValue =
  | { type: 'id'; field: IdField; value: string | null }
  | { type: 'string'; field: StringField; value: string }
  | { type: 'number'; field: 'amount'; value: number }
  | { type: 'date'; field: 'date'; value: string }
  | { type: 'boolean'; field: BooleanField; value: boolean };

export type SetActionDraft = DraftExtras & {
  op: 'set';
  options?: { splitIndex?: number };
} & SetValue;

export type SplitAmountActionDraft = DraftExtras & {
  op: 'set-split-amount';
  value: number | null;
  options: NonNullable<SetSplitAmountRuleActionEntity['options']>;
};

export type LinkScheduleActionDraft = DraftExtras &
  LinkScheduleRuleActionEntity;

export type NoteActionDraft = DraftExtras & {
  op: 'prepend-notes' | 'append-notes';
  value: string;
  options?: { splitIndex?: number };
};

export type ActionDraft =
  | SetActionDraft
  | SplitAmountActionDraft
  | LinkScheduleActionDraft
  | NoteActionDraft;

/** The ops the action menu switches between */
export type EditableActionOp = 'set' | 'prepend-notes' | 'append-notes';

export function isMultiOp(op: RuleConditionOp): op is MultiOp {
  return op === 'oneOf' || op === 'notOneOf';
}

/** Whether the condition is "one of" or "not one of", which take a list */
export function hasListValue(
  condition: ConditionDraft,
): condition is Extract<ConditionDraft, { value: string[] }> {
  return isMultiOp(condition.op);
}

export function isBetween(value: unknown): value is Between<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'num1' in value &&
    'num2' in value
  );
}

export function isRecurConfig(value: unknown): value is RecurConfig {
  return typeof value === 'object' && value !== null && 'frequency' in value;
}

function toStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];
}

/**
 * Builds a condition draft, fitting `value` to the shape the field and op
 * need. Values that don't fit become that shape's empty value.
 */
export function makeConditionDraft(
  field: RuleField,
  op: RuleConditionOp,
  value: unknown,
  extras: DraftExtras & { options?: ConditionOptions },
): ConditionDraft {
  if (isFieldOfType(field, 'id')) {
    return isMultiOp(op)
      ? { ...extras, type: 'id', field, op, value: toStrings(value) }
      : op === 'isbetween'
        ? invalidOp(field, op)
        : {
            ...extras,
            type: 'id',
            field,
            op,
            value: typeof value === 'string' ? value : null,
          };
  }
  if (isFieldOfType(field, 'string')) {
    return isMultiOp(op)
      ? { ...extras, type: 'string', field, op, value: toStrings(value) }
      : op === 'isbetween'
        ? invalidOp(field, op)
        : {
            ...extras,
            type: 'string',
            field,
            op,
            value: typeof value === 'string' ? value : '',
          };
  }
  if (field === 'amount') {
    if (op === 'isbetween') {
      return {
        ...extras,
        type: 'number',
        field,
        op,
        value: {
          num1: isBetween(value) ? toNumber(value.num1) : 0,
          num2: isBetween(value) ? toNumber(value.num2) : 0,
        },
      };
    }
    return isMultiOp(op)
      ? invalidOp(field, op)
      : { ...extras, type: 'number', field, op, value: toNumber(value) };
  }
  if (field === 'date') {
    if (op === 'isbetween') {
      return {
        ...extras,
        type: 'date',
        field,
        op,
        value: {
          num1: isBetween(value) ? toDateString(value.num1) : '',
          num2: isBetween(value) ? toDateString(value.num2) : '',
        },
      };
    }
    return isMultiOp(op)
      ? invalidOp(field, op)
      : {
          ...extras,
          type: 'date',
          field,
          op,
          value:
            typeof value === 'string' || isRecurConfig(value) ? value : null,
        };
  }
  if (isFieldOfType(field, 'boolean')) {
    return isMultiOp(op) || op === 'isbetween'
      ? invalidOp(field, op)
      : { ...extras, type: 'boolean', field, op, value: value === true };
  }
  throw new Error(`Rule conditions can't use the field ${field}`);
}

function invalidOp(field: string, op: string): never {
  throw new Error(`Invalid rule condition: ${field} ${op}`);
}

function toNumber(value: unknown): number {
  return typeof value === 'number' ? value : 0;
}

function toDateString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function toConditionDraft(
  condition: RuleConditionEntity,
): ConditionDraft {
  return makeConditionDraft(condition.field, condition.op, condition.value, {
    inputKey: uuidv4(),
    options: condition.options,
  });
}

export function fromConditionDraft({
  type,
  field,
  op,
  value,
  options,
}: ConditionDraft): RuleConditionEntity {
  // The entity type pairs each field with its own ops, which a draft whose
  // field was picked at runtime can't express. The server validates every
  // condition on save.
  return {
    type,
    field,
    op,
    value,
    ...(options ? { options } : null),
  } as RuleConditionEntity;
}

/** A new condition on `field`, with its first valid op and an empty value */
export function newConditionDraft(field: RuleField): ConditionDraft {
  return makeConditionDraft(field, 'is', null, { inputKey: uuidv4() });
}

/** Picks a new field, keeping the op and value when they still make sense */
export function changeConditionField(
  condition: ConditionDraft,
  choice: ConditionFieldChoice,
): ConditionDraft {
  const { field, options } =
    choice === 'amount-inflow'
      ? { field: 'amount' as const, options: { inflow: true } }
      : choice === 'amount-outflow'
        ? { field: 'amount' as const, options: { outflow: true } }
        : { field: choice, options: undefined };

  const extras = { inputKey: uuidv4(), options };
  // Don't clear the value & op if the type is string/number and the type
  // hasn't changed
  const keepsValue =
    (condition.type === 'string' || condition.type === 'number') &&
    isFieldOfType(field, condition.type) &&
    condition.op !== 'isbetween' &&
    isValidOp(field, condition.op);

  return keepsValue
    ? makeConditionDraft(field, condition.op, condition.value, extras)
    : makeConditionDraft(field, getValidOps(field)[0], null, extras);
}

/** Picks a new op, carrying the value over to the op's shape */
export function changeConditionOp(
  condition: ConditionDraft,
  op: RuleConditionOp,
): ConditionDraft {
  const { field, value, inputKey, options } = condition;

  // Switching between oneOf and other operators changes the input type, so
  // the input starts over
  if (!isMultiOp(condition.op) && isMultiOp(op)) {
    return makeConditionDraft(field, op, value != null ? [value] : [], {
      inputKey: uuidv4(),
      options,
    });
  }
  if (isMultiOp(condition.op) && !isMultiOp(op)) {
    return makeConditionDraft(
      field,
      op,
      Array.isArray(value) && value.length > 0 ? value[0] : null,
      { inputKey: uuidv4(), options },
    );
  }
  if (condition.op !== 'isbetween' && op === 'isbetween') {
    return makeConditionDraft(
      field,
      op,
      { num1: value, num2: value },
      { inputKey, options },
    );
  }
  if (condition.op === 'isbetween' && op !== 'isbetween') {
    return makeConditionDraft(
      field,
      op,
      isBetween(value) ? value.num1 || 0 : 0,
      { inputKey, options },
    );
  }
  return makeConditionDraft(field, op, value, {
    inputKey,
    options,
    error: condition.error,
  });
}

/** A set action draft for `field`, with `value` fitted to its type */
export function makeSetActionDraft(
  field: RuleField,
  value: unknown,
  extras: DraftExtras & { options?: { splitIndex?: number } },
): SetActionDraft {
  const base = { ...extras, op: 'set' as const };
  if (isFieldOfType(field, 'id')) {
    return {
      ...base,
      type: 'id',
      field,
      value: typeof value === 'string' ? value : null,
    };
  }
  if (isFieldOfType(field, 'string')) {
    return {
      ...base,
      type: 'string',
      field,
      value: typeof value === 'string' ? value : '',
    };
  }
  if (field === 'amount') {
    return { ...base, type: 'number', field, value: toNumber(value) };
  }
  if (field === 'date') {
    return { ...base, type: 'date', field, value: toDateString(value) };
  }
  if (isFieldOfType(field, 'boolean')) {
    return { ...base, type: 'boolean', field, value: value === true };
  }
  throw new Error(`Rule actions can't set the field ${field}`);
}

export function toActionDraft(action: RuleActionEntity): ActionDraft {
  const inputKey = uuidv4();
  switch (action.op) {
    case 'set':
      if (!isRuleField(action.field)) {
        throw new Error(`Rule actions can't set the field ${action.field}`);
      }
      return makeSetActionDraft(action.field, action.value, {
        inputKey,
        options: action.options,
      });
    case 'set-split-amount':
      return {
        op: action.op,
        value: action.value,
        options: action.options ?? { method: 'remainder' },
        inputKey,
      };
    case 'link-schedule':
      return { op: action.op, value: action.value, inputKey };
    case 'prepend-notes':
    case 'append-notes':
      return {
        op: action.op,
        value: action.value ?? '',
        ...(action.options ? { options: action.options } : null),
        inputKey,
      };
    default: {
      const unknownAction: never = action;
      throw new Error(`Unknown rule action: ${JSON.stringify(unknownAction)}`);
    }
  }
}

export function fromActionDraft(draft: ActionDraft): RuleActionEntity {
  switch (draft.op) {
    case 'set':
      return {
        op: draft.op,
        field: draft.field,
        type: draft.type,
        value: draft.value,
        ...(draft.options ? { options: draft.options } : null),
      };
    case 'set-split-amount':
      return { op: draft.op, value: draft.value, options: draft.options };
    case 'link-schedule':
      return { op: draft.op, value: draft.value };
    case 'prepend-notes':
    case 'append-notes':
      return {
        op: draft.op,
        value: draft.value,
        ...(draft.options ? { options: draft.options } : null),
      };
    default: {
      const unknownDraft: never = draft;
      throw new Error(`Unknown rule action: ${JSON.stringify(unknownDraft)}`);
    }
  }
}

/** Picks a new field for a set action, starting its value over */
export function changeSetActionField(
  action: SetActionDraft,
  field: RuleField,
): SetActionDraft {
  return makeSetActionDraft(field, null, {
    inputKey: uuidv4(),
    options: action.options,
  });
}

/** Switches an action between set and the note actions */
export function changeActionOp(
  action: SetActionDraft | NoteActionDraft,
  op: EditableActionOp,
): SetActionDraft | NoteActionDraft {
  // Keep the split the action belongs to
  const { options } = action;
  if (op === 'set') {
    return action.op === 'set'
      ? action
      : makeSetActionDraft('notes', '', { inputKey: uuidv4(), options });
  }
  return { op, value: '', inputKey: uuidv4(), options };
}
