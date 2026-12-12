import { useState } from 'react';
import type { CSSProperties } from 'react';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { CollapseChevron } from '#components/sidebar/CollapseChevron';
import { useFormat } from '#hooks/useFormat';

import type { SpendingItem, SpendingSource } from './incomeSplit';
import { percentFormat } from './IncomeSplitChart';
import { Sparkline, SPARKLINE_WIDTH } from './Sparkline';

const NAME_INDENT = 18;

const NUMBER_COLUMN: CSSProperties = {
  width: 96,
  flexShrink: 0,
  textAlign: 'right',
};

type IncomeSplitSpendingProps = {
  sources: readonly SpendingSource[];
  /** The range's spending, which the sources add up to */
  total: number;
  /** How many months the range covers */
  monthCount: number;
  color: string;
};

/**
 * What the Income split's spending was made of, largest first: each
 * category group, opening onto its categories, and spending outside any
 * group. Per month amounts line up with what's budgeted, and each row's
 * sparkline shows its months.
 */
export function IncomeSplitSpending({
  sources,
  total,
  monthCount,
  color,
}: IncomeSplitSpendingProps) {
  const format = useFormat();
  const [isOpen, setIsOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());

  function toggleGroup(id: string) {
    const next = new Set(openGroups);
    if (!next.delete(id)) {
      next.add(id);
    }
    setOpenGroups(next);
  }

  function row(item: SpendingItem, isCategory: boolean) {
    const share = total > 0 ? item.amount / total : null;
    return (
      <>
        <Sparkline history={item.history} color={color} />
        <FinancialText style={NUMBER_COLUMN}>
          {format(
            Math.round(item.amount / Math.max(monthCount, 1)),
            'financial',
          )}
        </FinancialText>
        <FinancialText style={NUMBER_COLUMN}>
          {format(item.amount, 'financial')}
        </FinancialText>
        <FinancialText
          style={{
            ...NUMBER_COLUMN,
            width: 64,
            color: isCategory ? theme.pageTextLight : undefined,
          }}
        >
          {share == null ? '—' : percentFormat.format(share)}
        </FinancialText>
      </>
    );
  }

  const rowStyle: CSSProperties = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: '5px 0',
    fontSize: 13,
    borderTop: `1px solid ${theme.tableBorder}`,
  };

  return (
    <View data-testid="split-spending-breakdown" style={{ gap: 6 }}>
      <Button
        variant="bare"
        aria-expanded={isOpen}
        onPress={() => setIsOpen(!isOpen)}
        style={{
          alignSelf: 'flex-start',
          gap: 6,
          padding: '2px 4px',
          marginLeft: -4,
          fontSize: 13,
          fontWeight: 500,
          color: theme.tableHeaderText,
        }}
      >
        <CollapseChevron isOpen={isOpen} color={theme.pageTextLight} />
        Spending breakdown
      </Button>

      {isOpen &&
        (sources.length === 0 ? (
          <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
            No spending in these months
          </Text>
        ) : (
          <View>
            <View
              style={{
                ...rowStyle,
                borderTop: 'none',
                fontSize: 12,
                color: theme.pageTextLight,
              }}
            >
              <Text style={{ flex: 1 }} />
              <Text style={{ width: SPARKLINE_WIDTH, flexShrink: 0 }} />
              <Text style={NUMBER_COLUMN}>Per month</Text>
              <Text style={NUMBER_COLUMN}>Total</Text>
              <Text style={{ ...NUMBER_COLUMN, width: 64 }}>Share</Text>
            </View>
            {sources.map(source => {
              const hasCategories = source.categories.length > 0;
              const isGroupOpen = openGroups.has(source.id);
              return (
                <View key={source.id}>
                  <View style={rowStyle}>
                    {hasCategories ? (
                      <Button
                        variant="bare"
                        aria-expanded={isGroupOpen}
                        onPress={() => toggleGroup(source.id)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          justifyContent: 'flex-start',
                          gap: 6,
                          padding: 0,
                          fontSize: 13,
                        }}
                      >
                        <CollapseChevron
                          isOpen={isGroupOpen}
                          color={theme.pageTextLight}
                        />
                        {source.name}
                      </Button>
                    ) : (
                      <Text style={{ flex: 1, paddingLeft: NAME_INDENT }}>
                        {source.name}
                      </Text>
                    )}
                    {row(source, false)}
                  </View>
                  {isGroupOpen &&
                    source.categories.map(category => (
                      <View
                        key={category.id}
                        style={{ ...rowStyle, color: theme.pageTextLight }}
                      >
                        <Text style={{ flex: 1, paddingLeft: NAME_INDENT * 2 }}>
                          {category.name}
                        </Text>
                        {row(category, true)}
                      </View>
                    ))}
                </View>
              );
            })}
          </View>
        ))}
    </View>
  );
}
