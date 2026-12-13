import React from 'react';

import { Button } from '@actual-app/components/button';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { CategoryAutocomplete } from '#components/autocomplete/CategoryAutocomplete';
import { Modal } from '#components/common/Modal';
import { SectionLabel } from '#components/forms';
import { SheetNameProvider } from '#hooks/useSheetName';

type CategoryAutocompleteModalProps = {
  categoryGroups?: CategoryGroupEntity[];
  onSelect: (categoryId: string | null, categoryName: string) => void;
  month?: string | undefined;
  showHiddenCategories?: boolean;
  showNoneOption?: boolean;
  closeOnSelect?: boolean;
  clearOnSelect?: boolean;
  onClose?: () => void;
};

export function CategoryAutocompleteModal({
  month,
  onSelect,
  categoryGroups,
  showHiddenCategories,
  showNoneOption,
  closeOnSelect,
  clearOnSelect,
  onClose,
}: CategoryAutocompleteModalProps) {
  const defaultAutocompleteProps = {
    containerProps: { style: { height: 275 } },
  };

  return (
    <Modal
      name="category-autocomplete"
      noAnimation
      onClose={onClose}
      containerProps={{
        style: {
          height: 275,
          backgroundColor: theme.menuAutoCompleteBackground,
        },
      }}
    >
      {({ state }) => (
        <View>
          <SectionLabel
            title="Category"
            style={{
              alignSelf: 'center',
              color: theme.menuAutoCompleteText,
              marginBottom: 10,
            }}
          />
          <View style={{ flex: 1 }}>
            <SheetNameProvider
              name={month ? monthUtils.sheetForMonth(month) : ''}
            >
              <CategoryAutocomplete
                focused
                embedded
                closeOnBlur={false}
                closeOnSelect={closeOnSelect}
                clearOnSelect={clearOnSelect}
                showSplitOption={false}
                onClose={() => state.close()}
                {...defaultAutocompleteProps}
                onSelect={onSelect}
                categoryGroups={categoryGroups}
                showHiddenCategories={showHiddenCategories}
                value={null}
              />
            </SheetNameProvider>
          </View>
          {showNoneOption && (
            <View style={{ flexShrink: 0, padding: 5 }}>
              <Button
                variant="menu"
                onPress={() => {
                  onSelect(null, '');
                  state.close();
                }}
              >
                Uncategorized
              </Button>
            </View>
          )}
        </View>
      )}
    </Modal>
  );
}
