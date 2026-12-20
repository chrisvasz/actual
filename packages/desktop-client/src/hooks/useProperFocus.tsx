// @ts-strict-ignore
import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import type { ReactElement, RefObject } from 'react';

import { useSelector } from '#redux';

function getFocusedKey(el: HTMLElement): string | null {
  let node: HTMLElement | ParentNode = el;
  // Search up to 10 parent nodes
  for (let i = 0; i < 10 && node; i++) {
    const key = 'dataset' in node ? node.dataset?.focusKey : undefined;
    if (key) {
      return key;
    }
    node = node.parentNode;
  }

  return null;
}

function findFocusTarget(view: HTMLElement): HTMLElement | null {
  const selector = 'input,button,div[tabindex]';
  return view.matches(selector)
    ? view
    : view.querySelector<HTMLElement>(selector);
}

function focusElement(
  el: HTMLElement,
  refocusContext: AvoidRefocusScrollContextValue,
): void {
  if (refocusContext) {
    const key = getFocusedKey(el);
    el.focus({ preventScroll: key && key === refocusContext.keyRef.current });
    refocusContext.onKeyChange(key);
  } else {
    el.focus();
  }

  if (el instanceof HTMLInputElement) {
    el.setSelectionRange(0, 10000);
  }
}

type AvoidRefocusScrollContextValue = {
  keyRef: RefObject<string>;
  onKeyChange: (key: string) => void;
};

const AvoidRefocusScrollContext =
  createContext<AvoidRefocusScrollContextValue>(null);

type AvoidRefocusScrollProviderProps = {
  children: ReactElement;
};

export function AvoidRefocusScrollProvider({
  children,
}: AvoidRefocusScrollProviderProps) {
  const keyRef = useRef<string>(null);

  const value = useMemo<AvoidRefocusScrollContextValue>(
    () => ({
      keyRef,
      onKeyChange: key => {
        keyRef.current = key;
      },
    }),
    [keyRef],
  );

  return (
    <AvoidRefocusScrollContext.Provider value={value}>
      {children}
    </AvoidRefocusScrollContext.Provider>
  );
}

export function useProperFocus(
  ref: RefObject<HTMLElement | null>,
  shouldFocus = false,
): void {
  const context = useContext(AvoidRefocusScrollContext);
  const prevShouldFocus = useRef(null);
  const modalCount = useSelector(state => state.modals.modalStack.length);
  const prevModalCount = useRef(modalCount);

  useLayoutEffect(() => {
    const prev = prevShouldFocus.current;
    const view = ref.current;

    if (view && shouldFocus && (prev === null || prev === false)) {
      const focusEl = findFocusTarget(view);
      if (focusEl) {
        focusElement(focusEl, context);
      }
    }

    prevShouldFocus.current = shouldFocus;
  }, [context, ref, shouldFocus]);

  // A modal opened in the same render that moved focus here (e.g. the
  // reconciled-edit warning after Enter) records the previous, now-blurred
  // element as the one to restore, so focus lands on <body> when it closes.
  // Take focus back once the last modal is gone and nothing else has it.
  useLayoutEffect(() => {
    const prev = prevModalCount.current;
    prevModalCount.current = modalCount;

    if (!shouldFocus || modalCount !== 0 || prev === 0) {
      return;
    }

    // The dialog's DOM is removed after the modal leaves the stack, so
    // wait a frame for focus to settle before checking where it went.
    const frame = requestAnimationFrame(() => {
      const view = ref.current;
      const active = document.activeElement;
      if (view && (active == null || active === document.body)) {
        const focusEl = findFocusTarget(view);
        if (focusEl) {
          focusElement(focusEl, context);
        }
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [context, ref, shouldFocus, modalCount]);
}
