import { Button } from '@actual-app/components/button';
import { SvgCheveronRight } from '@actual-app/components/icons/v1';
import type { CSSProperties } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';

import { ColorSwatch } from './ColorSwatch';
import type { SpendingGroup, SpendingItem } from './spending';
import { SpendingBar } from './SpendingBar';
import { percent } from './SpendingDonut';
import type { SpendingLink } from './spendingLinks';

type SpendingTableProps = {
  groupBy: 'category' | 'payee';
  groups: readonly SpendingGroup[];
  total: number;
  /** A group's color in the ring */
  colorOf: (id: string) => string;
  expanded: ReadonlySet<string>;
  /** The group whose slice of the ring the pointer is over, or null */
  highlightedId: string | null;
  onToggle: (id: string) => void;
  /** The group whose rows the pointer is over, or null when it leaves the table */
  onHover: (id: string | null) => void;
  /** The rows not shown yet, summed into one; null when all are shown */
  more: SpendingItem | null;
  /** How many more rows showing more would add */
  nextCount: number;
  onShowMore: () => void;
  /**
   * Where a row's transactions are: a group's, or one of its children's;
   * null for a row without a link
   */
  linkOf: (groupId: string, childId: string | null) => SpendingLink | null;
};

const COLUMNS = 'minmax(0, 1fr) minmax(96px, 0.9fr) 92px';
const CHEVRON_SIZE = 16;
/** Where a row's name starts: past the chevron and swatch */
const NAME_INDENT = CHEVRON_SIZE + 8 + 10 + 8;

/**
 * Spending by category or payee, largest first, each opening to the other:
 * a category's payees, or a payee's categories.
 */
