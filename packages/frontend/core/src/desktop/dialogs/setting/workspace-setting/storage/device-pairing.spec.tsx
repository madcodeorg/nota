/* eslint-disable rxjs/finnish -- service stream mocks use unwrapped values */
// @vitest-environment happy-dom
import type { NotaSyncService } from '@nota/core/modules/nota-sync';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { DevicePairing } from './device-pairing';

const qrText = 'nota-pair-v1.' + 'A'.repeat(43) + '.' + 'B'.repeat(87);
const read = vi.hoisted(() => vi.fn());
const draw = vi.hoisted(() => vi.fn());
vi.mock('qr-creator', () => ({ default: { render: draw } }));
vi.mock('jsqr', () => ({ default: read }));
vi.mock('@nota/infra', () => ({ useLiveData: (data: unknown) => data }));
vi.mock('@nota/component/ui/button', () => ({ Button: 'button' }));

function service() {
  return {
    pairingAvailable$: true,
    remoteWorkspaces$: [{ id: 'workspace' }],
    startPairing: vi.fn().mockResolvedValue({
      qrText,
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    }),
    cancelPairing: vi.fn(),
    approvePairing: vi.fn().mockResolvedValue(undefined),
  } as unknown as NotaSyncService;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test('hides pairing before server support and when there is no encrypted workspace to verify', () => {
  const sync = service();
  const { rerender } = render(
    <DevicePairing
      sync={Object.assign(sync, { pairingAvailable$: false })}
      busy={false}
      receiving
    />
  );
  expect(screen.queryByRole('button')).toBeNull();
  rerender(
    <DevicePairing
      sync={Object.assign(sync, {
        pairingAvailable$: true,
        remoteWorkspaces$: [],
      })}
      busy={false}
      receiving
    />
  );
  expect(screen.queryByRole('button')).toBeNull();
});

test('renders a request on demand and discards it when closed', async () => {
  const sync = service();
  render(<DevicePairing sync={sync} busy={false} receiving />);
  expect(sync.startPairing).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Show pairing QR code'));
  await waitFor(() =>
    expect(draw).toHaveBeenCalledWith(
      expect.objectContaining({ text: qrText }),
      expect.any(HTMLCanvasElement)
    )
  );
  fireEvent.click(screen.getByText('Cancel pairing'));
  expect(sync.cancelPairing).toHaveBeenCalledOnce();
  expect(screen.queryByLabelText('One-time pairing QR code')).toBeNull();
});

test('stops the camera before asking for explicit approval', async () => {
  const sync = service();
  const stop = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'srcObject', 'set').mockImplementation(
    () => undefined
  );
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }),
    },
  });
  vi.spyOn(HTMLVideoElement.prototype, 'play').mockImplementation(
    async function (this: HTMLVideoElement) {
      Object.defineProperties(this, {
        videoWidth: { value: 240 },
        videoHeight: { value: 240 },
      });
    }
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({
      width: 240,
      height: 240,
      data: new Uint8ClampedArray(),
    }),
  } as unknown as CanvasRenderingContext2D);
  read.mockReturnValue({ data: qrText });
  render(<DevicePairing sync={sync} busy={false} receiving={false} />);
  fireEvent.click(screen.getByText('Scan a QR code'));
  const approve = await screen.findByText('Approve device');
  expect(stop).toHaveBeenCalledOnce();
  expect(sync.approvePairing).not.toHaveBeenCalled();
  fireEvent.click(approve);
  await screen.findByText('Device approved.');
  expect(sync.approvePairing).toHaveBeenCalledWith(qrText);
});
