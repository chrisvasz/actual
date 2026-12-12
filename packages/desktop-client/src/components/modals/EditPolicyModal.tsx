import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { Input } from '@actual-app/components/input';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type {
  PolicyEntity,
  PolicyKind,
  PremiumPeriod,
} from '@actual-app/core/types/models';

import { PayeeAutocomplete } from '#components/autocomplete/PayeeAutocomplete';
import {
  Modal,
  ModalButtons,
  ModalCloseButton,
  ModalHeader,
  ModalTitle,
} from '#components/common/Modal';
import {
  useDeletePolicy,
  useSavePolicy,
} from '#components/insurance/mutations';
import {
  changedPolicyFields,
  parseMonth,
  paysMonthly,
  POLICY_KIND_OPTIONS,
} from '#components/insurance/policies';
import { ReportField } from '#components/reports/ReportField';
import { AmountInput } from '#components/util/AmountInput';
import { useFormat } from '#hooks/useFormat';
import { usePolicies } from '#hooks/usePolicies';

const PERIOD_OPTIONS: Array<readonly [PremiumPeriod, string]> = [
  ['month', 'Each month'],
  ['year', 'Each year'],
];

// A web address with or without its scheme, like insurer.com/my-policy
const WEB_ADDRESS = /^(https?:\/\/)?[^\s/:]+\.[^\s]+$/i;

const ROW_STYLE = { flexDirection: 'row', flexWrap: 'wrap', gap: 12 } as const;

type EditPolicyModalProps = {
  /** The policy to edit, or null to add one */
  policyId: PolicyEntity['id'] | null;
  /** Called with the policy's id once it's saved */
  onSaved?: (id: PolicyEntity['id']) => void;
};

