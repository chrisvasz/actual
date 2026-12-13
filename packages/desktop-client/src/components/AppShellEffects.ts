import { sync } from '#app/appSlice';
import { useHotkeys } from '#hooks/useHotkeys';
import { useUserData } from '#hooks/useUserData';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

/**
 * App-wide behaviour that used to live in the titlebar: the sync and
 * keyboard-shortcut hotkeys and keeping the signed-in user's data fresh.
 * Renders nothing.
 */
export function AppShellEffects() {
  const dispatch = useDispatch();

  useUserData();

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
