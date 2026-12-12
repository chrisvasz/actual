import { Button } from '@actual-app/components/button';
import {
  SvgCheveronDown,
  SvgCheveronRight,
} from '@actual-app/components/icons/v1';
import type { CSSProperties } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';

import { ColorSwatch } from './ColorSwatch';
import type { SpendingGroup, SpendingItem } from './spending';
import { SpendingBar } from './SpendingBar';
import { percent } from './SpendingDonut';

type SpendingTableProps = {
  groupBy: 'category' | 'payee';
  groups: readonly SpendingGroup[];
  total: number;
  /** The complete months spending is averaged over */
  monthCount: number;
  /** A group's color in the ring */
  colorOf: (id: string) => string;
  expanded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** A group the pointer is over, or null when it leaves the table */
  onHover: (id: string | null) => void;
};

const COLUMNS = 'minmax(0, 2.2fr) minmax(0, 1.2fr) 88px 88px 52px';

/**
 * Spending by category or payee, largest first, each opening to the other:
 * a category's payees, or a payee's categories.
 */
export function SpendingTable({
  groupBy,
  groups,
  total,
  monthCount,
  colorOf,
  expanded,
  onToggle,
  onHover,
}: SpendingTableProps) {
  const format = useFormat();
  const largest = groups[0]?.amount ?? 0;
  const childNoun = groupBy === 'payee' ? 'category' : 'payee';
  const childNouns = groupBy === 'payee' ? 'categories' : 'payees';

  function amounts(item: SpendingItem, isTotal = false) {
    const weight = isTotal ? 600 : undefined;
    return (
      <>
        <FinancialText
          role="cell"
          style={{ textAlign: 'right', color: theme.pageTextLight }}
        >
          {format(Math.round(item.amount / monthCount), 'financial')}
        </FinancialText>
        <FinancialText
          role="cell"
          style={{ textAlign: 'right', fontWeight: weight ?? 500 }}
        >
          {format(item.amount, 'financial')}
        </FinancialText>
      </>
    );
  }

  return (
    <View style={{ overflowX: 'auto' }}>
      <View
        role="table"
        aria-label={`Spending by ${groupBy}`}
        style={{ minWidth: 500, fontSize: 13 }}
        onMouseLeave={() => onHover(null)}
      >
        <View
          role="row"
          style={{
            ...rowStyle,
            color: theme.tableHeaderText,
            fontWeight: 500,
            borderBottom: `1px solid ${theme.tableBorder}`,
          }}
        >
          <Text role="columnheader">
            {groupBy === 'payee' ? 'Payee / category' : 'Category / payee'}
          </Text>
          <Text role="columnheader">
            <span style={visuallyHidden}>Share bar</span>
          </Text>
          <Text role="columnheader" style={{ textAlign: 'right' }}>
            A month
          </Text>
          <Text role="columnheader" style={{ textAlign: 'right' }}>
            Total
          </Text>
          <Text role="columnheader" style={{ textAlign: 'right' }}>
            Share
          </Text>
        </View>

        {groups.map(group => {
          const isOpen = expanded.has(group.id);
          const color = colorOf(group.id);
          return (
            <View key={group.id} role="rowgroup">
              <View
                role="row"
                onMouseEnter={() => onHover(group.id)}
                style={{
                  ...rowStyle,
                  borderBottom: `1px solid ${theme.tableBorderSeparator}`,
                  ':hover': { backgroundColor: theme.tableRowBackgroundHover },
                }}
              >
                <View role="rowheader" style={{ minWidth: 0 }}>
                  <Button
                    variant="bare"
                    aria-expanded={isOpen}
                    onPress={() => onToggle(group.id)}
                    style={{
                      justifyContent: 'flex-start',
                      gap: 8,
                      padding: '2px 4px',
                      marginLeft: -4,
                      minWidth: 0,
                      textAlign: 'left',
                    }}
                  >
                    {isOpen ? (
                      <SvgCheveronDown width={10} height={10} aria-hidden />
                    ) : (
                      <SvgCheveronRight width={10} height={10} aria-hidden />
                    )}
                    <ColorSwatch color={color} />
                    <Text style={ellipsis}>
                      <span style={{ fontWeight: 500 }}>{group.name}</span>
                      <span style={{ color: theme.pageTextLight }}>
                        {' · '}
                        {group.children.length}{' '}
                        {group.children.length === 1 ? childNoun : childNouns}
                      </span>
                    </Text>
                  </Button>
                </View>
                <SpendingBar
                  share={largest > 0 ? group.amount / largest : 0}
                  color={color}
                />
                {amounts(group)}
                <FinancialText
                  role="cell"
                  style={{ textAlign: 'right', color: theme.pageTextLight }}
                >
                  {percent(group.share)}
                </FinancialText>
              </View>

              {isOpen &&
                group.children.map(child => (
                  <View
                    key={child.id}
                    role="row"
                    onMouseEnter={() => onHover(group.id)}
                    style={{
                      ...rowStyle,
                      padding: '5px 8px',
                      borderBottom: `1px solid ${theme.tableBorderSeparator}`,
                      ':hover': {
                        backgroundColor: theme.tableRowBackgroundHover,
                      },
                    }}
                  >
                    <Text
                      role="rowheader"
                      style={{ ...ellipsis, paddingLeft: 40 }}
                    >
                      {child.name}
                    </Text>
                    <SpendingBar
                      share={largest > 0 ? child.amount / largest : 0}
                      color={color}
                      isChild
                    />
                    {amounts(child)}
                    <FinancialText
                      role="cell"
                      style={{ textAlign: 'right', color: theme.pageTextLight }}
                    >
                      {percent(child.share)}
                    </FinancialText>
                  </View>
                ))}
            </View>
          );
        })}

        <View role="row" style={{ ...rowStyle, fontWeight: 600 }}>
          <Text role="rowheader">Total</Text>
          <Text role="cell" />
          {amounts(
            { id: 'total', name: 'Total', amount: total, share: 1 },
            true,
          )}
          <FinancialText role="cell" style={{ textAlign: 'right' }}>
            {total > 0 ? '100%' : ''}
          </FinancialText>
        </View>
      </View>
    </View>
  );
}

const rowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: COLUMNS,
  gap: 12,
  alignItems: 'center',
  padding: '7px 8px',
};

const ellipsis: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};
