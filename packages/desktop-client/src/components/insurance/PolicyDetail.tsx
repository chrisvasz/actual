import { Button } from '@actual-app/components/button';
import { SvgExternalLink } from '@actual-app/components/icons/v2';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { PolicyEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { Link } from '#components/common/Link';
import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { usePayeesById } from '#hooks/usePayees';

import {
  monthLabel,
  paysMonthly,
  POLICY_KIND_OPTIONS,
  termProgress,
  yearsLeft,
} from './policies';
import { PolicyField } from './PolicyField';
import { PremiumPayments } from './PremiumPayments';

type PolicyDetailProps = {
  policy: PolicyEntity;
  onEdit: () => void;
};

/** Everything about one policy: its terms, this year's premiums and notes */
export function PolicyDetail({ policy, onEdit }: PolicyDetailProps) {
  const format = useFormat();
  const payeesById = usePayeesById();
  const today = monthUtils.currentMonth();
  const monthly = paysMonthly(policy.kind);
  const kindLabel =
    POLICY_KIND_OPTIONS.find(([kind]) => kind === policy.kind)?.[1] ?? '';
  const payee = policy.payee ? payeesById.get(policy.payee) : null;
  const progress = termProgress(policy, today);

  return (
    <View
      style={{
        flex: '999 1 420px',
        minWidth: 0,
        backgroundColor: theme.tableBackground,
        border: `1px solid ${theme.tableBorder}`,
        borderRadius: 6,
        padding: '18px 22px',
        gap: 20,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 10,
        }}
      >
        <View style={{ minWidth: 0 }}>
          <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
            {kindLabel}
            {policy.insurer ? ` · ${policy.insurer}` : ''}
          </Text>
          <Text
            role="heading"
            aria-level={2}
            style={{ fontSize: 20, fontWeight: 600, marginTop: 2 }}
          >
            {policy.url ? (
              <Link
                variant="external"
                to={policy.url}
                linkColor="blue"
                className={css({
                  textDecoration: 'underline',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                })}
              >
                {policy.name}
                <SvgExternalLink
                  aria-label="Opens in a new tab"
                  style={{ width: 13, height: 13, flexShrink: 0 }}
                />
              </Link>
            ) : (
              policy.name
            )}
          </Text>
        </View>
        <Button onPress={onEdit}>Edit</Button>
      </View>

      <View
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          gap: '16px 20px',
        }}
      >
        <PolicyField
          label={
            policy.kind === 'life'
              ? 'Death benefit'
              : monthly
                ? 'Monthly benefit'
                : 'Coverage'
          }
          large
        >
          {policy.coverage != null ? (
            <FinancialText>
              {format(policy.coverage, 'financial-no-decimals')}
              {monthly && <Text style={unitStyle}> / month</Text>}
            </FinancialText>
          ) : null}
        </PolicyField>
        <PolicyField label="Premium" large>
          {policy.premium != null ? (
            <FinancialText>
              {format(policy.premium, 'financial')}
              <Text style={unitStyle}> / {policy.premium_period}</Text>
            </FinancialText>
          ) : null}
        </PolicyField>
        <PolicyField label="Paid to">{payee?.name}</PolicyField>
        <PolicyField label="Policy number">{policy.policy_number}</PolicyField>
        <PolicyField label="Insured">{policy.insured}</PolicyField>
        <PolicyField label="Beneficiary">{policy.beneficiary}</PolicyField>
      </View>

      {(policy.term_start || policy.term_end) && (
        <View style={{ gap: 6 }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 13,
              color: theme.pageTextLight,
            }}
          >
            <Text>
              {policy.term_start
                ? `Started ${monthLabel(policy.term_start)}`
                : ''}
            </Text>
            <Text>
              {policy.term_end
                ? `Ends ${monthLabel(policy.term_end)} · ${yearsLeftLabel(
                    yearsLeft(policy.term_end, today),
                  )}`
                : 'No set end'}
            </Text>
          </View>
          {progress != null && (
            <View
              role="meter"
              aria-label="Term elapsed"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              style={{
                height: 8,
                borderRadius: 4,
                backgroundColor: theme.tableBorder,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: `${progress * 100}%`,
                  height: '100%',
                  backgroundColor: theme.buttonPrimaryBackground,
                }}
              />
            </View>
          )}
        </View>
      )}

      <PremiumPayments policy={policy} />

      {policy.notes && (
        <View style={{ gap: 6 }}>
          <Text role="heading" aria-level={3} style={{ fontWeight: 600 }}>
            Notes
          </Text>
          <Text style={{ whiteSpace: 'pre-wrap' }}>{policy.notes}</Text>
        </View>
      )}
    </View>
  );
}

const unitStyle = {
  fontSize: 13,
  fontWeight: 400,
  color: theme.pageTextLight,
};

function yearsLeftLabel(years: number): string {
  if (years === 0) {
    return 'under a year left';
  }
  return years === 1 ? '1 year left' : `${years} years left`;
}
