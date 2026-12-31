import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { maxUsageCount } from '../../packages/frontend/track/src/usage-schema.ts';
import { receiveUsage } from '../usage-lambda.mjs';
import { createUsageServer } from '../usage-reports.mjs';

const script = fileURLToPath(new URL('../usage-reports.mjs', import.meta.url));
const report = { platform: 'desktop', counts: { note_created: 3 } };

const event = {
  requestContext: { http: { method: 'POST', sourceIp: '192.0.2.1' } },
  headers: { 'content-type': 'application/json', 'user-agent': 'fixture' },
  rawPath: '/v1/usage',
  rawQueryString: '',
  body: JSON.stringify(report),
};

await test('the hosted receiver writes only one daily atomic increment per batch', async () => {
  const updates = [];
  const input = {
    ...report,
    counts: { note_created: 3, ai_reply_completed: 2 },
  };
  const result = await receiveUsage(
    {
      ...event,
      body: Buffer.from(JSON.stringify(input)).toString('base64'),
      isBase64Encoded: true,
    },
    async update => updates.push(update)
  );
  assert.equal(result.statusCode, 204);
  assert.deepEqual(updates, [
    {
      Key: {
        day: { S: new Date().toISOString().slice(0, 10) },
        platform: { S: 'desktop' },
      },
      UpdateExpression:
        'ADD note_created :note_created, ai_reply_completed :ai_reply_completed',
      ExpressionAttributeValues: {
        ':note_created': { N: '3' },
        ':ai_reply_completed': { N: '2' },
      },
    },
  ]);
});

await test('the hosted receiver rejects credentials, identifiers and invalid requests before storage', async () => {
  const writes = [];
  for (const [patch, expected] of [
    [{ cookies: ['session=example'] }, 400],
    [{ headers: { ...event.headers, authorization: 'example' } }, 400],
    [{ headers: { 'content-type': 'text/plain' } }, 415],
    [{ rawQueryString: 'extra=1' }, 404],
    [{ requestContext: { http: { method: 'GET' } } }, 405],
    [{ body: JSON.stringify({ ...report, userId: 'example' }) }, 400],
    [{ body: JSON.stringify({ ...report, counts: { deviceId: 1 } }) }, 400],
    [{ body: ' '.repeat(1025) }, 413],
  ]) {
    const res = await receiveUsage({ ...event, ...patch }, async input =>
      writes.push(input)
    );
    assert.equal(res.statusCode, expected);
  }
  assert.deepEqual(writes, []);
  const failed = await receiveUsage(event, async () => {
    throw new Error('storage unavailable');
  });
  assert.deepEqual(failed, { statusCode: 503 });
});

async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nota-usage-'));
  const path = join(dir, 'usage.sqlite');
  const server = createUsageServer(path);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/v1/usage`;
  const post = async (data, headers) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof data === 'string' ? data : JSON.stringify(data),
    });
    return response.status;
  };
  const totals = () =>
    JSON.parse(
      execFileSync(process.execPath, [script, 'report', path], {
        encoding: 'utf8',
        stdio: 'pipe',
      })
    );
  return { url, path, post, totals };
}

await test('reports aggregate atomically by UTC day, platform and feature only', async t => {
  const { path, post, totals } = await fixture(t);
  const day = new Date().toISOString().slice(0, 10);
  const statuses = await Promise.all([
    post(report),
    post({ ...report, counts: { note_created: 2, import_completed: 1 } }),
    post({ platform: 'android', counts: { note_created: maxUsageCount } }),
  ]);
  assert.deepEqual(statuses, [204, 204, 204]);
  const expected = [
    { day, platform: 'android', feature: 'note_created', count: maxUsageCount },
    { day, platform: 'desktop', feature: 'import_completed', count: 1 },
    { day, platform: 'desktop', feature: 'note_created', count: 5 },
  ];
  assert.deepEqual(totals(), expected);
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    assert.deepEqual(
      db
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'table'")
        .all()
        .map(row => row.name),
      ['totals']
    );
    assert.deepEqual(
      db
        .prepare('SELECT * FROM totals ORDER BY platform, feature')
        .all()
        .map(row => ({ ...row })),
      expected
    );
  } finally {
    db.close();
  }
});

await test('only accepts credential-free JSON posts and offers CORS preflight', async t => {
  const { url, totals, post } = await fixture(t);
  const preflight = await fetch(url, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST');
  assert.equal(
    preflight.headers.get('access-control-allow-headers'),
    'Content-Type'
  );
  assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await fetch(url + '?extra=1', { method: 'POST' })).status, 404);
  assert.equal(await post(report, { Cookie: 'a=b' }), 400);
  assert.equal(await post(report, { Authorization: 'test' }), 400);
  assert.equal(await post(report, { 'Content-Type': 'text/plain' }), 415);
  assert.equal(await post(' '.repeat(1024) + JSON.stringify(report)), 413);
  assert.deepEqual(totals(), []);
});

await test('malformed reports and unknown fields cannot contribute partial counts', async t => {
  const { post, totals } = await fixture(t);
  for (const bad of [
    '{',
    null,
    { ...report, device: 'unexpected' },
    { ...report, platform: 'unknown' },
    { ...report, counts: {} },
    { ...report, counts: [1] },
    { ...report, counts: { note_created: 2, title: 'unexpected' } },
    { ...report, counts: { constructor: 1 } },
  ]) {
    assert.equal(await post(bad), 400);
  }
  for (const count of [0, -1, 1.2, '1', true, null, maxUsageCount + 1]) {
    assert.equal(
      await post({ ...report, counts: { note_created: count } }),
      400
    );
  }
  assert.deepEqual(totals(), []);
});
