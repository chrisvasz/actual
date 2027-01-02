import { toWebUrl } from '@actual-app/core/shared/web-url';
import type { PayeeEntity } from '@actual-app/core/types/models';

import { ModalHeader, ModalTitle } from '#components/common/Modal';

import { SingleInputModal } from './SingleInputModal';

type EditPayeeLinkModalProps = {
  payee: PayeeEntity;
  /** Gets null when the link was cleared */
  onSave: (url: string | null) => void;
};

export function EditPayeeLinkModal({ payee, onSave }: EditPayeeLinkModalProps) {
  return (
    <SingleInputModal
      name="edit-payee-link"
      Header={props => (
        <ModalHeader
          {...props}
          title={
            <ModalTitle title={`Link for ${payee.name}`} shrinkOnOverflow />
          }
        />
      )}
      initialValue={payee.url ?? ''}
      inputLabel="Link"
      inputPlaceholder="amazon.com/your-orders"
      buttonText="Save"
      onValidate={value =>
        value.trim() === '' || toWebUrl(value)
          ? null
          : 'Write the link like amazon.com/your-orders.'
      }
      onSubmit={value => onSave(toWebUrl(value))}
    />
  );
}
