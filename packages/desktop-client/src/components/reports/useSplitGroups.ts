import { useCategories } from '#hooks/useCategories';
import { useLocalPref } from '#hooks/useLocalPref';

import { guessSplitGroups } from './incomeSplit';

type SplitGroups = {
  /** Expense groups that count as giving */
  givingGroups: ReadonlySet<string>;
  /**
   * Expense groups that move money into savings or investments. Income split
   * counts them as saving, and Runway and financial independence leave them
   * out of spending, so the same money is never both.
   */
  savingGroups: ReadonlySet<string>;
  setGiving: (ids: string[]) => void;
  setSaving: (ids: string[]) => void;
};

/**
 * The expense groups picked as giving and as saving on the Income split
 * report, or guessed from their names until they're picked. A group is never
 * both: giving wins.
 */
export function useSplitGroups(): SplitGroups {
  const { grouped: categoryGroups } = useCategories();
  const [storedGiving, setGiving] = useLocalPref('reports.split.givingGroups');
  const [storedSaving, setSaving] = useLocalPref('reports.split.savingGroups');

  const guess = guessSplitGroups(categoryGroups);
  const givingGroups = new Set(
    Array.isArray(storedGiving) ? storedGiving : guess.giving,
  );
  const savingGroups = new Set(
    (Array.isArray(storedSaving) ? storedSaving : guess.saving).filter(
      id => !givingGroups.has(id),
    ),
  );
  return { givingGroups, savingGroups, setGiving, setSaving };
}
