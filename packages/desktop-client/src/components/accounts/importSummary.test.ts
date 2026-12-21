import { importSummary } from './importSummary';

describe('importSummary', () => {
  it('counts added and matched transactions', () => {
    expect(importSummary(12, 3)).toBe('12 transactions added, 3 matched');
    expect(importSummary(1, 0)).toBe('1 transaction added');
    expect(importSummary(0, 2)).toBe('2 transactions matched');
  });

  it('says when nothing was new', () => {
    expect(importSummary(0, 0)).toBe('Nothing new to import');
  });
});
