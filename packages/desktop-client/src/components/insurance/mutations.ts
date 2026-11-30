import { send } from '@actual-app/core/platform/client/connection';
import type { PolicyEntity, PolicyFields } from '@actual-app/core/types/models';

import { useReportErrors } from '#hooks/useReportErrors';

// The policies live read picks up each change once it's applied, so these
// only send it

export function useSavePolicy() {
  return useReportErrors(
    'There was an error saving the policy. Please try again.',
    async ({
      id,
      fields,
    }: {
      id: PolicyEntity['id'] | null;
      fields: PolicyFields;
    }): Promise<PolicyEntity['id']> => {
      if (id) {
        await send('policy-update', { id, ...fields });
        return id;
      }
      return send('policy-create', fields);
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
