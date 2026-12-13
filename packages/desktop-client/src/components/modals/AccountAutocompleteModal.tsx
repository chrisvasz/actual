import React from 'react';

import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';

import { AccountAutocomplete } from '#components/autocomplete/AccountAutocomplete';
import { Modal } from '#components/common/Modal';
import { SectionLabel } from '#components/forms';

type AccountAutocompleteModalProps = {
  onSelect: (accountId: string, accountName: string) => void;
  includeClosedAccounts?: boolean;
  hiddenAccounts?: AccountEntity['id'][];
  onClose?: () => void;
};

export function AccountAutocompleteModal({
  onSelect,
  includeClosedAccounts,
  hiddenAccounts,
  onClose,
}: AccountAutocompleteModalProps) {
  const defaultAutocompleteProps = {
    containerProps: { style: { height: 275 } },
  };

  return (
    <Modal
      name="account-autocomplete"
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
            title="Account"
            style={{
              alignSelf: 'center',
              color: theme.menuAutoCompleteText,
              marginBottom: 10,
            }}
          />
          <View style={{ flex: 1 }}>
            <AccountAutocomplete
              focused
              embedded
              closeOnBlur={false}
              onClose={() => state.close()}
              {...defaultAutocompleteProps}
              onSelect={onSelect}
              includeClosedAccounts={includeClosedAccounts}
              hiddenAccounts={hiddenAccounts}
              value={null}
            />
          </View>
        </View>
      )}
    </Modal>
  );
}
