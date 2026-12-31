/** @vitest-environment happy-dom */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { tracker } from '../tracker';
import {
  countFeature,
  getUsageReportingEnabled,
  setUsageReportingEnabled,
  startUsageReporting,
  subscribeUsageReporting,
} from '../usage';
import { maxUsageCount, usageFeatures } from '../usage-schema';

const destination = 'https://counts.example/v1/usage';
const send = vi.fn<typeof fetch>();
let stop: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal('BUILD_CONFIG', {
    distribution: 'android',
    usageReportUrl: destination,
  });
  vi.stubGlobal('fetch', send.mockReset().mockResolvedValue(new Response()));
  stop = startUsageReporting();
});

afterEach(() => {
  stop?.();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('old preferences and account activity are never consent', () => {
  localStorage.setItem('enableTelemetry', 'true');
  tracker.reset();
  expect(getUsageReportingEnabled()).toBe(false);
  countFeature('note_created');
  window.dispatchEvent(new Event('pagehide'));
  vi.advanceTimersByTime(120_000);
  expect(send).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(1);
});

test('shares only the chosen counts after opting in, without the legacy tracker', () => {
  countFeature('export_completed');
  expect(setUsageReportingEnabled(true)).toBe(true);
  expect(tracker.has_opted_in_tracking()).toBe(false);
  tracker.track('note_created', { title: 'private' });
  countFeature('note_created');
  countFeature('note_created');
  countFeature('search_result_opened');
  // @ts-expect-error Runtime inputs must also match the allowlist.
  countFeature('constructor');
  vi.advanceTimersByTime(59_999);
  expect(send).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  window.dispatchEvent(new Event('pagehide'));
  expect(send).toHaveBeenCalledExactlyOnceWith(
    destination,
    expect.objectContaining({
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platform: 'android',
        counts: { note_created: 2, search_result_opened: 1 },
      }),
    })
  );
  expect(localStorage.length).toBe(1);
});

test('opt-out clears pending counts and aborts in-flight requests', () => {
  setUsageReportingEnabled(true);
  countFeature('ai_reply_completed');
  window.dispatchEvent(new Event('pagehide'));
  const signal = send.mock.calls[0][1]?.signal;
  expect(signal?.aborted).toBe(false);
  countFeature('meeting_started');
  expect(setUsageReportingEnabled(false)).toBe(true);
  expect(signal?.aborted).toBe(true);
  expect(localStorage.length).toBe(0);
  setUsageReportingEnabled(true);
  vi.advanceTimersByTime(60_000);
  expect(send).toHaveBeenCalledOnce();
});

test('other windows can revoke consent and pending batches recheck it', () => {
  const changed = vi.fn();
  const unsubscribe = subscribeUsageReporting(changed);
  setUsageReportingEnabled(true);
  countFeature('note_created');
  localStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: null }));
  expect(changed).toHaveBeenCalledTimes(2);
  unsubscribe();
  expect(getUsageReportingEnabled()).toBe(false);
  setUsageReportingEnabled(true);
  window.dispatchEvent(new Event('pagehide'));
  expect(send).not.toHaveBeenCalled();
  countFeature('import_completed');
  localStorage.clear();
  vi.advanceTimersByTime(60_000);
  expect(send).not.toHaveBeenCalled();
});

test('a changed receiver needs fresh consent, and an empty URL disables reporting', () => {
  setUsageReportingEnabled(true);
  countFeature('note_created');
  BUILD_CONFIG.usageReportUrl = 'https://another.example/v1/usage';
  expect(getUsageReportingEnabled()).toBe(false);
  vi.advanceTimersByTime(60_000);
  BUILD_CONFIG.usageReportUrl = '';
  expect(setUsageReportingEnabled(true)).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

test('storage failures fail closed even if removal fails', () => {
  setUsageReportingEnabled(true);
  countFeature('note_created');
  vi.stubGlobal('localStorage', undefined);
  expect(getUsageReportingEnabled()).toBe(false);
  expect(setUsageReportingEnabled(false)).toBe(false);
  vi.advanceTimersByTime(60_000);
  expect(send).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  setUsageReportingEnabled(false);
});

test('uses the shared allowlist, caps counts and drops failed sends', async () => {
  send.mockRejectedValueOnce(new Error('offline'));
  setUsageReportingEnabled(true);
  for (const feature of Object.keys(usageFeatures)) {
    for (let i = 0; i <= maxUsageCount; i++) {
      countFeature(feature as keyof typeof usageFeatures);
    }
  }
  await vi.advanceTimersByTimeAsync(180_000);
  expect(send).toHaveBeenCalledOnce();
  const { counts } = JSON.parse(String(send.mock.calls[0][1]?.body));
  expect(Object.keys(counts)).toEqual(Object.keys(usageFeatures));
  expect(new Set(Object.values(counts))).toEqual(new Set([maxUsageCount]));
});
