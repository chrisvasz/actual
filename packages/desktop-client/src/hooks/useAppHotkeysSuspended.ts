import { useEffect } from 'react';
import { useHotkeysContext } from 'react-hotkeys-hook';

// How many dialogs currently hold the page's shortcuts off. Dialogs can
// stack, so the page's shortcuts come back only once the last one closes.
let suspendCount = 0;

/**
 * Turns off the page's shortcuts (the `app` hotkey scope) while the calling
 * dialog is open and turns on the dialog's own `scope` instead, so keys
 * pressed in a dialog never act on the page behind it.
 */
export function useAppHotkeysSuspended(scope: string, isOpen = true) {
  const { enableScope, disableScope } = useHotkeysContext();

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    suspendCount += 1;
    disableScope('app');
    enableScope(scope);

    return () => {
      suspendCount -= 1;
      disableScope(scope);
      if (suspendCount === 0) {
        enableScope('app');
      }
    };
  }, [enableScope, disableScope, scope, isOpen]);
}
