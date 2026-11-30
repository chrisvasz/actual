import type { PolicyEntity } from '@actual-app/core/types/models';

import {
  changedPolicyFields,
  groupPolicies,
  parseMonth,
  termProgress,
  yearlyPremium,
  yearsLeft,
} from './policies';

function policy(overrides: Partial<PolicyEntity>): PolicyEntity {
  return {
    id: 'p',
    name: 'Policy',
    kind: 'life',
    insurer: null,
    policy_number: null,
    url: null,
    insured: null,
    beneficiary: null,
    coverage: null,
    premium: null,
    premium_period: 'month',
    payee: null,
    term_start: null,
    term_end: null,
    notes: null,
    sort_order: 0,
    ...overrides,
  };
}

describe('groupPolicies', () => {
  it('groups by kind in a fixed order, adding up coverage', () => {
    const groups = groupPolicies([
      policy({ id: 'd', kind: 'disability', coverage: 750000 }),
      policy({ id: 'a', kind: 'life', coverage: 100000000 }),
      policy({ id: 'b', kind: 'life', coverage: 50000000 }),
      policy({ id: 'c', kind: 'life' }),
    ]);
    expect(groups.map(group => group.kind)).toEqual(['life', 'disability']);
    expect(groups[0].coverage).toBe(150000000);
    expect(groups[0].policies.map(p => p.id)).toEqual(['a', 'b', 'c']);
    expect(groups[1].coverage).toBe(750000);
  });
});

describe('yearlyPremium', () => {
  it('multiplies a monthly premium and keeps a yearly one', () => {
    expect(yearlyPremium(policy({ premium: 5400 }))).toBe(64800);
    expect(
      yearlyPremium(policy({ premium: 64800, premium_period: 'year' })),
    ).toBe(64800);
    expect(yearlyPremium(policy({}))).toBe(0);
  });
});

describe('termProgress', () => {
  it('is the share of the term gone by, held between 0 and 1', () => {
    const term = { term_start: '2021-03', term_end: '2041-03' };
    expect(termProgress(term, '2031-03')).toBe(0.5);
    expect(termProgress(term, '2019-01')).toBe(0);
    expect(termProgress(term, '2050-01')).toBe(1);
  });

  it('is null without both months', () => {
    expect(
      termProgress({ term_start: null, term_end: '2041-03' }, '2026-11'),
    ).toBeNull();
  });
});

describe('yearsLeft', () => {
  it('counts whole years, never below zero', () => {
    expect(yearsLeft('2041-03', '2026-11')).toBe(14);
    expect(yearsLeft('2020-01', '2026-11')).toBe(0);
  });
});

describe('parseMonth', () => {
  it('reads a few ways of writing a month', () => {
    expect(parseMonth('2041-03')).toBe('2041-03');
    expect(parseMonth(' 2041-3 ')).toBe('2041-03');
    expect(parseMonth('3/2041')).toBe('2041-03');
  });

  it('is null when empty and undefined when unreadable', () => {
    expect(parseMonth('  ')).toBeNull();
    expect(parseMonth('2041-13')).toBeUndefined();
    expect(parseMonth('March 2041')).toBeUndefined();
  });
});

describe('changedPolicyFields', () => {
  it('keeps only fields that differ from the stored policy', () => {
    const stored = policy({ notes: 'Convertible', coverage: 100000000 });
    const { id: _id, sort_order: _order, ...fields } = stored;
    expect(
      changedPolicyFields(stored, { ...fields, coverage: 50000000 }),
    ).toEqual({ coverage: 50000000 });
  });

  it('treats empty text and zero amounts as unset', () => {
    const stored = policy({});
    const { id: _id, sort_order: _order, ...fields } = stored;
    expect(
      changedPolicyFields(stored, { ...fields, insurer: ' ', premium: 0 }),
    ).toEqual({});
  });
});
