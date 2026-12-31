import {
  maxUsageCount,
  type UsageFeature,
  usageFeatures,
  type UsageReport,
} from './usage-schema';

// Consent belongs to this device and this receiver, never a synced account.
const consentKey = 'nota:usage-reporting:v1';
const listeners = new Set<() => void>();
const requests = new Set<AbortController>();
let counts: UsageReport['counts'] = {};
let timer: ReturnType<typeof setTimeout> | undefined;
let suspended = false;
let started = false;

export function getUsageReportUrl() {
  return BUILD_CONFIG.usageReportUrl || '';
}

export function getUsagePlatform(): UsageReport['platform'] {
  switch (BUILD_CONFIG.distribution) {
    case 'desktop':
    case 'android':
    case 'ios':
      return BUILD_CONFIG.distribution;
    default:
      return 'web';
  }
}

export function getUsageReportingEnabled() {
  const destination = getUsageReportUrl();
  if (!destination || suspended) return false;
  try {
    return localStorage.getItem(consentKey) === destination;
  } catch {
    return false;
  }
}

export function subscribeUsageReporting(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function discardReports() {
  clearTimeout(timer);
  timer = undefined;
  counts = {};
  for (const request of requests) request.abort();
  requests.clear();
}

export function setUsageReportingEnabled(enabled: boolean) {
  const destination = getUsageReportUrl();
  if (enabled && !destination) return false;
  if (!enabled) discardReports();
  try {
    if (enabled) localStorage.setItem(consentKey, destination);
    else localStorage.removeItem(consentKey);
    suspended = false;
    return getUsageReportingEnabled() === enabled;
  } catch {
    // Even if storage becomes unavailable, stop reporting in this window.
    suspended = true;
    discardReports();
    return false;
  } finally {
    for (const listener of listeners) listener();
  }
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== consentKey) return;
  discardReports();
  for (const listener of listeners) listener();
}

// This API cannot accept event properties, document ids or arbitrary names.
export function countFeature(feature: UsageFeature) {
  if (!started || !Object.hasOwn(usageFeatures, feature)) return;
  if (!getUsageReportingEnabled()) return;

  counts[feature] = Math.min((counts[feature] ?? 0) + 1, maxUsageCount);
  timer ??= setTimeout(flush, 60_000);
}

function flush() {
  if (timer === undefined) return;
  if (!getUsageReportingEnabled()) {
    discardReports();
    return;
  }
  clearTimeout(timer);
  timer = undefined;
  const report: UsageReport = { platform: getUsagePlatform(), counts };
  counts = {};
  const controller = new AbortController();
  requests.add(controller);
  void fetch(getUsageReportUrl(), {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    signal: controller.signal,
  })
    // Reports are best effort. Never persist a backlog or replay failed sends.
    .catch(() => {})
    .finally(() => requests.delete(controller));
}

function onVisibilityChange() {
  if (document.visibilityState === 'hidden') flush();
}

export function startUsageReporting() {
  if (!getUsageReportUrl()) return;
  started = true;
  window.addEventListener('storage', onStorage);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    started = false;
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    discardReports();
  };
}
