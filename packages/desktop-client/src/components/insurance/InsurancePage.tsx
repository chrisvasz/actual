import { useState } from 'react';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { PolicyEntity } from '@actual-app/core/types/models';

import { Page } from '#components/Page';
import { usePolicies } from '#hooks/usePolicies';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { PolicyDetail } from './PolicyDetail';
import { PolicyList } from './PolicyList';

/**
 * Insurance policies, like term life and long-term disability: a list
 * grouped by kind beside the picked policy's details. Policies aren't
 * accounts, so none of this reaches net worth or account totals.
 */
export function InsurancePage() {
  const policies = usePolicies();
  const dispatch = useDispatch();
  const [selectedId, setSelectedId] = useState<PolicyEntity['id'] | null>(null);
  const selected =
    policies.find(policy => policy.id === selectedId) ?? policies[0] ?? null;

  const openEditor = (policyId: PolicyEntity['id'] | null) =>
    dispatch(
      pushModal({
        modal: {
          name: 'edit-policy',
          options: { policyId, onSaved: setSelectedId },
        },
      }),
    );

  return (
    <Page header="Insurance">
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'flex-end',
          marginBottom: 15,
        }}
      >
        <Button variant="primary" onPress={() => openEditor(null)}>
          Add policy
        </Button>
      </View>

      {policies.length === 0 ? (
        <View
          style={{
            backgroundColor: theme.tableBackground,
            border: `1px solid ${theme.tableBorder}`,
            borderRadius: 6,
            padding: 30,
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Text style={{ fontWeight: 600 }}>No policies yet</Text>
          <Text style={{ color: theme.pageTextLight, textAlign: 'center' }}>
            Add your life, disability, identity theft and other insurance to
            keep their coverage, premiums and terms in one place. They don't
            count toward net worth.
          </Text>
        </View>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            gap: 16,
          }}
        >
          <PolicyList
            policies={policies}
            selectedId={selected?.id ?? null}
            onSelect={setSelectedId}
          />
          {selected && (
            <PolicyDetail
              policy={selected}
              onEdit={() => openEditor(selected.id)}
            />
          )}
        </View>
      )}
    </Page>
  );
}
