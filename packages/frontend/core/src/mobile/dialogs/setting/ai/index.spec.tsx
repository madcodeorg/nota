// @vitest-environment happy-dom
import { notify } from '@nota/component';
import {
  readMobileAISettings,
  writeMobileAISettings,
} from '@nota/core/mobile/modules/mobile-ai/settings';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ButtonHTMLAttributes } from 'react';
import { afterEach, expect, test, vi } from 'vitest';

import { MobileAISettingGroup } from './index';

vi.mock('@nota/core/modules/workspace', () => ({}));
vi.mock('@nota/core/components/mobile', () => ({
  ConfigModal: { Row: 'div', RowGroup: 'section' },
}));
vi.mock('@nota/component', () => ({
  Button: ({
    children,
    disabled,
    onClick,
  }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
  Switch: () => null,
  notify: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

test('shows HTTPS guidance and saves only a valid native endpoint', () => {
  vi.stubGlobal('BUILD_CONFIG', {
    ...BUILD_CONFIG,
    isIOS: true,
    isNative: true,
    debug: false,
  });
  const previousUrl = 'https://previous.example.com/v1';
  writeMobileAISettings({ provider: 'custom', baseUrl: previousUrl });
  render(<MobileAISettingGroup />);
  const input = screen.getByLabelText('Custom AI base URL');
  expect(input.getAttribute('placeholder')).toMatch(/^https:/);
  fireEvent.change(input, { target: { value: 'http://192.168.1.10/v1' } });
  fireEvent.blur(input);
  expect(screen.getByRole('alert').textContent).toMatch(/https/i);
  expect(readMobileAISettings().baseUrl).toBe(previousUrl);

  const url = 'https://models.example.com/v1';
  fireEvent.change(input, { target: { value: url } });
  fireEvent.blur(input);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(readMobileAISettings().baseUrl).toBe(url);
});

test('explains a blocked migration and lets the user explicitly clear the old key', async () => {
  vi.stubGlobal('__apis', undefined);
  const key = 'nota:mobile-ai-key:openai';
  window.localStorage.setItem(key, 'legacy');
  render(<MobileAISettingGroup />);
  expect((await screen.findByRole('alert')).textContent).toMatch(/plain text/i);
  expect(screen.queryByText('Saved')).toBeNull();
  expect(window.localStorage.getItem(key)).toBe('legacy');
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(window.localStorage.getItem(key)).toBeNull();

  fireEvent.change(screen.getByLabelText('API Key'), {
    target: { value: 'new' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(notify.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringMatching(/secure storage/i),
      })
    )
  );
  expect(screen.queryByText('Saved')).toBeNull();
  expect(window.localStorage.getItem(key)).toBeNull();
});
