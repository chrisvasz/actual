import { useState } from 'react';

import { Button } from '@actual-app/components/button';
import { SvgCheveronRight } from '@actual-app/components/icons/v1';
import type { CSSProperties } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';

import { ColorSwatch } from './ColorSwatch';
import type { BreakdownRow, BreakdownTarget } from './monthBreakdown';
import { SpendingBar } from './SpendingBar';
import type { SpendingLink } from './spendingLinks';

type MonthBreakdownPanelProps = {
  /** `yyyy-MM` */
  month: string;
  /** The month is still running, and isn't in the averages */
  isPartial: boolean;
  /** Whether any month is complete, so there are averages to compare with */
  hasAverage: boolean;
  /** The month's groups, each with its categories and their payees */
  rows: readonly BreakdownRow[];
  total: { spent: number; average: number };
  /** The groups' colors in the chart */
  colors: ReadonlyMap<string, string>;
  onClose: () => void;
  /** Where a row's transactions are; null for a row without a link */
  linkOf: (target: BreakdownTarget) => SpendingLink | null;
};

const AMOUNT_COLUMNS = '88px 88px';
/** Below this the bars make way for the names */
const NARROW = '@container (max-width: 600px)';
const CHEVRON_SIZE = 16;
const INDENT = 22;

/**
 * Where the spending of the month picked in Runway's chart went: its groups,
 * opening to their categories, then to those categories' payees, each with how
 * far it was from its average month. What's open stays open from month to month.
 */
