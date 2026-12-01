import React, { memo, useRef, useState } from 'react';

import { Button } from '@actual-app/components/button';
import { SvgDotsHorizontalTriple } from '@actual-app/components/icons/v1';
import { Menu } from '@actual-app/components/menu';
import { Popover } from '@actual-app/components/popover';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { useLocalPref } from '#hooks/useLocalPref';

import { CategoryColumnResizeHandle } from './CategoryColumnResizeHandle';
import { CATEGORY_COLUMN_CLASS } from './categoryColumnStyles';
import { RenderMonths } from './RenderMonths';
import { TableFrame } from './TableFrame';

import { useBudgetComponents } from '.';

type BudgetTotalsProps = {
  toggleHiddenCategories: () => void;
  expandAllCategories: () => void;
  collapseAllCategories: () => void;
};

export const BudgetTotals = memo(function BudgetTotals({
  toggleHiddenCategories,
  expandAllCategories,
  collapseAllCategories,
}: BudgetTotalsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showHiddenCategories] = useLocalPref('budget.showHiddenCategories');
  const triggerRef = useRef(null);

  const { BudgetTotalsComponent: MonthComponent } = useBudgetComponents();

  return (
    <View
      data-testid="budget-totals"
      style={{
        backgroundColor: theme.budgetCurrentMonth, //use budget colors, not generic table colors
        flexDirection: 'row',
        flexShrink: 0,
        // Not below, where the rows continue the card
        boxShadow: styles.cardShadow,
        clipPath: 'inset(-5px -5px 0)',
        borderRadius: '4px 4px 0 0',
        borderBottom: '1px solid ' + theme.tableBorder,
        '& .hover-visible': {
          opacity: 0,
          transition: 'opacity .25s',
        },
        '&:hover .hover-visible': {
          opacity: 1,
        },
      }}
    >
      <View
        className={CATEGORY_COLUMN_CLASS}
        style={{
          color: theme.tableHeaderText,
          backgroundColor: theme.budgetCurrentMonth,
          justifyContent: 'center',
          // Line the header up with the category names below it.
          paddingLeft: 14,
          paddingRight: 5,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
      >
        <View style={{ flexGrow: '1' }}>Category</View>
        <Button
          ref={triggerRef}
          variant="bare"
          aria-label="Menu"
          onPress={() => setMenuOpen(true)}
          style={{ color: 'currentColor', padding: 3 }}
        >
          <SvgDotsHorizontalTriple
            width={15}
            height={15}
            style={{ color: theme.tableHeaderText }}
          />
        </Button>

        <Popover
          triggerRef={triggerRef}
          isOpen={menuOpen}
          onOpenChange={() => setMenuOpen(false)}
          style={{ width: 200 }}
        >
          <Menu
            onMenuSelect={type => {
              if (type === 'toggle-visibility') {
                toggleHiddenCategories();
              } else if (type === 'expandAllCategories') {
                expandAllCategories();
              } else if (type === 'collapseAllCategories') {
                collapseAllCategories();
              }
              setMenuOpen(false);
            }}
            items={[
              {
                name: 'toggle-visibility',
                text: showHiddenCategories
                  ? 'Hide hidden categories'
                  : 'Show hidden categories',
              },
              {
                name: 'expandAllCategories',
                text: 'Expand all',
              },
              {
                name: 'collapseAllCategories',
                text: 'Collapse all',
              },
            ]}
          />
        </Popover>
        <CategoryColumnResizeHandle />
      </View>
      <RenderMonths>
        <MonthComponent />
      </RenderMonths>
      {/* Positioned frames stop at the padding box; cover the bottom border too */}
      <TableFrame borderRadius="4px 4px 0 0" hasShadow bottom={1} />
    </View>
  );
});
