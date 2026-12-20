import { useState } from 'react';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { Query } from '@actual-app/core/shared/query';
import type { RuleConditionEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { FinancialText } from '#components/FinancialText';
import { SpendingBar } from '#components/reports/SpendingBar';
import { useCategoriesById } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { usePayeesById } from '#hooks/usePayees';

import {
  conditionForBreakdownRow,
  makeBreakdownQuery,
  rankBreakdown,
} from './breakdownQuery';
import type { BreakdownGrouping, BreakdownRow } from './breakdownQuery';
import { PANEL_TAB_REACH } from './panelTab';
import { ScrollAwayPanel } from './ScrollAwayPanel';

/** Rows shown before "Show all" */
const COLLAPSED_ROW_COUNT = 8;

const GROUPINGS: Array<{ grouping: BreakdownGrouping; label: string }> = [
  { grouping: 'payee', label: 'Payee' },
  { grouping: 'category', label: 'Category' },
  { grouping: 'month', label: 'Month' },
];

const NOUNS: Record<BreakdownGrouping, [string, string]> = {
  payee: ['payee', 'payees'],
  category: ['category', 'categories'],
  month: ['month', 'months'],
};

type FilterBreakdownProps = {
  rowsQuery: Query;
  grouping: BreakdownGrouping;
  onGroupingChange: (grouping: BreakdownGrouping) => void;
  onApplyFilter: (condition: RuleConditionEntity) => void;
};

/**
 * The filtered transactions' total split up by payee, category or month,
 * shown under the balances while the Filtered item is open. Clicking a row
 * narrows the register to it.
 */
export function FilterBreakdown({
  rowsQuery,
  grouping,
  onGroupingChange,
  onApplyFilter,
}: FilterBreakdownProps) {
  const format = useFormat();
  const payees = usePayeesById();
  const categories = useCategoriesById().list;
  const [showAll, setShowAll] = useState(false);
  const { data } = useLiveQuery<BreakdownRow>(
    () => makeBreakdownQuery(rowsQuery, grouping),
    [rowsQuery, grouping],
  );

  const rows = rankBreakdown(data ?? [], grouping);
  const largest = Math.max(1, ...rows.map(row => Math.abs(row.total)));
  const shownRows = showAll ? rows : rows.slice(0, COLLAPSED_ROW_COUNT);
  const hiddenRows = rows.slice(shownRows.length);
  const hiddenTotal = hiddenRows.reduce((sum, row) => sum + row.total, 0);
  const [singular, plural] = NOUNS[grouping];

  function labelFor(key: string | null) {
    switch (grouping) {
      case 'payee':
        return key == null
          ? 'No payee'
          : (payees.get(key)?.name ?? 'Unknown payee');
      case 'category':
        return key == null
          ? 'No category'
          : (categories[key]?.name ?? 'Unknown category');
      default:
        return key == null ? 'No date' : monthUtils.format(key, 'MMMM yyyy');
    }
  }

  return (
    // Right under the Filtered item, whose tab reaches down to it
    <ScrollAwayPanel gapAbove={PANEL_TAB_REACH}>
      <View
        data-testid="account-filter-breakdown"
        style={{
          backgroundColor: theme.tableBackground,
          border: `1px solid ${theme.tableBorder}`,
          borderRadius: 6,
          padding: '12px 20px',
          gap: 8,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <View
            role="radiogroup"
            aria-label="Break down by"
            style={{
              flexDirection: 'row',
              border: `1px solid ${theme.formInputBorder}`,
              borderRadius: 4,
              overflow: 'hidden',
            }}
          >
            {GROUPINGS.map(option => (
              <label key={option.grouping} className={segmentClassName}>
                <input
                  type="radio"
                  name="filter-breakdown-grouping"
                  checked={grouping === option.grouping}
                  onChange={() => {
                    setShowAll(false);
                    onGroupingChange(option.grouping);
                  }}
                />
                {option.label}
              </label>
            ))}
          </View>
          <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
            {rows.length} {rows.length === 1 ? singular : plural}
          </Text>
        </View>

        <View>
          {shownRows.map(row => {
            const condition = conditionForBreakdownRow(grouping, row.key);
            const label = labelFor(row.key);
            const content = (
              <>
                <Text
                  style={{
                    flex: '0 1 220px',
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontStyle: row.key == null ? 'italic' : undefined,
                  }}
                >
                  {label}
                </Text>
                <Text
                  style={{
                    width: 40,
                    flexShrink: 0,
                    textAlign: 'right',
                    color: theme.pageTextSubdued,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {row.count}
                </Text>
                <FinancialText
                  style={{
                    width: 110,
                    flexShrink: 0,
                    textAlign: 'right',
                    color:
                      row.total < 0
                        ? theme.numberNegative
                        : theme.numberPositive,
                  }}
                >
                  {format(row.total, 'financial')}
                </FinancialText>
                <SpendingBar
                  share={Math.abs(row.total) / largest}
                  color={theme.reportsBlue}
                />
              </>
            );
            return (
              <View
                key={row.key ?? 'none'}
                style={{ borderTop: `1px solid ${theme.tableBorder}` }}
              >
                {condition ? (
                  <Button
                    variant="bare"
                    aria-label={`${label}, ${format(row.total, 'financial')}, filter to it`}
                    onPress={() => onApplyFilter(condition)}
                    className={rowClassName}
                  >
                    {content}
                  </Button>
                ) : (
                  <View className={rowClassName}>{content}</View>
                )}
              </View>
            );
          })}
          {hiddenRows.length > 0 && (
            <View style={{ borderTop: `1px solid ${theme.tableBorder}` }}>
              <Button
                variant="bare"
                onPress={() => setShowAll(true)}
                className={rowClassName}
              >
                <Text style={{ flex: '0 1 220px', color: theme.pageTextLink }}>
                  Show {hiddenRows.length} more
                </Text>
                <Text style={{ width: 40, flexShrink: 0 }} />
                <FinancialText
                  style={{
                    width: 110,
                    flexShrink: 0,
                    textAlign: 'right',
                    color: theme.pageTextSubdued,
                  }}
                >
                  {format(hiddenTotal, 'financial')}
                </FinancialText>
                <View style={{ flex: 1 }} />
              </Button>
            </View>
          )}
        </View>
      </View>
    </ScrollAwayPanel>
  );
}

const rowClassName = css({
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'flex-start',
  gap: 16,
  width: '100%',
  padding: '5px 6px',
  margin: '0 -6px',
  boxSizing: 'content-box',
  borderRadius: 4,
  textAlign: 'left',
  fontSize: 13,
  color: theme.pageText,
});

const segmentClassName = css({
  position: 'relative',
  padding: '3px 10px',
  fontSize: 12,
  cursor: 'pointer',
  color: theme.pageText,
  backgroundColor: theme.tableBackground,
  '& + &': { borderLeft: `1px solid ${theme.formInputBorder}` },
  '&:hover': { backgroundColor: theme.tableRowBackgroundHover },
  '& input': {
    position: 'absolute',
    opacity: 0,
    width: 0,
    height: 0,
    margin: 0,
  },
  '&:has(input:checked)': {
    backgroundColor: theme.buttonPrimaryBackground,
    color: theme.buttonPrimaryText,
  },
  '&:has(input:focus-visible)': {
    outline: `2px solid ${theme.formInputBorderSelected}`,
    outlineOffset: -2,
  },
});