export function MonthBreakdownPanel({
  month,
  isPartial,
  hasAverage,
  rows,
  total,
  colors,
  onClose,
  linkOf,
}: MonthBreakdownPanelProps) {
  const format = useFormat();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const largest = Math.max(0, ...rows.map(row => row.spent));
  const title = monthUtils.format(month, 'MMMM yyyy');

  function toggle(key: string) {
    const next = new Set(expanded);
    if (!next.delete(key)) {
      next.add(key);
    }
    setExpanded(next);
  }

  function differenceCell({
    spent,
    average,
  }: {
    spent: number;
    average: number;
  }) {
    const difference = spent - average;
    return (
      <FinancialText
        role="cell"
        style={{
          textAlign: 'right',
          // A month still running is bound to be under
          color:
            difference === 0 || !hasAverage || (isPartial && difference < 0)
              ? theme.pageTextLight
              : difference > 0
                ? theme.numberNegative
                : theme.numberPositive,
        }}
      >
        {hasAverage ? format(difference, 'financial-with-sign') : '—'}
      </FinancialText>
    );
  }

  function renderRow(row: BreakdownRow, depth: number, color: string) {
    const canOpen = row.children.length > 0;
    const isOpen = canOpen && expanded.has(row.key);
    const link = row.spent !== 0 ? linkOf(row.target) : null;
    const textStyle: CSSProperties = {
      fontWeight: depth === 0 ? 500 : 400,
      color: depth === 0 ? theme.tableText : theme.pageTextLight,
    };
    const name = <Text style={{ ...ellipsis, ...textStyle }}>{row.name}</Text>;
    return (
      <View key={row.key} role="rowgroup">
        <View
          role="row"
          // The whole row opens and closes it; the button in it is for the
          // keyboard and screen readers
          onClick={event => {
            if (canOpen && !isOnButton(event.target)) {
              toggle(row.key);
            }
          }}
          style={{
            ...rowStyle,
            fontSize: depth === 0 ? 13 : 12,
            cursor: canOpen ? 'pointer' : undefined,
            ':hover': { backgroundColor: theme.tableRowBackgroundHover },
            ...(depth === 0 && { borderTop: `1px solid ${theme.tableBorder}` }),
          }}
        >
          <View
            role="rowheader"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              minWidth: 0,
              paddingLeft: depth * INDENT,
            }}
          >
            {canOpen ? (
              <Button
                variant="bare"
                aria-expanded={isOpen}
                onPress={() => toggle(row.key)}
                style={{
                  justifyContent: 'flex-start',
                  gap: 8,
                  padding: '2px 0',
                  minWidth: 0,
                  flexShrink: 1,
                  fontSize: 'inherit',
                  textAlign: 'left',
                  backgroundColor: 'transparent',
                }}
              >
                <View
                  aria-hidden
                  style={{
                    width: CHEVRON_SIZE,
                    height: CHEVRON_SIZE,
                    flexShrink: 0,
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: theme.pageTextLight,
                    transform: isOpen ? 'rotate(90deg)' : undefined,
                    transition: 'transform 120ms',
                  }}
                >
                  <SvgCheveronRight width={12} height={12} />
                </View>
                {depth === 0 && <ColorSwatch color={color} size={10} />}
                {name}
              </Button>
            ) : (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  minWidth: 0,
                  padding: '2px 0',
                  paddingLeft: CHEVRON_SIZE + 8,
                }}
              >
                {depth === 0 && <ColorSwatch color={color} size={10} />}
                {name}
              </View>
            )}
          </View>
          <View role="cell" style={barCellStyle}>
            {row.spent > 0 && largest > 0 && (
              <SpendingBar
                share={row.spent / largest}
                color={color}
                isChild={depth > 0}
              />
            )}
          </View>
          <View role="cell" style={{ alignItems: 'flex-end' }}>
            {link ? (
              <Button
                variant="bare"
                aria-label={`Show ${title} transactions for ${row.name}`}
                onPress={() =>
                  navigate(link.path, {
                    state: { filterConditions: link.filterConditions },
                  })
                }
                style={({ isHovered }) => ({
                  ...textStyle,
                  fontSize: 'inherit',
                  padding: '2px 4px',
                  marginRight: -4,
                  backgroundColor: 'transparent',
                  textDecoration: isHovered ? 'underline' : undefined,
                })}
              >
                <FinancialText>{format(row.spent, 'financial')}</FinancialText>
              </Button>
            ) : (
              <FinancialText style={textStyle}>
                {format(row.spent, 'financial')}
              </FinancialText>
            )}
          </View>
          {differenceCell(row)}
        </View>
        {isOpen &&
          row.children.map(child => renderRow(child, depth + 1, color))}
      </View>
    );
  }

  return (
    <View
      role="region"
      aria-label={`Spending in ${title}`}
      data-testid="month-breakdown"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          onClose();
        }
      }}
      style={{
        borderTop: `1px solid ${theme.tableBorder}`,
        paddingTop: 12,
        containerType: 'inline-size',
      }}
    >
      {rows.length === 0 ? (
        <Text
          style={{
            fontSize: 13,
            color: theme.pageTextLight,
            padding: '16px 0',
            textAlign: 'center',
          }}
        >
          No spending in {title}
        </Text>
      ) : (
        <View style={{ overflowX: 'auto' }}>
          <View
            role="table"
            aria-label={`Spending in ${title} by group`}
            style={{ minWidth: 320, fontSize: 13 }}
          >
            <View
              role="row"
              style={{
                ...rowStyle,
                padding: '0 8px 6px',
                fontSize: 12,
                color: theme.tableHeaderText,
              }}
            >
              <Text
                role="columnheader"
                style={{ paddingLeft: CHEVRON_SIZE + 8 }}
              >
                Group
              </Text>
              <View aria-hidden style={barCellStyle} />
              {['Spent', 'vs. average'].map(heading => (
                <Text
                  key={heading}
                  role="columnheader"
                  style={{ textAlign: 'right' }}
                >
                  {heading}
                </Text>
              ))}
            </View>
            {rows.map(row =>
              renderRow(row, 0, colors.get(row.key) ?? theme.reportsGray),
            )}
            <View
              role="row"
              data-testid="month-breakdown-total"
              style={{
                ...rowStyle,
                borderTop: `1px solid ${theme.tableBorder}`,
                paddingTop: 8,
                fontWeight: 600,
              }}
            >
              <Text role="rowheader" style={{ paddingLeft: CHEVRON_SIZE + 8 }}>
                Total
              </Text>
              <View aria-hidden style={barCellStyle} />
              <FinancialText role="cell" style={{ textAlign: 'right' }}>
                {format(total.spent, 'financial')}
              </FinancialText>
              {differenceCell(total)}
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

/** Whether a click landed on a button, which handles it itself */
function isOnButton(target: EventTarget) {
  return target instanceof Element && target.closest('button') != null;
}

const rowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: `minmax(0, 1.4fr) minmax(0, 1fr) ${AMOUNT_COLUMNS}`,
  [NARROW]: { gridTemplateColumns: `minmax(0, 1fr) ${AMOUNT_COLUMNS}` },
  columnGap: 12,
  alignItems: 'center',
  padding: '3px 8px',
};

const barCellStyle: CSSProperties = {
  flexDirection: 'row',
  [NARROW]: { display: 'none' },
};

const ellipsis: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};
