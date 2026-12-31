import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
});

test('keeps Apple sign-in nonces and codes out of bridge logs during live reload', async () => {
  vi.stubEnv('CAP_SERVER_URL', 'http://localhost:8080');
  const { default: config } = await import('./capacitor.config');

  expect(config.server?.url).toBe('http://localhost:8080');
  expect(config.loggingBehavior).toBe('none');
});
