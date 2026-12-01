import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetTestProviders, TestProviders } from '#mocks';

import { useOpenPanel } from './useOpenPanel';

beforeEach(() => {
  localStorage.clear();
  resetTestProviders();
});

function render(accountId: string) {
  return renderHook(() => useOpenPanel(accountId), {
    wrapper: TestProviders,
  });
}

describe('useOpenPanel', () => {
  it('starts with no panel open', () => {
    expect(render('mortgage').result.current[0]).toBeNull();
  });

  it('remembers the open panel for each account on its own', () => {
    const mortgage = render('mortgage');
    act(() => mortgage.result.current[1]('loanPayoff'));
    const k401 = render('401k');
    act(() => k401.result.current[1]('projection'));

    expect(render('mortgage').result.current[0]).toBe('loanPayoff');
    expect(render('401k').result.current[0]).toBe('projection');
  });

  it('keeps one panel open at a time, and closes it', () => {
    const { result } = render('401k');
    act(() => result.current[1]('contributions'));
    act(() => result.current[1]('projection'));
    expect(result.current[0]).toBe('projection');

    act(() => result.current[1](null));
    expect(result.current[0]).toBeNull();
    expect(render('401k').result.current[0]).toBeNull();
  });
});
