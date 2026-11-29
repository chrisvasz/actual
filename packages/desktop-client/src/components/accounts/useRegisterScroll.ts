import { createContext, useContext } from 'react';

export type RegisterScrollState = {
  /** How far the collapsible part of the header has been scrolled away, px */
  hidden: number;
  /** Reports the collapsible part's full height, 0 when there is none */
  setCollapsibleHeight: (height: number) => void;
};

/** Outside the account page there's nothing to collapse */
function ignoreHeight() {
  return undefined;
}

export const RegisterScrollContext = createContext<RegisterScrollState>({
  hidden: 0,
  setCollapsibleHeight: ignoreHeight,
});

/**
 * The account page's shared scroll: wheel scrolling anywhere on the page
 * first slides the collapsible part of the header (the account's panel, see
 * `ScrollAwayPanel`) away, then scrolls the transactions.
 */
export function useRegisterScroll() {
  return useContext(RegisterScrollContext);
}
