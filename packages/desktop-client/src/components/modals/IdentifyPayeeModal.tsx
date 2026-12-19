import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type { PayeeEntity } from '@actual-app/core/types/models';
import type { PayeeCandidate } from '@actual-app/core/types/server-handlers';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { LabeledCheckbox } from '#components/forms/LabeledCheckbox';
import { IdentifiedPayeeRow } from '#components/modals/IdentifiedPayeeRow';
import { usePayees } from '#hooks/usePayees';
import { findMatchingPayee, useCreatePayee } from '#payees';

type IdentifyPayeeModalProps = {
  importedPayee: string;
  /** Sets the transaction's payee to the picked candidate. */
  onSelect: (payeeId: PayeeEntity['id']) => void;
};

/**
 * Asks the sync server which businesses a bank's imported payee most likely
 * refers to. Only the imported text leaves the device; the candidates are
 * matched against the budget's payees here.
 */
export function IdentifyPayeeModal({
  importedPayee,
  onSelect,
}: IdentifyPayeeModalProps) {
  const [candidates, setCandidates] = useState<PayeeCandidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [shouldRemember, setShouldRemember] = useState(true);
  const [isChoosing, setIsChoosing] = useState(false);
  const payees = usePayees();
  const createPayee = useCreatePayee();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let isCurrent = true;
    setCandidates(null);
    setError(null);
    void send('identify-imported-payee', { importedPayee }).then(result => {
      if (!isCurrent) {
        return;
      }
      if ('error' in result) {
        setError(result.error);
      } else {
        setCandidates(result.data);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [importedPayee, attempt]);

  // Start on the most likely candidate, so Enter picks it.
  useEffect(() => {
    if (candidates) {
      candidateButtons()[0]?.focus();
    }
  }, [candidates]);

  function candidateButtons() {
    return Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('button') ?? [],
    );
  }

  function moveFocus(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) {
      return;
    }
    event.preventDefault();
    const buttons = candidateButtons();
    const current = buttons.findIndex(
      button => button === document.activeElement,
    );
    const next = (current + step + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  async function choose(candidate: PayeeCandidate, close: () => void) {
    // A second press while the first is saving would create the payee twice.
    if (isChoosing) {
      return;
    }
    setIsChoosing(true);
    try {
      const id =
        findMatchingPayee(candidate.name, payees)?.payee.id ??
        (await createPayee({ name: candidate.name }));
      // A payee that failed to save was reported as a notification
      if (id === undefined) {
        return;
      }
      if (shouldRemember) {
        await send('rule-add-payee-rename', {
          fromNames: [importedPayee],
          to: id,
        });
      }
      onSelect(id);
      close();
    } finally {
      setIsChoosing(false);
    }
  }

  return (
    <Modal name="identify-payee" containerProps={{ style: { width: 560 } }}>
      {({ state }) => (
        <>
          <ModalHeader
            title="Identify payee"
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View style={{ gap: 12, lineHeight: 1.4 }}>
            <View>
              <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
                Imported payee
              </Text>
              <Text style={{ overflowWrap: 'anywhere' }}>{importedPayee}</Text>
            </View>

            {error ? (
              <View style={{ gap: 8, alignItems: 'flex-start' }}>
                <Text style={{ color: theme.errorText }}>{error}</Text>
                <Button onPress={() => setAttempt(attempt + 1)}>
                  Try again
                </Button>
              </View>
            ) : !candidates ? (
              <Text style={{ color: theme.pageTextLight }}>
                Searching the web for likely payees. This can take up to a
                minute…
              </Text>
            ) : (
              <View style={{ gap: 8 }}>
                <View
                  ref={listRef}
                  role="list"
                  style={{ gap: 2 }}
                  onKeyDown={moveFocus}
                >
                  {candidates.map((candidate, index) => (
                    <IdentifiedPayeeRow
                      key={`${index}-${candidate.name}`}
                      candidate={candidate}
                      match={findMatchingPayee(candidate.name, payees)}
                      isBestMatch={index === 0 && candidates.length > 1}
                      onPress={() =>
                        void choose(candidate, () => state.close())
                      }
                    />
                  ))}
                </View>
                <LabeledCheckbox
                  id="identify-payee-remember"
                  checked={shouldRemember}
                  onChange={({ currentTarget: { checked } }) =>
                    setShouldRemember(checked)
                  }
                >
                  Always use the picked payee for this imported payee
                </LabeledCheckbox>
              </View>
            )}
          </View>
        </>
      )}
    </Modal>
  );
}
