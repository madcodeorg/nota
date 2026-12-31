import {
  maxUsageCount,
  usageFeatures,
  usagePlatforms,
} from '../packages/frontend/track/src/usage-schema.ts';

function validReport(report) {
  if (
    !report ||
    Object.keys(report).length !== 2 ||
    !usagePlatforms.includes(report.platform) ||
    !report.counts ||
    typeof report.counts !== 'object' ||
    Array.isArray(report.counts)
  ) {
    return false;
  }
  const entries = Object.entries(report.counts);
  return (
    entries.length > 0 &&
    entries.every(
      ([key, value]) =>
        Object.hasOwn(usageFeatures, key) &&
        Number.isInteger(value) &&
        value > 0 &&
        value <= maxUsageCount
    )
  );
}

export function hasCredentials(headers) {
  return (
    'authorization' in headers ||
    'proxy-authorization' in headers ||
    'cookie' in headers
  );
}

export function parseUsageReport(headers, body) {
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
      headers['content-type']
    )
  ) {
    return { statusCode: 415 };
  }
  if (Buffer.byteLength(body) > 1024) return { statusCode: 413 };
  try {
    const report = JSON.parse(body);
    if (validReport(report)) return { report };
  } catch {
    // Never echo or log a malformed payload.
  }
  return { statusCode: 400 };
}
