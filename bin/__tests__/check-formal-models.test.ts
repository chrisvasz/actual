import { describe, expect, it } from 'vitest';

import { findUnreviewed } from '../check-formal-models.mts';

const models = {
  'packages/crdt/src/crdt/timestamp.ts': 'formal/lean/hlc',
  'packages/crdt/src/crdt/merkle.ts': 'formal/lean/merkle',
};

describe('findUnreviewed', () => {
  it('ignores files without a model', () => {
    expect(findUnreviewed(['packages/crdt/src/index.ts'], models)).toEqual([]);
  });

  it('flags a modelled file staged without its model folder', () => {
    expect(
      findUnreviewed(['packages/crdt/src/crdt/timestamp.ts'], models),
    ).toEqual([
      { file: 'packages/crdt/src/crdt/timestamp.ts', model: 'formal/lean/hlc' },
    ]);
  });

  it('passes when something in the model folder is staged', () => {
    expect(
      findUnreviewed(
        ['packages/crdt/src/crdt/timestamp.ts', 'formal/lean/hlc/README.md'],
        models,
      ),
    ).toEqual([]);
  });

  it("does not accept another model's folder", () => {
    expect(
      findUnreviewed(
        ['packages/crdt/src/crdt/timestamp.ts', 'formal/lean/merkle/README.md'],
        models,
      ),
    ).toEqual([
      { file: 'packages/crdt/src/crdt/timestamp.ts', model: 'formal/lean/hlc' },
    ]);
  });

  it('does not match a folder that only shares a prefix', () => {
    expect(
      findUnreviewed(
        ['packages/crdt/src/crdt/timestamp.ts', 'formal/lean/hlc-old/x.lean'],
        models,
      ),
    ).toHaveLength(1);
  });
});
