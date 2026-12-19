import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import type { PayeeEntity } from '@actual-app/core/types/models';

export type PayeeMatch = {
  payee: PayeeEntity;
  /** The names are the same once case, accents and punctuation are ignored. */
  isExact: boolean;
};

/**
 * Finds the budget's payee that a suggested name most likely refers to, on
 * the device, so the budget's payees never leave it. Names match when one
 * starts with the other's words: "Blue Bottle" matches "Blue Bottle Coffee",
 * but "Coffee" does not match "Blue Bottle Coffee", and a one-word name under
 * five letters only matches itself. Of several matches the
 * one sharing the most words wins. Transfer payees are never matched.
 */
export function findMatchingPayee(
  name: string,
  payees: PayeeEntity[],
): PayeeMatch | null {
  const nameWords = toWords(name);
  if (nameWords.length === 0) {
    return null;
  }

  let best: { payee: PayeeEntity; shared: number; isExact: boolean } | null =
    null;
  for (const payee of payees) {
    if (payee.transfer_acct) {
      continue;
    }
    const payeeWords = toWords(payee.name);
    const [shorter, longer] =
      payeeWords.length <= nameWords.length
        ? [payeeWords, nameWords]
        : [nameWords, payeeWords];
    if (
      shorter.length === 0 ||
      !shorter.every((word, index) => longer[index] === word)
    ) {
      continue;
    }
    const isExact = shorter.length === longer.length;
    // A short one-word name like "Gift" would match too much by accident.
    if (!isExact && shorter.length === 1 && shorter[0].length < 5) {
      continue;
    }
    const shared = shorter.length;
    if (
      !best ||
      (isExact && !best.isExact) ||
      (isExact === best.isExact && shared > best.shared)
    ) {
      best = { payee, shared, isExact };
    }
  }
  return best && { payee: best.payee, isExact: best.isExact };
}

function toWords(name: string) {
  return getNormalisedString(name)
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word !== '' && word !== 'the');
}
