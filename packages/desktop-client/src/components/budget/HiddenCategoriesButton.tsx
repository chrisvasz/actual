import React from 'react';

import { Button } from '@actual-app/components/button';
import { SvgViewHide } from '@actual-app/components/icons/v2';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';

import { useLocalPref } from '#hooks/useLocalPref';

type HiddenCategoriesButtonProps = {
  count: number;
};

// Marks a group row whose hidden categories are left out of the budget, and
// turns on "Show hidden categories" when pressed.
export function HiddenCategoriesButton({ count }: HiddenCategoriesButtonProps) {
  const [, setShowHiddenCategories] = useLocalPref(
    'budget.showHiddenCategories',
  );
  const label =
    count === 1 ? '1 hidden category' : `${count} hidden categories`;

  return (
    <Tooltip content={label} placement="top" triggerProps={{ delay: 0 }}>
      <Button
        variant="bare"
        aria-label={`${label}. Show hidden categories`}
        style={{
          flexShrink: 0,
          gap: 3,
          padding: '2px 4px',
          color: theme.pageTextSubdued,
          fontSize: 11,
        }}
        onPress={() => setShowHiddenCategories(true)}
      >
        <SvgViewHide style={{ width: 11, height: 11, flexShrink: 0 }} />
        {count}
      </Button>
    </Tooltip>
  );
}
