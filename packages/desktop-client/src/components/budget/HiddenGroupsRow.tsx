import React from 'react';

import { Button } from '@actual-app/components/button';
import { SvgViewHide } from '@actual-app/components/icons/v2';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { useLocalPref } from '#hooks/useLocalPref';

import { CATEGORY_COLUMN_CLASS } from './categoryColumnStyles';

type HiddenGroupsRowProps = {
  count: number;
};

// Sits under the expense groups when whole groups are hidden, since those
// leave no row of their own to mark.
export function HiddenGroupsRow({ count }: HiddenGroupsRowProps) {
  const [, setShowHiddenCategories] = useLocalPref(
    'budget.showHiddenCategories',
  );

  return (
    <View style={{ flexDirection: 'row' }}>
      <View
        className={CATEGORY_COLUMN_CLASS}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          height: 26,
          paddingLeft: 13,
          color: theme.pageTextSubdued,
          fontSize: 12,
          backgroundColor: theme.budgetCurrentMonth,
        }}
      >
        <SvgViewHide style={{ width: 11, height: 11, flexShrink: 0 }} />
        <span style={{ whiteSpace: 'nowrap' }}>
          {count === 1 ? '1 hidden group' : `${count} hidden groups`}
        </span>
        <span aria-hidden>·</span>
        <Button
          variant="bare"
          style={{
            padding: '2px 4px',
            color: theme.pageTextLink,
            fontSize: 12,
          }}
          onPress={() => setShowHiddenCategories(true)}
        >
          Show
        </Button>
      </View>
    </View>
  );
}
