import type { DependencyList } from 'react';
import type { HotkeyCallback, Options } from 'react-hotkeys-hook';
// oxlint-disable-next-line eslint/no-restricted-imports
import { useHotkeys as useHotkeysLib } from 'react-hotkeys-hook';

const MODIFIERS = new Set([
  'shift',
  'alt',
  'meta',
  'mod',
  'ctrl',
  'control',
  'cmd',
]);

type HotkeyOptions = Options & {
  /** Keep the hotkey working while a dialog is open. */
  isGlobal?: boolean;
};

/**
 * `useHotkeys` that matches the character a key types rather than its
 * physical position, so shortcuts follow the user's keyboard layout (Dvorak,
 * Colemak, AZERTY, …).
 *
 * react-hotkeys-hook matches `event.code` by default. Its `useKey` option
 * adds `event.key` matching but keeps the `event.code` fallback, so on Dvorak
 * the key typing "l" would fire both the "l" and the "p" hotkeys. For
 * single-character hotkeys we drop events whose typed character doesn't match.
 */
export function useHotkeys(
  keys: string,
  callback: HotkeyCallback,
  options?: HotkeyOptions,
  dependencies?: DependencyList,
) {
  const characters = getHotkeyCharacters(keys, options);
  const { isGlobal = false, ...libOptions } = options ?? {};

  return useHotkeysLib(
    keys,
    callback,
    {
      // Hotkeys belong to the page (the `app` scope) unless they say
      // otherwise, so an open dialog turns them off
      // (see useAppHotkeysSuspended). Global hotkeys name no scope, which
      // keeps them on everywhere.
      scopes: isGlobal ? undefined : ['app'],
      ...libOptions,
      useKey: true,
      ignoreEventWhen: event =>
        (characters !== null && !characters.has(event.key.toLowerCase())) ||
        (options?.ignoreEventWhen?.(event) ?? false),
    },
    dependencies,
  );
}

/**
 * The characters a hotkey string is bound to, or `null` when any of its
 * combinations ends in a named key (arrows, Enter, …) whose `event.key` isn't
 * a single character.
 */
function getHotkeyCharacters(keys: string, options?: Options) {
  const characters = new Set<string>();
  for (const combination of keys.split(options?.delimiter ?? ',')) {
    const parts = combination
      .trim()
      .toLowerCase()
      .split(options?.splitKey ?? '+')
      .filter(part => !MODIFIERS.has(part));
    if (parts.length !== 1 || parts[0].length !== 1) {
      return null;
    }
    characters.add(parts[0]);
  }
  return characters;
}
