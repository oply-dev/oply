import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { Worker } from 'node:worker_threads';
const schema = (properties, required = []) => ({ type: 'object', properties, required });
const str = { type: 'string' };
function jsonError(e, input) {
  const m = /position (\d+)/i.exec(e.message);
  if (!m) return `Error: ${e.message}`;
  const pos = +m[1],
    before = input.slice(0, pos).split('\n');
  return `Error: ${e.message} (line ${before.length}, column ${before.at(-1).length + 1})`;
}
function sort(v) {
  if (Array.isArray(v)) return v.map(sort);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, sort(v[k])]),
    );
  return v;
}
function cron(expression) {
  const aliases = {
    '@hourly': '0 * * * *',
    '@daily': '0 0 * * *',
    '@weekly': '0 0 * * 0',
    '@monthly': '0 0 1 * *',
    '@yearly': '0 0 1 1 *',
  };
  const exp = aliases[expression] || expression;
  const fields = exp.trim().toLowerCase().split(/\s+/);
  if (fields.length !== 5) throw Error('Expected five cron fields');
  const months = [
      'jan',
      'feb',
      'mar',
      'apr',
      'may',
      'jun',
      'jul',
      'aug',
      'sep',
      'oct',
      'nov',
      'dec',
    ],
    days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const sets = fields.map((field, i) => {
    const min = [0, 0, 1, 1, 0][i],
      max = [59, 23, 31, 12, 7][i],
      set = new Set();
    const num = (x) => {
      const names = i === 3 ? months : i === 4 ? days : [];
      const n = names.indexOf(x);
      return n >= 0 ? n + (i === 3 ? 1 : 0) : /^\d+$/.test(x) ? Number(x) : NaN;
    };
    for (const part of field.split(',')) {
      const pieces = part.split('/');
      if (pieces.length > 2) throw Error('Invalid cron step');
      const step = pieces[1] === undefined ? 1 : Number(pieces[1]);
      if (!Number.isInteger(step) || step < 1) throw Error('Invalid cron step');
      const range = pieces[0].split('-');
      if (range.length > 2) throw Error('Invalid cron range');
      let a = range[0] === '*' ? min : num(range[0]),
        b =
          range[0] === '*'
            ? max
            : range.length === 2
              ? num(range[1])
              : pieces.length === 2
                ? max
                : a;
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < min || b > max || a > b)
        throw Error('Invalid cron field');
      for (; a <= b; a += step) set.add(i === 4 && a === 7 ? 0 : a);
    }
    return set;
  });
  let d = new Date(Math.floor(Date.now() / 60000) * 60000 + 60000),
    out = [];
  for (
    let i = 0;
    i < 60 * 24 * 366 * 8 && out.length < 5;
    i++, d = new Date(+d + 60000)
  ) {
    const dom = sets[2].has(d.getUTCDate()),
      dow = sets[4].has(d.getUTCDay());
    const day = fields[2] === '*' ? dow : fields[4] === '*' ? dom : dom || dow;
    // Skip the rest of a day that cannot match, so a rare schedule stays fast.
    if (!day || !sets[3].has(d.getUTCMonth() + 1)) {
      d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - 60000);
      continue;
    }
    if (
      sets[0].has(d.getUTCMinutes()) &&
      sets[1].has(d.getUTCHours()) &&
      sets[3].has(d.getUTCMonth() + 1) &&
      day
    )
      out.push(d.toISOString());
  }
  return `UTC schedule: minute ${fields[0]}, hour ${fields[1]}, day of month ${fields[2]}, month ${fields[3]}, day of week ${fields[4]} (when both day fields are restricted, either may match).\nNext run times:\n${out.join('\n') || 'None found within eight years'}`;
}
export const tools = [
  {
    name: 'json_format',
    description: 'Format JSON',
    inputSchema: schema(
      {
        json: str,
        indent: { type: 'integer', minimum: 0, maximum: 10 },
        sort_keys: { type: 'boolean' },
      },
      ['json'],
    ),
    run: ({ json, indent = 2, sort_keys = false }) => {
      try {
        const v = JSON.parse(json);
        return JSON.stringify(sort_keys ? sort(v) : v, null, indent);
      } catch (e) {
        return jsonError(e, json);
      }
    },
  },
  {
    name: 'json_validate',
    description: 'Validate JSON',
    inputSchema: schema({ json: str }, ['json']),
    run: ({ json }) => {
      try {
        JSON.parse(json);
        return 'Valid JSON';
      } catch (e) {
        return jsonError(e, json);
      }
    },
  },
  {
    name: 'regex_test',
    description: 'Test a regular expression',
    inputSchema: schema({ pattern: str, flags: str, text: str, replacement: str }, [
      'pattern',
      'text',
    ]),
    run: (args) =>
      new Promise((resolve) => {
        const w = new Worker(new URL('./regex-worker.mjs', import.meta.url), {
          workerData: { ...args, flags: args.flags ?? 'g' },
          resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16 },
        });
        const t = setTimeout(() => {
          w.terminate();
          resolve('Pattern took too long');
        }, 1000);
        w.on('message', (v) => {
          clearTimeout(t);
          resolve(v);
        });
        w.on('error', (e) => {
          clearTimeout(t);
          resolve(`Error: ${e.message}`);
        });
      }),
  },
  {
    name: 'base64',
    description: 'Encode or decode UTF-8 base64',
    inputSchema: schema(
      { mode: { enum: ['encode', 'decode'] }, text: str, url_safe: { type: 'boolean' } },
      ['mode', 'text'],
    ),
    run: ({ mode, text, url_safe = false }) =>
      mode === 'encode'
        ? Buffer.from(text).toString(url_safe ? 'base64url' : 'base64')
        : Buffer.from(text, url_safe ? 'base64url' : 'base64').toString('utf8'),
  },
  {
    name: 'hash',
    description: 'Hash text',
    inputSchema: schema(
      { text: str, algorithm: { enum: ['md5', 'sha1', 'sha256', 'sha384', 'sha512'] } },
      ['text'],
    ),
    run: ({ text, algorithm = 'sha256' }) => {
      if (!['md5', 'sha1', 'sha256', 'sha384', 'sha512'].includes(algorithm))
        throw Error('Unsupported algorithm');
      return createHash(algorithm).update(text).digest('hex');
    },
  },
  {
    name: 'uuid',
    description: 'Generate UUIDs',
    inputSchema: schema({
      version: { enum: ['v4', 'v7'] },
      count: { type: 'integer', minimum: 1, maximum: 100 },
    }),
    run: ({ version = 'v4', count = 1 }) => {
      if (!Number.isInteger(count) || count < 1 || count > 100)
        throw Error('Invalid count');
      return Array.from({ length: count }, () => {
        if (version === 'v4') return randomUUID();
        const b = randomBytes(16);
        let n = BigInt(Date.now());
        for (let i = 5; i >= 0; i--) {
          b[i] = Number(n & 255n);
          n >>= 8n;
        }
        b[6] = (b[6] & 15) | 112;
        b[8] = (b[8] & 63) | 128;
        const h = b.toString('hex');
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
      }).join('\n');
    },
  },
  {
    name: 'jwt_decode',
    description: 'Decode a JWT without verifying its signature',
    inputSchema: schema({ token: str }, ['token']),
    run: ({ token }) => {
      const parts = token.split('.');
      if (parts.length !== 3) throw Error('Invalid JWT');
      const header = JSON.parse(Buffer.from(parts[0], 'base64url')),
        payload = JSON.parse(Buffer.from(parts[1], 'base64url'));
      const dates = {};
      for (const k of ['exp', 'iat', 'nbf'])
        if (typeof payload[k] === 'number')
          dates[k] = new Date(payload[k] * 1000).toISOString();
      return JSON.stringify(
        { header, payload, dates, note: 'Signature not verified' },
        null,
        2,
      );
    },
  },
  {
    name: 'cron_explain',
    description: 'Explain a UTC cron schedule and show next runs',
    inputSchema: schema({ expression: str }, ['expression']),
    run: ({ expression }) => cron(expression),
  },
];
