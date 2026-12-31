// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { GoogleAuthCallback } from './auth-callback';

const storageKey = 'nota-google-auth-code';
const result = {
  type: 'google-auth-callback',
  flowId: 'signup-flow',
  error: 'privacy_policy_required',
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

test('returns a privacy prompt to the opener for this sign-in', () => {
  const postMessage = vi.fn();
  vi.stubGlobal('opener', { postMessage });
  window.history.replaceState(
    null,
    '',
    '/auth/callback?state=signup-flow&error=privacy_policy_required'
  );
  render(<GoogleAuthCallback />);
  expect(postMessage).toHaveBeenCalledWith(result, window.location.origin);
  expect(localStorage.getItem(storageKey)).toBeNull();
});

test('retains a bound privacy prompt briefly when the opener is unavailable', () => {
  vi.useFakeTimers();
  vi.stubGlobal('opener', null);
  window.history.replaceState(
    null,
    '',
    '/auth/callback?state=signup-flow&error=privacy_policy_required'
  );
  render(<GoogleAuthCallback />);
  expect(
    screen.getByText(/Return to Nota and try Google sign-in again/)
  ).toBeTruthy();
  expect(JSON.parse(localStorage.getItem(storageKey) ?? 'null')).toEqual(
    result
  );
  vi.advanceTimersByTime(30_000);
  expect(localStorage.getItem(storageKey)).toBeNull();
});

test('does not save a prompt with conflicting flow identifiers', () => {
  vi.stubGlobal('opener', null);
  window.history.replaceState(
    null,
    '',
    '/auth/callback?state=signup-flow&nota_flow=other&error=privacy_policy_required'
  );
  render(<GoogleAuthCallback />);
  expect(localStorage.getItem(storageKey)).toBeNull();
});
