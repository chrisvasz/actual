import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { app, tagLiveReads } from '#server/tags/app';

beforeEach(async () => {
  await global.emptyDatabase()();
  loadMappings();
});

async function insertTransaction(notes: string) {
  return db.insertTransaction({
    account: 'account-1',
    date: '2024-01-01',
    amount: -1000,
    notes,
  });
}

async function getNotes(id: string) {
  const transaction = db.first<{ notes: string }>(
    'SELECT notes FROM transactions WHERE id = ?',
    [id],
  );
  return transaction?.notes;
}

describe('tags app', () => {
  describe('tags-get-last-used', () => {
    it("reads each tag's latest live transaction date", () => {
      db.insertAccount({ id: 'account-1', name: 'Account 1' });
      const insert = (date: string, notes: string) =>
        db.insertTransaction({
          account: 'account-1',
          date,
          amount: -1000,
          notes,
        });
      insert('2024-01-01', 'Lunch #food #work');
      insert('2024-03-05', 'Dinner #food');
      // An escaped tag isn't one
      insert('2024-06-01', 'Item ##food');
      const deletedId = insert('2024-09-01', '#work trip');
      db.deleteTransaction({ id: deletedId });

      const lastUsed = tagLiveReads['tags-get-last-used'].read(undefined);

      expect(lastUsed).toEqual({ food: '2024-03-05', work: '2024-01-01' });
    });
  });

  describe('tags-rename', () => {
    beforeEach(async () => {
      db.insertAccount({ id: 'account-1', name: 'Account 1' });
    });

    it('renames the tag and rewrites it in transaction notes', async () => {
      const id = db.insertTag({
        tag: 'Reimbursable',
        color: null,
        description: null,
      });
      const matching = await insertTransaction('Lunch #Reimbursable');
      const partial = await insertTransaction('Dinner #ReimbursableLater');

      await app.handlers['tags-rename']({ id, tag: '  ToBeReimbursed  ' });

      expect(db.getTags()).toEqual([
        expect.objectContaining({ id, tag: 'ToBeReimbursed' }),
      ]);
      expect(await getNotes(matching)).toBe('Lunch #ToBeReimbursed');
      expect(await getNotes(partial)).toBe('Dinner #ReimbursableLater');
    });

    it('rejects an invalid name', async () => {
      const id = db.insertTag({
        tag: 'Food',
        color: null,
        description: null,
      });

      await expect(
        app.handlers['tags-rename']({ id, tag: 'two words' }),
      ).rejects.toThrow('Invalid tag name');
    });

    it('rejects renaming onto an existing tag', async () => {
      const id = db.insertTag({
        tag: 'Food',
        color: null,
        description: null,
      });
      db.insertTag({
        tag: 'Groceries',
        color: null,
        description: null,
      });

      await expect(
        app.handlers['tags-rename']({ id, tag: 'Groceries' }),
      ).rejects.toThrow('A tag with that name already exists');
    });

    it('rejects renaming onto a deleted tag', async () => {
      const id = db.insertTag({
        tag: 'Food',
        color: null,
        description: null,
      });
      const deletedId = db.insertTag({
        tag: 'Groceries',
        color: null,
        description: null,
      });
      await app.handlers['tags-delete']({ id: deletedId });

      await expect(
        app.handlers['tags-rename']({ id, tag: 'Groceries' }),
      ).rejects.toThrow('A tag with that name already exists');
    });

    it('rejects an unknown tag', async () => {
      await expect(
        app.handlers['tags-rename']({ id: 'missing', tag: 'Food' }),
      ).rejects.toThrow('Tag not found');
    });
  });
});
