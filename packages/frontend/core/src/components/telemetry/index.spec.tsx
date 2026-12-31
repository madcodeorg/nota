/**
 * @vitest-environment happy-dom
 */
import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const trackMocks = vi.hoisted(() => ({
  enableAutoTrack: vi.fn(),
  optIn: vi.fn(),
  optOut: vi.fn(),
  start: vi.fn(),
}));

vi.mock('@nota/track', () => ({
  enableAutoTrack: trackMocks.enableAutoTrack,
  startUsageReporting: trackMocks.start,
  tracker: {
    opt_in_tracking: trackMocks.optIn,
    opt_out_tracking: trackMocks.optOut,
  },
}));

import { Telemetry } from './index';

describe('Telemetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('keeps cloud tracking disabled', async () => {
    const stop = vi.fn();
    trackMocks.start.mockReturnValue(stop);
    const { unmount } = render(<Telemetry />);

    await waitFor(() => {
      expect(trackMocks.optOut).toHaveBeenCalledOnce();
    });
    expect(trackMocks.optIn).not.toHaveBeenCalled();
    expect(trackMocks.enableAutoTrack).not.toHaveBeenCalled();
    expect(trackMocks.start).toHaveBeenCalledOnce();
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });
});
