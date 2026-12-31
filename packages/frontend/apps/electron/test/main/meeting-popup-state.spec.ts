import { expect, test, vi } from 'vitest';

import { applicationMenuSubjects } from '../../src/main/application-menu/subject';
import { startMeetingFromPopup } from '../../src/main/windows-manager/meeting-popup-state';

const mocks = vi.hoisted(() => ({
  config: { startHidden: true },
  window: { isVisible: () => false, show: vi.fn() },
}));

vi.mock('../../src/main/config', () => mocks.config);
vi.mock('../../src/main/windows-manager/main-window', () => ({
  getMainWindow: async () => mocks.window,
}));
vi.mock('../../src/main/ai-backend', () => ({}));
vi.mock('../../src/main/calendar', () => ({}));
vi.mock('../../src/main/google-auth/secure-session', () => ({}));
vi.mock('../../src/main/google-auth/session-refresh', () => ({}));
vi.mock('../../src/main/logger', () => ({}));
vi.mock('../../src/main/recording/state-machine', () => ({}));
vi.mock('../../src/main/security/open-external', () => ({}));
vi.mock('../../src/main/shared-storage/storage', () => ({}));

test('calendar auto-start dispatches to a hidden workspace while manual start reveals it', async () => {
  const start = vi.spyOn(applicationMenuSubjects.openMeetingsPage$, 'next');
  await startMeetingFromPopup({ automatic: true });
  expect(start).toHaveBeenCalledExactlyOnceWith({ start: true });
  expect(mocks.window.show).not.toHaveBeenCalled();
  await startMeetingFromPopup();
  expect(mocks.window.show).toHaveBeenCalledOnce();
  mocks.config.startHidden = false;
  await startMeetingFromPopup({ automatic: true });
  expect(mocks.window.show).toHaveBeenCalledTimes(2);
});
