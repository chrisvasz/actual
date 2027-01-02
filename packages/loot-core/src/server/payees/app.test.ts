import type { BudgetChanges } from '#platform/in-process-channel';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { liveReads } from '#server/live-reads';
import { app, payeeLiveReads } from '#server/payees/app';
import { createSchedule, updateSchedule } from '#server/schedules/app';
import {
  deleteRule,
  getRules,
  insertRule,
  loadRules,
  resetState,
} from '#server/transactions/transaction-rules';
import * as monthUtils from '#shared/months';

beforeEach(async () => {
  await global.emptyDatabase()();
  resetState();
  loadMappings();
  loadRules();
});

describe('payees app', () => {
  describe('payees-get-orphaned', () => {
    it('returns only payees with no transactions or live rules', async () => {
      db.insertAccount({ id: 'acct', name: 'Account' });
      const orphanId = db.insertPayee({ name: 'Orphan' });
      const usedId = db.insertPayee({ name: 'Used' });
      const ruleOnlyId = db.insertPayee({ name: 'Rule only' });
      const deletedRuleId = db.insertPayee({ name: 'Deleted rule' });
      const oneOfId = db.insertPayee({ name: 'One of' });

      db.insertTransaction({
        account: 'acct',
        date: '2020-01-01',
        amount: -100,
        payee: usedId,
      });
      insertRule({
        stage: 'pre',
        conditionsOp: 'and',
        conditions: [{ op: 'is', field: 'payee', value: ruleOnlyId }],
        actions: [{ op: 'set', field: 'category', value: null }],
      });

      insertRule({
        stage: 'pre',
        conditionsOp: 'and',
        conditions: [{ op: 'oneOf', field: 'payee', value: [oneOfId] }],
        actions: [{ op: 'set', field: 'category', value: null }],
      });
      // A rule with an empty payee must not hide every other payee
      insertRule({
        stage: 'pre',
        conditionsOp: 'and',
        conditions: [
          // Saved rules can hold a null payee even though the type forbids it
          { op: 'is', field: 'payee', value: null as unknown as string },
        ],
        actions: [{ op: 'set', field: 'category', value: null }],
      });
      const deletedId = insertRule({
        stage: 'pre',
        conditionsOp: 'and',
        conditions: [{ op: 'is', field: 'payee', value: deletedRuleId }],
        actions: [{ op: 'set', field: 'category', value: null }],
      });
      deleteRule(deletedId);

      const orphaned = payeeLiveReads['payees-get-orphaned'].read(undefined);

      const byId = (a: string, b: string) => a.localeCompare(b);
      expect(orphaned.map(p => p.id).sort(byId)).toEqual(
        [orphanId, deletedRuleId].sort(byId),
      );
    });
  });

  describe('payees-get-last-used', () => {
    it("reads each payee's latest live transaction date", async () => {
      db.insertAccount({ id: 'acct', name: 'Account' });
      const shopId = db.insertPayee({ name: 'Shop' });
      const unusedId = db.insertPayee({ name: 'Unused' });
      const mergedId = db.insertPayee({ name: 'Merged' });

      db.insertTransaction({
        account: 'acct',
        date: '2020-01-01',
        amount: -100,
        payee: shopId,
      });
      db.insertTransaction({
        account: 'acct',
        date: '2020-03-15',
        amount: -100,
        payee: shopId,
      });
      // Deleted transactions don't count
      const deletedId = db.insertTransaction({
        account: 'acct',
        date: '2021-01-01',
        amount: -100,
        payee: shopId,
      });
      db.deleteTransaction({ id: deletedId });
      // A merged payee's transactions count for its target
      db.insertTransaction({
        account: 'acct',
        date: '2020-06-01',
        amount: -100,
        payee: mergedId,
      });
      db.mergePayees(shopId, [mergedId]);

      const lastUsed = payeeLiveReads['payees-get-last-used'].read(undefined);

      expect(lastUsed[shopId]).toBe('2020-06-01');
      expect(lastUsed[unusedId]).toBeUndefined();
      expect(lastUsed[mergedId]).toBeUndefined();
    });
  });

  describe('payees-get-usage', () => {
    it("counts each payee's live transactions from the past year", async () => {
      db.insertAccount({ id: 'acct', name: 'Account' });
      const shopId = db.insertPayee({ name: 'Shop' });
      const oldId = db.insertPayee({ name: 'Old' });
      const mergedId = db.insertPayee({ name: 'Merged' });
      const today = monthUtils.currentDay();
      const lastMonth = monthUtils.subDays(today, 30);

      db.insertTransaction({
        account: 'acct',
        date: today,
        amount: -100,
        payee: shopId,
      });
      // Transactions older than a year don't count
      db.insertTransaction({
        account: 'acct',
        date: monthUtils.subDays(today, 400),
        amount: -100,
        payee: oldId,
      });
      // Deleted transactions don't count
      const deletedId = db.insertTransaction({
        account: 'acct',
        date: today,
        amount: -100,
        payee: shopId,
      });
      db.deleteTransaction({ id: deletedId });
      // A split counts once, not once per line
      const parentId = db.insertTransaction({
        account: 'acct',
        date: lastMonth,
        amount: -200,
        payee: shopId,
        is_parent: true,
      });
      for (const amount of [-50, -150]) {
        db.insertTransaction({
          account: 'acct',
          date: lastMonth,
          amount,
          payee: shopId,
          is_child: true,
          parent_id: parentId,
        });
      }
      // A merged payee's transactions count for its target
      db.insertTransaction({
        account: 'acct',
        date: lastMonth,
        amount: -100,
        payee: mergedId,
      });
      db.mergePayees(shopId, [mergedId]);

      const usage = payeeLiveReads['payees-get-usage'].read(undefined);

      expect(usage[shopId]).toBe(3);
      expect(usage[oldId]).toBeUndefined();
      expect(usage[mergedId]).toBeUndefined();
    });
  });

  describe('payees-get-rule-counts', () => {
    it('counts payee rules but excludes rules linked to completed schedules', async () => {
      const activePayeeId = db.insertPayee({ name: 'Active Payee' });
      const completedPayeeId = db.insertPayee({
        name: 'Completed Payee',
      });

      insertRule({
        stage: 'pre',
        conditionsOp: 'and',
        conditions: [{ op: 'is', field: 'payee', value: activePayeeId }],
        actions: [{ op: 'set', field: 'category', value: null }],
      });

      const scheduleId = await createSchedule({
        conditions: [
          { op: 'is', field: 'payee', value: completedPayeeId },
          { op: 'is', field: 'date', value: '2020-12-20' },
        ],
      });
      await updateSchedule({
        schedule: { id: scheduleId, completed: true },
      });

      const counts = payeeLiveReads['payees-get-rule-counts'].read(undefined);

      expect(counts[activePayeeId]).toBe(1);
      expect(counts[completedPayeeId]).toBeUndefined();
    });

    it("moves an account's payee settings to the merge target", async () => {
      const mergedId = db.insertPayee({ name: 'Vanguard Fee' });
      const targetId = db.insertPayee({ name: 'Vanguard' });
      const otherId = db.insertPayee({ name: 'Payroll' });
      db.insertAccount({ id: 'k', name: '401(k)' });
      db.update('accounts', {
        id: 'k',
        contribution_payee: otherId,
        match_payee: mergedId,
        fee_payee: mergedId,
      });

      await app.handlers['payees-merge']({ targetId, mergeIds: [mergedId] });

      expect(db.getAccount('k')).toMatchObject({
        contribution_payee: otherId,
        match_payee: targetId,
        fee_payee: targetId,
      });
    });

    it("moves the Net Worth report's market payee to the merge target", async () => {
      const mergedId = db.insertPayee({ name: 'Market Change' });
      const targetId = db.insertPayee({ name: 'Market' });
      db.update('preferences', { id: 'reports.market-payee', value: mergedId });

      await app.handlers['payees-merge']({ targetId, mergeIds: [mergedId] });

      expect(
        db.first<{ value: string }>(
          "SELECT value FROM preferences WHERE id = 'reports.market-payee'",
        )?.value,
      ).toBe(targetId);
    });

    it('leaves an unrelated market payee alone on a merge', async () => {
      const mergedId = db.insertPayee({ name: 'Merged' });
      const targetId = db.insertPayee({ name: 'Target' });
      const marketId = db.insertPayee({ name: 'Market' });
      db.update('preferences', { id: 'reports.market-payee', value: marketId });

      await app.handlers['payees-merge']({ targetId, mergeIds: [mergedId] });

      expect(
        db.first<{ value: string }>(
          "SELECT value FROM preferences WHERE id = 'reports.market-payee'",
        )?.value,
      ).toBe(marketId);
    });

    it('reports a merge as a change to a table the counts read', async () => {
      const mergedId = db.insertPayee({ name: 'Merged' });
      const targetId = db.insertPayee({ name: 'Target' });
      insertRule({
        stage: 'pre',
        conditionsOp: 'and',
        conditions: [{ op: 'is', field: 'payee', value: mergedId }],
        actions: [{ op: 'set', field: 'category', value: null }],
      });

      const changes: BudgetChanges[] = [];
      const stop = liveReads.onChanges(change => changes.push(change));
      await app.handlers['payees-merge']({ targetId, mergeIds: [mergedId] });
      stop();

      const counts = payeeLiveReads['payees-get-rule-counts'].read(undefined);
      expect(counts[targetId]).toBe(1);
      expect(counts[mergedId]).toBeUndefined();

      // So a live read of the counts is refreshed
      const { tables } = payeeLiveReads['payees-get-rule-counts'];
      expect(
        changes.some(
          change =>
            change === 'all' ||
            change.tables.some(table => tables.includes(table)),
        ),
      ).toBe(true);
    });
  });

  describe('payee urls', () => {
    const urlOf = (id: string) =>
      payeeLiveReads['payees-get'].read(undefined).find(p => p.id === id)?.url;

    it('saves and clears a url', async () => {
      const id = db.insertPayee({ name: 'Amazon' });
      const url = 'https://amazon.com/your-orders';

      await app.handlers['payees-batch-change']({ updated: [{ id, url }] });
      expect(urlOf(id)).toBe(url);

      await app.handlers['payees-batch-change']({
        updated: [{ id, url: null }],
      });
      expect(urlOf(id)).toBeNull();
    });

    it("gives a merged payee's url to a target without one", async () => {
      const mergedId = db.insertPayee({ name: 'AMZN', url: 'https://a.com' });
      const targetId = db.insertPayee({ name: 'Amazon' });

      await app.handlers['payees-merge']({ targetId, mergeIds: [mergedId] });

      expect(urlOf(targetId)).toBe('https://a.com');
    });

    it("keeps the merge target's own url", async () => {
      const mergedId = db.insertPayee({ name: 'AMZN', url: 'https://a.com' });
      const targetId = db.insertPayee({ name: 'Amazon', url: 'https://b.com' });

      await app.handlers['payees-merge']({ targetId, mergeIds: [mergedId] });

      expect(urlOf(targetId)).toBe('https://b.com');
    });
  });

  describe('payees-get-rules', () => {
    it("reads copies that share nothing with the app's rules", () => {
      const payeeId = db.insertPayee({ name: 'Shop' });
      const otherId = db.insertPayee({ name: 'Other' });
      insertRule({
        stage: 'pre',
        conditionsOp: 'and',
        conditions: [
          { op: 'oneOf', field: 'payee', value: [payeeId, otherId] },
        ],
        actions: [{ op: 'set', field: 'category', value: null }],
      });

      const read = () =>
        payeeLiveReads['payees-get-rules'].read({ id: payeeId });
      const first = read();
      // The client freezes what it reads
      deepFreeze(first);

      const second = read();
      expect(second).toEqual(first);
      expect(second[0].conditions[0].value).not.toBe(
        first[0].conditions[0].value,
      );
      expect(Object.isFrozen(getRules()[0].conditions[0].value)).toBe(false);
    });

    it('reports a merge as a change to a table the rules read', async () => {
      const mergedId = db.insertPayee({ name: 'Merged' });
      const targetId = db.insertPayee({ name: 'Target' });
      insertRule({
        stage: 'pre',
        conditionsOp: 'and',
        conditions: [{ op: 'is', field: 'payee', value: mergedId }],
        actions: [{ op: 'set', field: 'category', value: null }],
      });

      const changes: BudgetChanges[] = [];
      const stop = liveReads.onChanges(change => changes.push(change));
      await app.handlers['payees-merge']({ targetId, mergeIds: [mergedId] });
      stop();

      const { read, tables } = payeeLiveReads['payees-get-rules'];
      expect(read({ id: targetId })).toHaveLength(1);
      expect(
        changes.some(
          change =>
            change === 'all' ||
            change.tables.some(table => tables.includes(table)),
        ),
      ).toBe(true);
    });
  });
});

function deepFreeze(value: unknown) {
  if (value == null || typeof value !== 'object' || Object.isFrozen(value)) {
    return;
  }
  Object.freeze(value);
  for (const child of Object.values(value)) {
    deepFreeze(child);
  }
}
