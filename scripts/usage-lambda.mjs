import { hasCredentials, parseUsageReport } from './usage-request.mjs';

// API Gateway HTTP API payload v2. Do not log the event or pass it to storage.
export async function receiveUsage(event, update) {
  if (event.rawPath !== '/v1/usage' || event.rawQueryString) {
    return { statusCode: 404 };
  }
  if (event.requestContext.http.method !== 'POST') return { statusCode: 405 };
  if (event.cookies?.length || hasCredentials(event.headers)) {
    return { statusCode: 400 };
  }
  const body = event.isBase64Encoded
    ? Buffer.from(event.body ?? '', 'base64')
    : (event.body ?? '');
  const { report, statusCode } = parseUsageReport(event.headers, body);
  if (!report) return { statusCode };

  // Each row holds a single UTC day's totals for one platform. A single ADD
  // increments all the allowlisted counters atomically, including on first use.
  const values = {};
  const additions = [];
  for (const [name, count] of Object.entries(report.counts)) {
    values[':' + name] = { N: String(count) };
    additions.push(name + ' :' + name);
  }
  try {
    await update({
      Key: {
        day: { S: new Date().toISOString().slice(0, 10) },
        platform: { S: report.platform },
      },
      UpdateExpression: 'ADD ' + additions.join(', '),
      ExpressionAttributeValues: values,
    });
    return { statusCode: 204 };
  } catch {
    return { statusCode: 503 };
  }
}

let client;
export async function handler(event) {
  return receiveUsage(event, async input => {
    // The Node Lambda runtime provides the SDK. Do not replay an ambiguous ADD.
    const { DynamoDBClient, UpdateItemCommand } =
      await import('@aws-sdk/client-dynamodb');
    client ??= new DynamoDBClient({ maxAttempts: 1 });
    await client.send(
      new UpdateItemCommand({ ...input, TableName: process.env.TOTALS_TABLE })
    );
  });
}
