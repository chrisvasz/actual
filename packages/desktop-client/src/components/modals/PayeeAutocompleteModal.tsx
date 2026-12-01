import React from 'react';

import { theme } from '@actual-app/components/theme';

import { PayeeAutocomplete } from '#components/autocomplete/PayeeAutocomplete';
import { Modal } from '#components/common/Modal';
import { useAccounts } from '#hooks/useAccounts';
import { useNavigate } from '#hooks/useNavigate';
import { usePayees } from '#hooks/usePayees';
import type { Modal as ModalType } from '#modals/modalsSlice';

type PayeeAutocompleteModalProps = Extract<
  ModalType,
  { name: 'payee-autocomplete' }
>['options'];

export function PayeeAutocompleteModal({
  onSelect,
  importedPayee,
  onClose,
}: PayeeAutocompleteModalProps) {
  const payees = usePayees();
  const accounts = useAccounts();
  const navigate = useNavigate();

  const defaultAutocompleteProps = {
    containerProps: { style: { height: 275 } },
  };

  const onManagePayees = () => navigate('/payees');

  return (
    <Modal
      name="payee-autocomplete"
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
        <PayeeAutocomplete
          payees={payees}
          accounts={accounts}
          focused
          embedded
          closeOnBlur={false}
          onClose={() => state.close()}
          onManagePayees={onManagePayees}
          showManagePayees
          showMakeTransfer
          importedPayee={importedPayee}
          {...defaultAutocompleteProps}
          onSelect={onSelect}
          value={null}
        />
      )}
    </Modal>
  );
}
