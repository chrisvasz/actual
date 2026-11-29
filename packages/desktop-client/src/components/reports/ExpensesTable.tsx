import { useState } from 'react';
import type { ReactNode } from 'react';

import {
  SvgCheveronDown,
  SvgCheveronRight,
} from '@actual-app/components/icons/v1';
import { theme } from '@actual-app/components/theme';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';

import type { ExpenseData, ExpenseRow } from './expenses';
import { ReportTableRow } from './ReportTableRow';

const shareFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 0,
});

type ExpensesTableProps = {
  data: ExpenseData;
};

/**
 * Each category group's average spending, average budget, and share of the
 * total; expands to its categories. Groups left out of the total come last.
 */
export function ExpensesTable({ data }: ExpensesTableProps) {
  const format = useFormat();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  function toggle(id: string) {
    const next = new Set(expanded);
    if (!next.delete(id)) {
      next.add(id);
    }
    setExpanded(next);
  }

  function cells(
    row: ExpenseRow,
    name: ReactNode,
    isExcluded = false,
  ): ReactNode[] {
    const difference = row.budgeted == null ? null : row.budgeted - row.average;
    return [
      name,
      format(row.average, 'financial'),
      row.budgeted == null ? '' : format(row.budgeted, 'financial'),
      difference == null || isExcluded ? (
        ''
      ) : (
        <FinancialText
          key="difference"
          style={{
            color:
              difference === 0
                ? theme.pageTextSubdued
                : difference > 0
                  ? theme.numberPositive
                  : theme.numberNegative,
          }}
        >
          {difference === 0
            ? 'On budget'
            : `${format(Math.abs(difference), 'financial')} ${difference > 0 ? 'under' : 'over'}`}
        </FinancialText>
      ),
      isExcluded
        ? 'Not counted'
        : row.share == null
          ? ''
          : shareFormat.format(row.share),
    ];
  }

  return (
    <table
      aria-label="Average monthly expenses by category group"
      style={{
        borderCollapse: 'collapse',
        width: '100%',
        tableLayout: 'fixed',
        fontSize: 14,
      }}
    >
      <colgroup>
        <col />
        <col style={{ width: 120 }} />
        <col style={{ width: 120 }} />
        <col style={{ width: 140 }} />
        <col style={{ width: 100 }} />
      </colgroup>
      <thead>
        <ReportTableRow
          isHeader
          cells={['Group', 'Avg / month', 'Budgeted', 'vs. budget', 'Share']}
          style={{
            color: theme.tableHeaderText,
            fontSize: 13,
            '& > th': { height: 32 },
          }}
        />
      </thead>
      {data.groups.map(group => {
        const isExpandable = group.categories.length > 0;
        const isExpanded = isExpandable && expanded.has(group.id);
        const Chevron = isExpanded ? SvgCheveronDown : SvgCheveronRight;
        const dimmed = group.isExcluded ? { opacity: 0.55 } : {};
        return (
          <tbody key={group.id}>
            <ReportTableRow
              onClick={isExpandable ? () => toggle(group.id) : undefined}
              style={{ fontWeight: 500, '& > td': dimmed }}
              cells={cells(
                group,
                isExpandable ? (
                  // The row takes the click; the button gives keyboard and
                  // screen reader users the same toggle
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    style={{
                      all: 'unset',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                      maxWidth: '100%',
                    }}
                  >
                    <Chevron
                      aria-hidden
                      width={10}
                      height={10}
                      style={{ flexShrink: 0, color: theme.pageTextSubdued }}
                    />
                    {group.name}
                  </button>
                ) : (
                  <span style={{ paddingLeft: 18 }}>{group.name}</span>
                ),
                group.isExcluded,
              )}
            />
            {isExpanded &&
              group.categories.map(category => (
                <ReportTableRow
                  key={category.id}
                  style={{
                    color: theme.tableHeaderText,
                    fontSize: 13,
                    '& > td': { height: 34, ...dimmed },
                  }}
                  cells={cells(
                    category,
                    <span style={{ paddingLeft: 18 }}>{category.name}</span>,
                    group.isExcluded,
                  )}
                />
              ))}
          </tbody>
        );
      })}
      <tfoot>
        <ReportTableRow
          style={{
            fontWeight: 600,
            fontSize: 15,
            '& > td': { height: 48, borderBottom: 'none' },
          }}
          cells={cells(data.total, data.total.name)}
        />
      </tfoot>
    </table>
  );
}
