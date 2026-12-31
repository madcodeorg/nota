import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';

import { hasCredentials, parseUsageReport } from './usage-request.mjs';

export function createUsageServer(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS totals (
      day TEXT NOT NULL, platform TEXT NOT NULL, feature TEXT NOT NULL,
      count INTEGER NOT NULL, PRIMARY KEY (day, platform, feature)
    ) STRICT, WITHOUT ROWID;
  `);
  // One atomic statement per batch. WHERE true disambiguates SQLite's ON clause.
  const increment = db.prepare(`
    INSERT INTO totals (day, platform, feature, count)
    SELECT date('now'), ?, key, value FROM json_each(?) WHERE true
    ON CONFLICT (day, platform, feature) DO UPDATE SET count = count + excluded.count
  `);

  const server = createServer(async (req, res) => {
    if (req.url !== '/v1/usage') return res.writeHead(404).end();
    res.setHeader('Access-Control-Allow-Origin', '*');
    const headers = req.headers;
    if (hasCredentials(headers)) return res.writeHead(400).end();
    if (req.method === 'OPTIONS') {
      return res
        .writeHead(204, {
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type',
        })
        .end();
    }
    if (req.method !== 'POST') return res.writeHead(405).end();
    const chunks = [];
    try {
      let size = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > 1024) {
          return res.writeHead(413, { Connection: 'close' }).end();
        }
        chunks.push(chunk);
      }
    } catch {
      return res.writeHead(400).end();
    }
    const { report, statusCode } = parseUsageReport(
      headers,
      Buffer.concat(chunks)
    );
    if (!report) return res.writeHead(statusCode).end();
    try {
      increment.run(report.platform, JSON.stringify(report.counts));
      res.writeHead(204).end();
    } catch {
      res.writeHead(503).end();
    }
  });
  server.once('close', () => db.close());
  return server;
}

if (import.meta.main) {
  const [, , command, path] = process.argv;
  if (
    !path ||
    process.argv.length !== 4 ||
    !['serve', 'report'].includes(command)
  ) {
    console.error(
      'Usage: node scripts/usage-reports.mjs serve|report <path.sqlite>'
    );
    process.exitCode = 1;
  } else if (command === 'serve') {
    const port = Number(process.env.PORT ?? 8787);
    createUsageServer(path).listen(port, '127.0.0.1');
  } else {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      const rows = db
        .prepare(
          'SELECT day, platform, feature, count FROM totals ORDER BY day DESC, platform, feature'
        )
        .all();
      console.log(JSON.stringify(rows, null, 2));
    } finally {
      db.close();
    }
  }
}
