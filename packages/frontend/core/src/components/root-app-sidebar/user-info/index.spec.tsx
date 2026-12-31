// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, expect, test, vi } from 'vitest';

import UserInfo from './index';

vi.mock('@nota/core/components/hooks/use-account-display', () => ({
  useAccountDisplay: () => ({
    id: 'profile',
    name: 'Alex',
    email: 'alex@example.com',
    avatar: null,
  }),
}));
vi.mock('@nota/core/modules/dialogs', () => ({}));
vi.mock('@nota/core/modules/google-auth', () => ({}));
vi.mock('@nota/component', async () => ({
  Avatar: (await import('@nota/component/ui/avatar')).Avatar,
  IconButton: (await import('@nota/component/ui/button')).IconButton,
  Menu: ({ children }: PropsWithChildren) => children,
}));

afterEach(cleanup);

test.each([28, 32])('the sidebar icon slot fits the %ipx avatar', size => {
  render(<UserInfo size={size} />);
  const button = screen.getByTestId('sidebar-user-avatar');
  expect(button.dataset.iconSize).toBe(String(size));
  expect(button.style.width).toBe(`${size}px`);
  expect(button.style.height).toBe(`${size}px`);
  expect(button.textContent).toBe('A');
});

test('the expanded sidebar shows the account name beside the avatar', () => {
  render(<UserInfo size={28} showName />);
  const profile = screen.getByRole('button', {
    name: 'Nota account, alex@example.com',
  });
  expect(profile.textContent).toBe('AAlex');
});
