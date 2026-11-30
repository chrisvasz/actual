import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { PolicyEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';

import { groupPolicies, monthLabel, paysMonthly } from './policies';

type PolicyListProps = {
  policies: readonly PolicyEntity[];
  selectedId: PolicyEntity['id'] | null;
  onSelect: (id: PolicyEntity['id']) => void;
};

/** Policies grouped by kind, each group headed by its coverage added up */
export function PolicyList({
  policies,
  selectedId,
  onSelect,
}: PolicyListProps) {
  const format = useFormat();
  const money = (amount: number, monthly: boolean) =>
    format(amount, 'financial-no-decimals') + (monthly ? '/mo' : '');

  return (
    <View
      role="list"
      aria-label="Policies"
      style={{
        flex: '1 1 280px',
        maxWidth: 340,
        backgroundColor: theme.tableBackground,
        border: `1px solid ${theme.tableBorder}`,
        borderRadius: 6,
        overflow: 'hidden',
      }}
    >
      {groupPolicies(policies).map(group => (
        <View key={group.kind}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              padding: '8px 14px',
              backgroundColor: theme.tableHeaderBackground,
              color: theme.tableHeaderText,
              fontSize: 12,
              fontWeight: 600,
              borderBottom: `1px solid ${theme.tableBorder}`,
            }}
          >
            <Text>{group.label}</Text>
            <FinancialText>
              {money(group.coverage, paysMonthly(group.kind))}
            </FinancialText>
          </View>
          {group.policies.map(policy => {
            const isSelected = policy.id === selectedId;
            return (
              <View role="listitem" key={policy.id}>
                <Button
                  variant="bare"
                  aria-current={isSelected ? 'true' : undefined}
                  onPress={() => onSelect(policy.id)}
                  style={{
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 8,
                    width: '100%',
                    borderRadius: 0,
                    padding: '10px 14px 10px 11px',
                    borderLeft: `3px solid ${isSelected ? theme.tableBorderSelected : 'transparent'}`,
                    borderBottom: `1px solid ${theme.tableBorder}`,
                    backgroundColor: isSelected
                      ? theme.tableRowBackgroundHighlight
                      : undefined,
                    textAlign: 'left',
                  }}
                >
                  <View style={{ minWidth: 0 }}>
                    <Text style={{ fontWeight: 500 }}>{policy.name}</Text>
                    <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
                      {policySummary(policy)}
                    </Text>
                  </View>
                  {policy.coverage != null && (
                    <FinancialText style={{ flexShrink: 0 }}>
                      {money(policy.coverage, paysMonthly(policy.kind))}
                    </FinancialText>
                  )}
                </Button>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function policySummary(policy: PolicyEntity): string {
  const parts = [
    policy.insured,
    policy.term_end ? `ends ${monthLabel(policy.term_end)}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : (policy.insurer ?? '');
}
