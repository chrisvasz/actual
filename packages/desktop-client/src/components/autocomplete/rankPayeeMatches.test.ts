import { describe, expect, it } from 'vitest';

import { rankPayeeMatches, sortPayeesByUsage } from './rankPayeeMatches';

function payees(...names: string[]) {
  return names.map(name => ({ id: name, name, favorite: false }));
}

function rank(names: string[], query: string, usage: Record<string, number>) {
  return rankPayeeMatches(payees(...names), query, usage).map(
    payee => payee.name,
  );
}

describe('rankPayeeMatches', () => {
  it('ranks equally good matches by use', () => {
    expect(rank(['Amazon', 'Ameren'], 'am', { Ameren: 12 })).toEqual([
      'Ameren',
      'Amazon',
    ]);
    expect(rank(['Costco', 'Comcast'], 'co', { Comcast: 1 })).toEqual([
      'Comcast',
      'Costco',
    ]);
  });

  it('lets a much-used payee pass a slightly better match', () => {
    // For "ae", fzf scores "Ace Hardware" 2 points above "Apple"
    expect(rank(['Ace Hardware', 'Apple'], 'ae', {})).toEqual([
      'Ace Hardware',
      'Apple',
    ]);
    expect(
      rank(['Ace Hardware', 'Apple'], 'ae', { 'Ace Hardware': 1, Apple: 52 }),
    ).toEqual(['Apple', 'Ace Hardware']);
  });

  it('never lifts a gapped match above a contiguous one', () => {
    expect(rank(['Target', 'Trader Joes'], 'tr', { Target: 500 })).toEqual([
      'Trader Joes',
      'Target',
    ]);
    expect(
      rank(['Sherwin Williams Hell', 'Shell Station'], 'shell', {
        'Sherwin Williams Hell': 500,
      }),
    ).toEqual(['Shell Station', 'Sherwin Williams Hell']);
  });

  it('ranks an exact name first, however much others are used', () => {
    expect(
      rank(['Shell Station', 'Shell'], 'shell', { 'Shell Station': 500 }),
    ).toEqual(['Shell', 'Shell Station']);
  });

  it('breaks ties by the shorter name', () => {
    expect(rank(['Test X', 'Test'], 'test', {})).toEqual(['Test', 'Test X']);
  });

  it('keeps the best matches within the limit', () => {
    const many = payees(...Array.from({ length: 150 }, (_, i) => `Shop ${i}`));
    const ranked = rankPayeeMatches(many, 'shop', { 'Shop 149': 52 }, 100);
    expect(ranked).toHaveLength(100);
    expect(ranked[0].name).toBe('Shop 149');
  });
});

describe('sortPayeesByUsage', () => {
  it('puts favorites first, then the most used', () => {
    const sorted = sortPayeesByUsage(
      [
        { id: 'a', name: 'A', favorite: false },
        { id: 'b', name: 'B', favorite: false },
        { id: 'c', name: 'C', favorite: true },
        { id: 'd', name: 'D', favorite: false },
      ],
      { b: 3, d: 10 },
    );
    expect(sorted.map(payee => payee.id)).toEqual(['c', 'd', 'b', 'a']);
  });
});
