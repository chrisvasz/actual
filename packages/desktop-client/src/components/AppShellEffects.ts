import { useEffect } from 'react';

import { sync } from '#app/appSlice';
import { rememberTabBudget } from '#budgetfiles/tabBudget';
import { useDocumentTitle } from '#hooks/useDocumentTitle';
import { useHotkeys } from '#hooks/useHotkeys';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useUserData } from '#hooks/useUserData';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

/**
 * App-wide behaviour that used to live in the titlebar: the sync and
 * keyboard-shortcut hotkeys, keeping the signed-in user's data fresh, and
 * the browser tab's title. Renders nothing.
 */
export function AppShellEffects() {
  const dispatch = useDispatch();

  useUserData();
  useDocumentTitle();

  // So reloading this tab reopens this budget
  const [budgetId] = useMetadataPref('id');
  useEffect(() => {
    if (budgetId) {
      rememberTabBudget(budgetId);
    }
  }, [budgetId]);

  // Global so it still syncs (rather than opening the browser's "Save page"
  // dialog) while a dialog is open
  useHotkeys(
    'ctrl+s, cmd+s, meta+s',
    () => void dispatch(sync()),
    { enableOnFormTags: true, preventDefault: true, isGlobal: true },
    [dispatch],
  );

  useHotkeys(
    '?',
    () => dispatch(pushModal({ modal: { name: 'keyboard-shortcuts' } })),
    // Typing "?" needs Shift on most layouts, which the hotkey doesn't name.
    { ignoreModifiers: true },
    [dispatch],
  );

  return null;
}
