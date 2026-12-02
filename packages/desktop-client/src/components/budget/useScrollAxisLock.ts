import { useEffect } from 'react';
import type { RefObject } from 'react';

// How long after the last wheel event a gesture, momentum included, is over
const GESTURE_END_MS = 150;

/**
 * Set on the scroller while a sideways gesture is locked, to how far short of
 * its end it stops. With `scrollbar-gutter: stable`, Chrome takes the width of
 * the vertical scrollbar off how far the scroller can scroll sideways once
 * `overflow-y` is hidden, so the content has to stretch that much further for
 * the last place it can come to rest to stay in reach.
 */
export const SCROLL_LOCK_GUTTER_VAR = '--scroll-lock-gutter';

let gutterShortfall: number | undefined;

/**
 * How much of the scrollbar's gutter a scroller with `overflow-y: hidden`
 * loses off its sideways scroll: 1 in Chrome, 0 in a browser without the bug.
 */
function getGutterShortfall() {
  if (gutterShortfall === undefined) {
    // Styling the scrollbar keeps it from overlaying the content, so the gutter
    // has a width to measure
    const style = document.createElement('style');
    style.textContent =
      '.scroll-lock-probe::-webkit-scrollbar { width: 10px; height: 10px; }';
    const probe = document.createElement('div');
    probe.className = 'scroll-lock-probe';
    Object.assign(probe.style, {
      position: 'fixed',
      top: '0',
      left: '-1000px',
      width: '100px',
      height: '50px',
      overflowX: 'auto',
      overflowY: 'hidden',
      scrollbarGutter: 'stable',
      visibility: 'hidden',
    });
    const content = document.createElement('div');
    Object.assign(content.style, { width: '200px', height: '1px' });
    probe.append(content);
    document.head.append(style);
    document.body.append(probe);

    const gutter = probe.offsetWidth - probe.clientWidth;
    probe.scrollLeft = probe.scrollWidth;
    const shortfall = probe.scrollWidth - probe.clientWidth - probe.scrollLeft;
    gutterShortfall = gutter > 0 ? Math.max(shortfall, 0) / gutter : 0;

    probe.remove();
    style.remove();
  }
  return gutterShortfall;
}

// Keeps each wheel or trackpad gesture to one axis: whichever way it starts
// moving more, the other axis can't scroll until it ends.
export function useScrollAxisLock(scrollerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const unlock = () => {
      timer = undefined;
      scroller.style.overflowX = '';
      scroller.style.overflowY = '';
      scroller.style.removeProperty(SCROLL_LOCK_GUTTER_VAR);
    };
    const onWheel = (e: WheelEvent) => {
      // A pinch to zoom
      if (e.ctrlKey) {
        return;
      }
      if (timer === undefined) {
        // Shift turns a mouse wheel's vertical scroll sideways
        const isSideways =
          e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY);
        if (isSideways) {
          const gutter = scroller.offsetWidth - scroller.clientWidth;
          scroller.style.setProperty(
            SCROLL_LOCK_GUTTER_VAR,
            `${gutter * getGutterShortfall()}px`,
          );
          scroller.style.overflowY = 'hidden';
        } else {
          scroller.style.overflowX = 'hidden';
        }
        // The browser would apply this one before the lock, on both axes
        e.preventDefault();
      }
      clearTimeout(timer);
      timer = setTimeout(unlock, GESTURE_END_MS);
    };

    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      scroller.removeEventListener('wheel', onWheel);
      clearTimeout(timer);
      unlock();
    };
  }, [scrollerRef]);
}