/** Adds an insurance policy, or edits or deletes one */
export function EditPolicyModal({ policyId, onSaved }: EditPolicyModalProps) {
  const policy = usePolicies().find(({ id }) => id === policyId) ?? null;
  const savePolicy = useSavePolicy();
  const deletePolicy = useDeletePolicy();
  const format = useFormat();

  const [name, setName] = useState(policy?.name ?? '');
  const [kind, setKind] = useState<PolicyKind>(policy?.kind ?? 'life');
  const [insurer, setInsurer] = useState(policy?.insurer ?? '');
  const [policyNumber, setPolicyNumber] = useState(policy?.policy_number ?? '');
  const [url, setUrl] = useState(policy?.url ?? '');
  const [insured, setInsured] = useState(policy?.insured ?? '');
  const [beneficiary, setBeneficiary] = useState(policy?.beneficiary ?? '');
  const [coverage, setCoverage] = useState(policy?.coverage ?? 0);
  const [premium, setPremium] = useState(policy?.premium ?? 0);
  const [period, setPeriod] = useState<PremiumPeriod>(
    policy?.premium_period ?? 'month',
  );
  const [payee, setPayee] = useState(policy?.payee ?? null);
  const [termStart, setTermStart] = useState(policy?.term_start ?? '');
  const [termEnd, setTermEnd] = useState(policy?.term_end ?? '');
  const [notes, setNotes] = useState(policy?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  // What's typed in the amount inputs, kept apart from their values: feeding
  // each keystroke back into an amount input reformats it while typing
  const typedCoverage = useRef<number | null>(null);
  const typedPremium = useRef<number | null>(null);

  const typedAmount = (value: string) =>
    Math.abs(format.fromEdit(value, 0) ?? 0);

  return (
    <Modal name="edit-policy" containerProps={{ style: { width: 560 } }}>
      {({ state }) => {
        const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          if (name.trim() === '') {
            setError('Give the policy a name.');
            return;
          }
          if (url.trim() !== '' && !WEB_ADDRESS.test(url.trim())) {
            setError('Write the website like insurer.com/my-policy.');
            return;
          }
          const start = parseMonth(termStart);
          const end = parseMonth(termEnd);
          if (start === undefined || end === undefined) {
            setError('Write term months like 2041-03.');
            return;
          }
          const fields = {
            name,
            kind,
            insurer,
            policy_number: policyNumber,
            url,
            insured,
            beneficiary,
            coverage: typedCoverage.current ?? coverage,
            premium: typedPremium.current ?? premium,
            premium_period: period,
            payee,
            term_start: start,
            term_end: end,
            notes,
          };
          const id = await savePolicy(
            policy
              ? { id: policy.id, fields: changedPolicyFields(policy, fields) }
              : { create: fields },
          );
          if (id) {
            onSaved?.(id);
            state.close();
          }
        };

        const onDelete = async () => {
          if (policy) {
            await deletePolicy(policy.id);
            state.close();
          }
        };

        return (
          <>
            <ModalHeader
              title={
                <ModalTitle
                  title={policy ? `Edit ${policy.name}` : 'Add policy'}
                  shrinkOnOverflow
                />
              }
              rightContent={<ModalCloseButton onPress={() => state.close()} />}
            />
            <Form
              onSubmit={onSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <View style={ROW_STYLE}>
                <ReportField label="Name" htmlFor="policy-name">
                  <InitialFocus>
                    <Input
                      id="policy-name"
                      value={name}
                      placeholder="20-year term"
                      onChangeValue={setName}
                      style={{ width: 260 }}
                    />
                  </InitialFocus>
                </ReportField>
                <ReportField label="Kind" htmlFor="policy-kind">
                  <Select
                    id="policy-kind"
                    value={kind}
                    options={POLICY_KIND_OPTIONS}
                    onChange={setKind}
                    style={{ minWidth: 130 }}
                  />
                </ReportField>
              </View>

              <View style={ROW_STYLE}>
                <ReportField
                  label={paysMonthly(kind) ? 'Monthly benefit' : 'Coverage'}
                  htmlFor="policy-coverage"
                >
                  <AmountInput
                    id="policy-coverage"
                    value={coverage}
                    sign="+"
                    hideSign
                    onChangeValue={value => {
                      typedCoverage.current = typedAmount(value);
                    }}
                    onUpdate={amount => {
                      typedCoverage.current = null;
                      setCoverage(Math.abs(amount));
                    }}
                    style={{ width: 150 }}
                  />
                </ReportField>
                <ReportField label="Premium" htmlFor="policy-premium">
                  <AmountInput
                    id="policy-premium"
                    value={premium}
                    sign="+"
                    hideSign
                    onChangeValue={value => {
                      typedPremium.current = typedAmount(value);
                    }}
                    onUpdate={amount => {
                      typedPremium.current = null;
                      setPremium(Math.abs(amount));
                    }}
                    style={{ width: 120 }}
                  />
                </ReportField>
                <ReportField label="Paid" htmlFor="policy-period">
                  <Select
                    id="policy-period"
                    value={period}
                    options={PERIOD_OPTIONS}
                    onChange={setPeriod}
                    style={{ minWidth: 120 }}
                  />
                </ReportField>
              </View>

              <View style={ROW_STYLE}>
                <ReportField label="Insurer" htmlFor="policy-insurer">
                  <Input
                    id="policy-insurer"
                    value={insurer}
                    onChangeValue={setInsurer}
                    style={{ width: 240 }}
                  />
                </ReportField>
                <ReportField label="Premiums paid to" htmlFor="policy-payee">
                  <View style={{ width: 240 }}>
                    <PayeeAutocomplete
                      value={payee}
                      showMakeTransfer={false}
                      openOnFocus
                      onSelect={id => setPayee(id || null)}
                      inputProps={{
                        id: 'policy-payee',
                        placeholder: 'None',
                      }}
                    />
                  </View>
                </ReportField>
              </View>
              <View style={ROW_STYLE}>
                <ReportField label="Policy number" htmlFor="policy-number">
                  <Input
                    id="policy-number"
                    value={policyNumber}
                    onChangeValue={setPolicyNumber}
                    style={{ width: 240 }}
                  />
                </ReportField>
                <ReportField label="Website" htmlFor="policy-url">
                  <Input
                    id="policy-url"
                    inputMode="url"
                    value={url}
                    placeholder="insurer.com/my-policy"
                    onChangeValue={setUrl}
                    style={{ width: 240 }}
                  />
                </ReportField>
              </View>
              <View style={ROW_STYLE}>
                <ReportField label="Insured" htmlFor="policy-insured">
                  <Input
                    id="policy-insured"
                    value={insured}
                    onChangeValue={setInsured}
                    style={{ width: 240 }}
                  />
                </ReportField>
                <ReportField label="Beneficiary" htmlFor="policy-beneficiary">
                  <Input
                    id="policy-beneficiary"
                    value={beneficiary}
                    onChangeValue={setBeneficiary}
                    style={{ width: 240 }}
                  />
                </ReportField>
              </View>
              <View style={ROW_STYLE}>
                <ReportField label="Term start" htmlFor="policy-term-start">
                  <Input
                    id="policy-term-start"
                    value={termStart}
                    placeholder="2021-03"
                    onChangeValue={setTermStart}
                    style={{ width: 240 }}
                  />
                </ReportField>
                <ReportField label="Term end" htmlFor="policy-term-end">
                  <Input
                    id="policy-term-end"
                    value={termEnd}
                    placeholder="2041-03"
                    onChangeValue={setTermEnd}
                    style={{ width: 240 }}
                  />
                </ReportField>
              </View>

              <ReportField label="Notes" htmlFor="policy-notes">
                <textarea
                  id="policy-notes"
                  value={notes}
                  rows={3}
                  onChange={event => setNotes(event.target.value)}
                  style={{
                    font: 'inherit',
                    fontSize: 13,
                    color: theme.formInputText,
                    backgroundColor: theme.formInputBackground,
                    border: `1px solid ${theme.formInputBorder}`,
                    borderRadius: 4,
                    padding: 5,
                    resize: 'vertical',
                  }}
                />
              </ReportField>

              {error && (
                <Text role="alert" style={{ color: theme.errorText }}>
                  {error}
                </Text>
              )}

              <ModalButtons
                leftContent={
                  policy && <Button onPress={onDelete}>Delete policy</Button>
                }
              >
                <Button onPress={() => state.close()}>Cancel</Button>
                <Button
                  type="submit"
                  variant="primary"
                  style={{ marginLeft: 10 }}
                >
                  Save
                </Button>
              </ModalButtons>
            </Form>
          </>
        );
      }}
    </Modal>
  );
}
