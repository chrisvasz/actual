import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';

import type { CSSProperties } from '@actual-app/components/styles';
import { View } from '@actual-app/components/view';

import { RegisterScrollContext } from './useRegisterScroll';

/** Pixels in a line, for wheels that report lines rather than pixels */
const LINE_HEIGHT = 16;

type RegisterScrollProps = {
  tableRef: RefObject<{
    getScrollContainer: () => HTMLDivElement | null;
  } | null>;
  style?: CSSProperties;
  children: ReactNode;
};

/**
 * Makes the account page scroll as one: a wheel or trackpad over the header
 * or the transactions first slides the collapsible part of the header away,
 * then scrolls the transactions. Scrolling back up does the reverse, so the
 * header returns once the transactions are back at the top. The name,
 * balances and toolbar stay put. Dragging the scrollbar or using the
 * keyboard scrolls only the transactions, and anything else that scrolls on
 * its own, like an open dropdown, keeps its native scrolling.
 */
export function RegisterScroll({
  tableRef,
  style,
  children,
}: RegisterScrollProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [collapsibleHeight, setCollapsibleHeight] = useState(0);
  const [hidden, setHidden] = useState(0);
  const visibleHidden = Math.min(hidden, collapsibleHeight);
  // The wheel listener reads these without being re-added on each change
  const hiddenRef = useRef(0);
  const collapsibleHeightRef = useRef(0);
  useEffect(() => {
    hiddenRef.current = visibleHidden;
    collapsibleHeightRef.current = collapsibleHeight;
  }, [visibleHidden, collapsibleHeight]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }

    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.defaultPrevented) {
        return;
      }
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        return;
      }
      const container = tableRef.current?.getScrollContainer();
      if (!container || !(event.target instanceof Element)) {
        return;
      }
      if (scrollsOnItsOwn(event.target, root!, container)) {
        return;
      }
      const isOverTable = container.contains(event.target);
      if (isOverTable && collapsibleHeightRef.current === 0) {
        // Nothing to collapse: the table scrolls natively
        return;
      }

      const delta =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? event.deltaY * LINE_HEIGHT
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? event.deltaY * container.clientHeight
            : event.deltaY;
      event.preventDefault();

      let rest = delta;
      let nextHidden = hiddenRef.current;
      if (rest > 0) {
        const take = Math.min(rest, collapsibleHeightRef.current - nextHidden);
        nextHidden += take;
        rest -= take;
        container.scrollTop += rest;
      } else if (rest < 0) {
        const take = Math.max(rest, -container.scrollTop);
        container.scrollTop += take;
        rest -= take;
        nextHidden = Math.max(0, nextHidden + rest);
      }
      if (nextHidden !== hiddenRef.current) {
        hiddenRef.current = nextHidden;
        setHidden(nextHidden);
      }
    }

    // Not passive, so it can stop the page handling the wheel itself
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [tableRef]);

  return (
    <RegisterScrollContext
      value={{ hidden: visibleHidden, setCollapsibleHeight }}
    >
      <View ref={rootRef} style={style}>
        {children}
      </View>
    </RegisterScrollContext>
  );
}

/**
 * Whether the wheel is over something between it and the page that scrolls
 * by itself, other than the transactions, like an open dropdown list.
 */
function scrollsOnItsOwn(
  target: Element,
  root: Element,
  tableContainer: Element,
) {
  for (
    let element: Element | null = target;
    element && element !== root && element !== tableContainer;
    element = element.parentElement
  ) {
    const { overflowY } = getComputedStyle(element);
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      element.scrollHeight > element.clientHeight
    ) {
      return true;
    }
  }
  return false;
}
