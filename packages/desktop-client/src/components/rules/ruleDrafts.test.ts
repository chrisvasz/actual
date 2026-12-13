import type {
  RuleActionEntity,
  RuleConditionEntity,
} from '@actual-app/core/types/models';
import { describe, expect, it } from 'vitest';

import {
  changeActionOp,
  changeConditionField,
  changeConditionOp,
  changeSetActionField,
  fromActionDraft,
  fromConditionDraft,
  makeConditionDraft,
  newConditionDraft,
  toActionDraft,
  toConditionDraft,
} from './ruleDrafts';

describe('condition drafts', () => {
  it('round-trips a stored condition', () => {
    const stored: RuleConditionEntity = {
      field: 'payee',
      op: 'oneOf',
      value: ['a', 'b'],
      type: 'id',
    };
    expect(fromConditionDraft(toConditionDraft(stored))).toEqual(stored);
  });

  it('starts a new condition with an empty value of the right shape', () => {
    expect(newConditionDraft('payee')).toMatchObject({ op: 'is', value: null });
    expect(newConditionDraft('notes')).toMatchObject({ op: 'is', value: '' });
    expect(newConditionDraft('amount')).toMatchObject({ op: 'is', value: 0 });
    expect(newConditionDraft('cleared')).toMatchObject({
      op: 'is',
      value: false,
    });
  });

  it('wraps and unwraps the value when switching to and from "one of"', () => {
    const single = makeConditionDraft('payee', 'is', 'p1', { inputKey: 'k' });
    const multi = changeConditionOp(single, 'oneOf');
    expect(multi).toMatchObject({ op: 'oneOf', value: ['p1'] });
    expect(multi.inputKey).not.toBe('k');

    expect(changeConditionOp(multi, 'isNot')).toMatchObject({
      op: 'isNot',
      value: 'p1',
    });
  });

  it('turns a value into a range and back', () => {
    const amount = makeConditionDraft('amount', 'is', 500, { inputKey: 'k' });
    const between = changeConditionOp(amount, 'isbetween');
    expect(between.value).toEqual({ num1: 500, num2: 500 });
    expect(changeConditionOp(between, 'gt').value).toBe(500);
  });

  it('keeps the op and value when the new field has the same type', () => {
    const notes = makeConditionDraft('notes', 'contains', 'rent', {
      inputKey: 'k',
    });
    expect(changeConditionField(notes, 'imported_payee')).toMatchObject({
      field: 'imported_payee',
      op: 'contains',
      value: 'rent',
    });
  });

  it('starts over when the field type changes', () => {
    const notes = makeConditionDraft('notes', 'contains', 'rent', {
      inputKey: 'k',
    });
    expect(changeConditionField(notes, 'payee')).toMatchObject({
      field: 'payee',
      op: 'is',
      value: null,
    });
  });

  it('maps the inflow and outflow choices to amount options', () => {
    const notes = newConditionDraft('notes');
    expect(changeConditionField(notes, 'amount-inflow')).toMatchObject({
      field: 'amount',
      options: { inflow: true },
    });
  });
});

describe('action drafts', () => {
  it('round-trips stored actions', () => {
    const actions: RuleActionEntity[] = [
      { op: 'set', field: 'category', type: 'id', value: 'food' },
      {
        op: 'set-split-amount',
        value: 50,
        options: { method: 'fixed-percent', splitIndex: 1 },
      },
      { op: 'append-notes', value: ' #tag', options: { splitIndex: 1 } },
      { op: 'link-schedule', value: 'schedule-1' },
    ];
    expect(actions.map(a => fromActionDraft(toActionDraft(a)))).toEqual(
      actions,
    );
  });

  it('gives a set action the empty value its new field shows', () => {
    const set = toActionDraft({ op: 'set', field: 'notes', value: 'hi' });
    if (set.op !== 'set') throw new Error('expected a set action');
    expect(changeSetActionField(set, 'amount').value).toBe(0);
    expect(changeSetActionField(set, 'payee').value).toBe(null);
    expect(changeSetActionField(set, 'cleared').value).toBe(false);
  });

  it('keeps the split when switching between set and note actions', () => {
    const set = toActionDraft({
      op: 'set',
      field: 'category',
      value: 'food',
      options: { splitIndex: 2 },
    });
    if (set.op !== 'set') throw new Error('expected a set action');

    const note = changeActionOp(set, 'prepend-notes');
    expect(note).toMatchObject({
      op: 'prepend-notes',
      value: '',
      options: { splitIndex: 2 },
    });
    expect(changeActionOp(note, 'set')).toMatchObject({
      op: 'set',
      field: 'notes',
      value: '',
      options: { splitIndex: 2 },
    });
  });
});
