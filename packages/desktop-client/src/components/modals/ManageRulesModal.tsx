// @ts-strict-ignore
import React from 'react';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { ManageRules } from '#components/ManageRules';

type ManageRulesModalProps = {
  payeeId?: string;
};

export function ManageRulesModal({ payeeId }: ManageRulesModalProps) {
  return (
    <Modal name="manage-rules">
      {({ state }) => (
        <>
          <ModalHeader
            title="Rules"
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <ManageRules isModal payeeId={payeeId} />
        </>
      )}
    </Modal>
  );
}
