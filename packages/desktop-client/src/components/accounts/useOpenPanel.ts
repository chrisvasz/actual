import type { AccountPanel } from '@actual-app/core/types/prefs';

import { useLocalPref } from '#hooks/useLocalPref';

/**
 * Which panel under an account's name and balances is open, if any, and a
 * way to open or close one. Each account remembers its own, and at most one
 * is open at a time.
 */
export function useOpenPanel(accountId: string) {
  const [openPanels, setOpenPanels] = useLocalPref('accounts.openPanels');
  const openPanel = openPanels?.[accountId] ?? null;

  function setOpenPanel(panel: AccountPanel | null) {
    const { [accountId]: _, ...rest } = openPanels ?? {};
    setOpenPanels(panel ? { ...rest, [accountId]: panel } : rest);
  }

  return [openPanel, setOpenPanel] as const;
}
