import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMetaThemeColor } from './useMetaThemeColor';

const DEFAULT_THEME_COLOR = '#5c3dbb';

function renderThemeColor(color?: string) {
  return renderHook(() => useMetaThemeColor(color));
}

function getThemeColorMeta() {
  const meta = document.querySelector('meta[name="theme-color"]');
  return meta?.getAttribute('content') ?? null;
}

function removeThemeColorMeta() {
  document.querySelector('meta[name="theme-color"]')?.remove();
}

function setCssVar(name: string, value: string) {
  document.documentElement.style.setProperty(name, value);
}

function clearCssVar(name: string) {
  document.documentElement.style.removeProperty(name);
}

beforeEach(() => {
  document.body.style.backgroundColor = '';
  document.documentElement.style.backgroundColor = '';
  removeThemeColorMeta();
  clearCssVar('--color-appThemeColor');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useMetaThemeColor', () => {
  describe('when color is undefined', () => {
    it('does not set theme-color meta tag', () => {
      renderThemeColor(undefined);
      expect(getThemeColorMeta()).toBeNull();
    });

    it('does not set body background-color', () => {
      renderThemeColor(undefined);
      expect(document.body.style.backgroundColor).toBe('');
    });
  });

  describe('when color is a literal hex value', () => {
    it('sets theme-color meta content and body background to that color', () => {
      renderThemeColor('#1a2b3c');
      expect(getThemeColorMeta()).toBe('#1a2b3c');
      // jsdom normalizes assigned hex to rgb()
      expect(document.body.style.backgroundColor).toBe('rgb(26, 43, 60)');
    });

    it('creates theme-color meta tag if missing', () => {
      expect(getThemeColorMeta()).toBeNull();
      renderThemeColor('#abc');
      expect(getThemeColorMeta()).toBe('#abc');
    });
  });

  describe('when color is a CSS var()', () => {
    it('resolves the var via getComputedStyle and sets meta and body', () => {
      setCssVar('--color-appThemeColor', '  #fedcba  ');
      const getComputedStyleSpy = vi.spyOn(window, 'getComputedStyle');

      renderThemeColor('var(--color-appThemeColor)');

      expect(getComputedStyleSpy).toHaveBeenCalledWith(
        document.documentElement,
      );
      expect(getThemeColorMeta()).toBe('#fedcba');
      expect(document.body.style.backgroundColor).toBe('rgb(254, 220, 186)');
    });

    it('uses default when resolved var is empty', () => {
      renderThemeColor('var(--color-appThemeColor)');

      expect(getThemeColorMeta()).toBe(DEFAULT_THEME_COLOR);
      expect(document.body.style.backgroundColor).toBe('rgb(92, 61, 187)');
    });
  });
});