export function SpendingTable({
  groupBy,
  groups,
  total,
  colorOf,
  expanded,
  highlightedId,
  onToggle,
  onHover,
  more,
  nextCount,
  onShowMore,
  linkOf,
}: SpendingTableProps) {
  const format = useFormat();
  const navigate = useNavigate();
  const largest = Math.max(0, ...groups.map(group => group.amount));
  const childNoun = groupBy === 'payee' ? 'category' : 'payee';
  const childNouns = groupBy === 'payee' ? 'categories' : 'payees';

  function barShare(amount: number) {
    return largest > 0 ? Math.max(0, amount / largest) : 0;
  }

  function cells(
    item: SpendingItem,
    {
      color,
      isChild = false,
      link = null,
    }: {
      color: string;
      isChild?: boolean;
      link?: SpendingLink | null;
    },
  ) {
    const amountStyle: CSSProperties = {
      textAlign: 'right',
      fontWeight: isChild ? 400 : 500,
      color: isChild ? theme.pageTextLight : theme.tableText,
    };
    return (
      <>
        <View
          role="cell"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
          {item.amount > 0 && (
            <>
              <SpendingBar
                // A child's bar is its part of its parent, as its share is
                share={isChild ? item.share : barShare(item.amount)}
                color={color}
                isChild={isChild}
              />
              <FinancialText
                style={{
                  width: 44,
                  flexShrink: 0,
                  textAlign: 'right',
                  fontSize: 12,
                  color: theme.pageTextLight,
                }}
              >
                {percent(item.share)}
              </FinancialText>
            </>
          )}
        </View>
        {link ? (
          <View role="cell" style={{ alignItems: 'flex-end' }}>
            <Button
              variant="bare"
              aria-label={`Show transactions for ${item.name}`}
              onPress={() =>
                navigate(link.path, {
                  state: { filterConditions: link.filterConditions },
                })
              }
              style={({ isHovered }) => ({
                ...amountStyle,
                fontSize: 'inherit',
                padding: '2px 4px',
                marginRight: -4,
                backgroundColor: 'transparent',
                textDecoration: isHovered ? 'underline' : undefined,
              })}
            >
              <FinancialText>{format(item.amount, 'financial')}</FinancialText>
            </Button>
          </View>
        ) : (
          <FinancialText role="cell" style={amountStyle}>
            {format(item.amount, 'financial')}
          </FinancialText>
        )}
      </>
    );
  }

  return (
    <View style={{ overflowX: 'auto' }}>
      <View
        role="table"
        aria-label={`Spending by ${groupBy}`}
        style={{ minWidth: 520, fontSize: 13 }}
        onMouseLeave={() => onHover(null)}
      >
        <View
          role="row"
          style={{
            ...rowStyle,
            ':hover': undefined,
            padding: '0 8px 6px',
            fontSize: 12,
            color: theme.tableHeaderText,
            borderBottom: `1px solid ${theme.tableBorder}`,
          }}
        >
          <Text role="columnheader" style={{ paddingLeft: NAME_INDENT }}>
            {groupBy === 'payee' ? 'Payee' : 'Category'}
          </Text>
          <Text role="columnheader">Share</Text>
          <Text role="columnheader" style={{ textAlign: 'right' }}>
            Total
          </Text>
        </View>

        {groups.map(group => {
          const isOpen = expanded.has(group.id);
          const color = colorOf(group.id);
          return (
            <View
              key={group.id}
              role="rowgroup"
              onMouseEnter={() => onHover(group.id)}
              style={{ borderBottom: `1px solid ${theme.tableBorder}` }}
            >
              <View
                role="row"
                // The whole row opens and closes it; the button in it is for
                // the keyboard and screen readers
                onClick={event => {
                  if (!isOnButton(event.target)) {
                    onToggle(group.id);
                  }
                }}
                style={{
                  ...rowStyle,
                  cursor: 'pointer',
                  ...(highlightedId === group.id && rowHoverStyle),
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
                      padding: '2px 0',
                      minWidth: 0,
                      textAlign: 'left',
                      backgroundColor: 'transparent',
                      color: theme.tableText,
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
                    <ColorSwatch color={color} size={10} />
                    <Text
                      style={{
                        ...ellipsis,
                        fontWeight: 500,
                        flexShrink: 1,
                      }}
                    >
                      {group.name}
                    </Text>
                    <Text
                      style={{
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                        fontSize: 12,
                        color: theme.pageTextLight,
                      }}
                    >
                      {group.children.length}{' '}
                      {group.children.length === 1 ? childNoun : childNouns}
                    </Text>
                  </Button>
                </View>
                {cells(group, {
                  color,
                  link: linkOf(group.id, null),
                })}
              </View>

              {isOpen &&
                group.children.map(child => (
                  <View
                    key={child.id}
                    role="row"
                    style={{
                      ...rowStyle,
                      fontSize: 12,
                    }}
                  >
                    <Text
                      role="rowheader"
                      style={{
                        ...ellipsis,
                        paddingLeft: NAME_INDENT,
                        color: theme.pageTextLight,
                      }}
                    >
                      {child.name}
                    </Text>
                    {cells(child, {
                      color,
                      isChild: true,
                      link: linkOf(group.id, child.id),
                    })}
                  </View>
                ))}
            </View>
          );
        })}

        {more && (
          <View
            role="row"
            data-testid="spending-more"
            onMouseEnter={() => onHover(more.id)}
            onClick={event => {
              if (!isOnButton(event.target)) {
                onShowMore();
              }
            }}
            style={{
              cursor: 'pointer',
              ...rowStyle,
              borderBottom: `1px solid ${theme.tableBorder}`,
              ...(highlightedId === more.id && rowHoverStyle),
            }}
          >
            <View
              role="rowheader"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                minWidth: 0,
                paddingLeft: CHEVRON_SIZE + 8,
              }}
            >
              <ColorSwatch color={theme.reportsGray} size={10} />
              <Text style={{ ...ellipsis, color: theme.pageTextLight }}>
                {more.name}
              </Text>
              <Button
                variant="bare"
                onPress={onShowMore}
                style={{
                  flexShrink: 0,
                  fontSize: 12,
                  padding: '2px 6px',
                  color: theme.pageTextLink,
                }}
              >
                Show {nextCount} more
              </Button>
            </View>
            {cells(more, { color: theme.reportsGray })}
          </View>
        )}

        <View
          role="row"
          data-testid="spending-total"
          style={{
            ...rowStyle,
            paddingTop: 8,
            fontWeight: 600,
            ':hover': undefined,
          }}
        >
          <Text role="rowheader" style={{ paddingLeft: NAME_INDENT }}>
            Total
          </Text>
          <FinancialText
            role="cell"
            style={{
              textAlign: 'right',
              fontSize: 12,
              fontWeight: 400,
              color: theme.pageTextLight,
            }}
          >
            {total > 0 ? '100%' : ''}
          </FinancialText>
          <FinancialText role="cell" style={{ textAlign: 'right' }}>
            {format(total, 'financial')}
          </FinancialText>
        </View>
      </View>
    </View>
  );
}

/** Whether a click landed on a button, which handles it itself */
function isOnButton(target: EventTarget) {
  return target instanceof Element && target.closest('button') != null;
}

const rowHoverStyle: CSSProperties = {
  backgroundColor: theme.tableRowBackgroundHover,
};

const rowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: COLUMNS,
  columnGap: 16,
  alignItems: 'center',
  padding: '3px 8px',
  ':hover': rowHoverStyle,
};

const ellipsis: CSSProperties = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};
