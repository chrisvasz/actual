import { send } from '@actual-app/core/platform/client/connection';
import type { PolicyEntity, PolicyFields } from '@actual-app/core/types/models';

import { useReportErrors } from '#hooks/useReportErrors';

// The policies live read picks up each change once it's applied, so these
// only send it

export function useSavePolicy() {
  return useReportErrors(
    'There was an error saving the policy. Please try again.',
    async (
      save:
        | { create: PolicyFields }
        | { id: PolicyEntity['id']; fields: Partial<PolicyFields> },
    ): Promise<PolicyEntity['id']> => {
      if ('create' in save) {
        return send('policy-create', save.create);
      }
      // Only the edited fields, so other devices' edits to the rest stand
      if (Object.keys(save.fields).length > 0) {
        await send('policy-update', { id: save.id, ...save.fields });
      }
      return save.id;
    },
  );
}

export function useDeletePolicy() {
  return useReportErrors(
    'There was an error deleting the policy. Please try again.',
    async (id: PolicyEntity['id']) => {
      await send('policy-delete', { id });
    },
  );
}
