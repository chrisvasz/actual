import { useLocalPref } from '#hooks/useLocalPref';

// Whether the sidebar's Closed accounts list is unfolded. It is the only
// part of the account tree that folds; it starts folded.
export function useClosedAccountsOpen(): [boolean, () => void] {
  const [openState = {}, setOpenState] = useLocalPref(
    'sidebar.accountsOpenState',
  );
  const isOpen = openState.closed ?? false;
  return [isOpen, () => setOpenState({ ...openState, closed: !isOpen })];
}
