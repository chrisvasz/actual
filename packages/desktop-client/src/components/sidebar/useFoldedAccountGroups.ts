import { useLocalPref } from '#hooks/useLocalPref';

import type { SidebarTreeKey } from './treeKeys';

// Which account groups the sidebar shows folded. Groups start unfolded; a
// folded group is stored as `false` under its tree key, next to the Closed
// list's `closed` entry.
export function useFoldedAccountGroups(): [
  (key: SidebarTreeKey) => boolean,
  (changes: ReadonlyMap<SidebarTreeKey, boolean>) => void,
] {
  const [openState = {}, setOpenState] = useLocalPref(
    'sidebar.accountsOpenState',
  );
  const isFolded = (key: SidebarTreeKey) => openState[key] === false;
  const setFolded = (changes: ReadonlyMap<SidebarTreeKey, boolean>) => {
    const next = { ...openState };
    for (const [key, isNowFolded] of changes) {
      if (isNowFolded) {
        next[key] = false;
      } else {
        delete next[key];
      }
    }
    setOpenState(next);
  };
  return [isFolded, setFolded];
}
