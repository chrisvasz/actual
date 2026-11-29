import * as db from '#server/db';

// `uncategorizedCountQuery` counted in full, faster than running it. A query
// cell bound to that query is computed with this, and adjusted by the
// changed rows with the query itself (see `query-cells`).
//
// The query reads every row of the transactions view: its category is
// mapped through `category_mapping`, so the filter can't use an index. That's
// about 40ms on 50k transactions. Only a transaction whose raw category is
// NULL, or one of the few raw ids that don't resolve to a live category, can
// be uncategorized, so this finds those ids first and counts with the
// category index. It still reads every raw-NULL row, which includes
// off-budget transactions and on-budget transfers, so it's slower on budgets
// with many of those.

// The raw category ids that transactions use and that don't resolve to a
// live category: merged or deleted ones whose mapping leads nowhere live, and
// ids with no mapping.
function readUnresolvedCategoryIds(): string[] {
  const resolved = new Set(
    db
      .runQuery<{ id: string }>(
        `SELECT cm.id FROM category_mapping cm
           JOIN categories c ON c.id = cm.transferId AND c.tombstone = 0`,
        [],
        true,
      )
      .map(row => row.id),
  );
  // Joined here rather than in SQL, where SQLite looks up each transaction's
  // category instead of each distinct one
  return db
    .runQuery<{ category: string }>(
      'SELECT DISTINCT category FROM transactions WHERE category IS NOT NULL',
      [],
      true,
    )
    .map(row => row.category)
    .filter(category => !resolved.has(category));
}

// The rest of the query's conditions, checked on the candidate rows only, as
// the transactions view and the query's joins check them. A transfer payee
// whose account is deleted is hidden from the payees view, but then `ta` is
// NULL as well, so the raw `payees` table gives the same result.
export function countUncategorizedTransactions(): number {
  const unresolved = readUnresolvedCategoryIds();
  const inUnresolved = unresolved.length
    ? ` OR t.category IN (${unresolved.map(() => '?').join(', ')})`
    : '';
  const row = db.first<{ count: number }>(
    `SELECT COUNT(*) AS count FROM transactions t
       JOIN accounts a ON a.id = t.acct AND a.tombstone = 0 AND a.offbudget = 0
       LEFT JOIN transactions parent
         ON t.isChild = 1 AND parent.id = t.parent_id
       LEFT JOIN payee_mapping pm ON pm.id = t.description
       LEFT JOIN payees p ON p.id = pm.targetId AND p.tombstone = 0
       LEFT JOIN accounts ta ON ta.id = p.transfer_acct AND ta.tombstone = 0
      WHERE (t.category IS NULL${inUnresolved})
        AND IFNULL(t.tombstone, 0) = 0
        AND t.isParent = 0
        AND t.date IS NOT NULL
        AND (t.isChild = 0 OR (parent.id IS NOT NULL AND IFNULL(parent.tombstone, 0) = 0))
        AND (ta.offbudget = 1 OR ta.id IS NULL)`,
    unresolved,
  );
  return row?.count ?? 0;
}
