// @vitest-environment happy-dom
import { saveMarkdownAsNewNote } from '@nota/core/mobile/modules/mobile-ai';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import type { ComponentProps, ReactNode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';

import { Component as Meetings } from '../pages/workspace/meetings';

vi.mock('@nota/component', () => ({
  Button: ({ children, disabled, onClick }: ComponentProps<'button'>) => (
    <button disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
  notify: { success: vi.fn() },
}));
vi.mock('@nota/core/mobile/components', () => ({
  Page: ({ children }: { children: ReactNode }) => children,
  PageHeader: () => null,
}));
vi.mock('@nota/core/mobile/hooks/use-tablet-layout', () => ({
  useTabletShell: () => ({ isTablet: false }),
}));
vi.mock('@nota/core/mobile/modules/mobile-ai', () => ({
  saveMarkdownAsNewNote: vi.fn(),
}));
vi.mock('@nota/core/modules/doc', () => ({ DocsService: {} }));
vi.mock('@nota/core/modules/journal', () => ({ JournalService: {} }));
vi.mock('@nota/core/modules/workbench', () => ({ WorkbenchService: {} }));
vi.mock('@nota/core/modules/workspace', () => ({ WorkspaceService: {} }));
vi.mock('@nota/core/modules/feature-flag', () => ({
  // eslint-disable-next-line rxjs/finnish -- Match the feature flag's $ property.
  FeatureFlagService: { flags: { enable_mobile_meetings: { $: true } } },
}));
vi.mock('@nota/infra', () => ({
  useService: (service: unknown) => service,
  useServiceOptional: (service: unknown) => service,
  useLiveData: (value: unknown) => value,
}));
vi.mock('@nota/track', () => ({ countFeature: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function speechResult(transcript: string, isFinal = true) {
  return {
    resultIndex: 0,
    results: [Object.assign([{ transcript }], { isFinal })],
  };
}

test('leaving during microphone permission stops every late track without recording', async () => {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  const permission = Promise.withResolvers<{
    getTracks: () => typeof tracks;
  }>();
  const getUserMedia = vi.fn(() => permission.promise);
  const startRecorder = vi.fn();
  const startSpeech = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal(
    'MediaRecorder',
    class {
      start = startRecorder;
    }
  );
  vi.stubGlobal(
    'SpeechRecognition',
    class {
      start = startSpeech;
    }
  );

  const { unmount } = render(<Meetings />);
  fireEvent.click(screen.getByText('Start recording'));
  expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
  unmount();
  permission.resolve({ getTracks: () => tracks });
  await permission.promise;

  expect(startRecorder).not.toHaveBeenCalled();
  expect(startSpeech).not.toHaveBeenCalled();
  for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
});

test('a failed recorder releases the microphone and allows another attempt', async () => {
  const stop = vi.fn();
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal(
    'MediaRecorder',
    class {
      constructor() {
        throw new Error('Recorder unavailable');
      }
    }
  );
  render(<Meetings />);
  const start = screen.getByText('Start recording');
  fireEvent.click(start);
  fireEvent.click(start);
  await screen.findByText('Recorder unavailable');
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();

  fireEvent.click(start);
  await screen.findByText('Recorder unavailable');
  expect(stop).toHaveBeenCalledTimes(2);
});

test('Pause aborts speech and ignores queued results even after Resume', async () => {
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) },
  });
  vi.stubGlobal(
    'MediaRecorder',
    class {
      start = vi.fn();
      pause = vi.fn();
      resume = vi.fn();
    }
  );
  let speech!: FakeRecognition;
  class FakeRecognition {
    onresult!: (event: ReturnType<typeof speechResult>) => void;
    onerror!: () => void;
    onend!: () => void;
    abort = vi.fn();
    stop = vi.fn();
    start() {
      speech = this;
    }
  }
  vi.stubGlobal('SpeechRecognition', FakeRecognition);

  render(<Meetings />);
  fireEvent.click(screen.getByText('Start recording'));
  const pause = await screen.findByText('Pause');
  const transcript = screen.getByTestId<HTMLTextAreaElement>(
    'mobile-meeting-transcript'
  );
  const { onresult: oldResult, onerror: oldError, onend: oldEnd } = speech;
  act(() => {
    oldResult(speechResult('Before'));
    oldResult(speechResult('Last words', false));
  });
  expect(transcript.value).toBe('Before\nLast words');

  fireEvent.click(pause);
  expect(speech.abort).toHaveBeenCalledOnce();
  act(() => oldResult(speechResult('While paused')));
  expect(transcript.value).toBe('Before\nLast words');

  fireEvent.click(screen.getByText('Resume'));
  act(() => {
    speech.onresult(speechResult('New words', false));
    oldResult(speechResult('Late after resume'));
    oldError();
    oldEnd();
  });
  expect(transcript.value).toBe('Before\nLast words\nNew words');
  act(() => speech.onresult(speechResult('After')));
  expect(transcript.value).toBe('Before\nLast words\nAfter');

  await act(async () => {
    fireEvent.click(screen.getByText('Save as Note'));
  });
  expect(saveMarkdownAsNewNote).toHaveBeenCalledWith(
    expect.objectContaining({
      markdown: expect.stringMatching(
        /## Transcript\n\nBefore\nLast words\nAfter$/
      ),
    })
  );
});
