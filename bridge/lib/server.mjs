import http from 'node:http';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { detect, run } from './run.mjs';
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => {
  let s = '';
  for (let i = 0; i < 8; i++) s += alphabet[randomInt(alphabet.length)];
  return s.slice(0, 4) + '-' + s.slice(4);
};
export function createBridge({
  port = 47821,
  allowOrigins = [],
  timeoutMs = 120000,
  pathEnv,
  keepEnvKeys = false,
  enableGrok = false,
  tokenTtlMs = 12 * 60 * 60 * 1000,
  log = console.log,
} = {}) {
  // Only the live site by default. Local development origins are added with --allow-origin.
  const origins = new Set(['https://oply.dev']);
  for (const origin of allowOrigins) {
    let u;
    try {
      u = new URL(origin);
    } catch {
      throw new Error('Invalid origin');
    }
    if (u.origin === 'null' || u.origin !== origin) throw new Error('Invalid origin');
    origins.add(origin);
  }
  let code = makeCode(),
    token,
    tokenExpires = 0,
    attempts = 0,
    busy = false;
  const providers = detect(pathEnv, { grok: enableGrok });
  const unpair = () => {
    token = undefined;
    tokenExpires = 0;
    code = makeCode();
    attempts = 0;
  };
  const server = http.createServer(async (req, res) => {
    const start = Date.now();
    let provider = '-',
      length = 0;
    const path = (req.url || '').split('?')[0];
    const logPath = ['/v1/health', '/v1/pair', '/v1/unpair', '/v1/providers', '/v1/ask'].includes(path)
      ? path
      : '<unknown>';
    res.on('finish', () =>
      log(
        `${req.method} ${logPath} ${res.statusCode} ${provider} ${length} ${Date.now() - start}ms`,
      ),
    );
    const reply = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    // Both checks prevent untrusted sites and DNS rebinding from reaching the bridge.
    const actualPort = server.address()?.port ?? port;
    if (
      ![`127.0.0.1:${actualPort}`, `localhost:${actualPort}`].includes(
        req.headers.host,
      ) ||
      !origins.has(req.headers.origin)
    )
      return reply(403, { error: 'forbidden' });
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
    if (req.method === 'OPTIONS') {
      if (req.headers['access-control-request-private-network'] === 'true')
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.writeHead(204);
      return res.end();
    }
    if (token && Date.now() > tokenExpires) {
      unpair();
      log(`Pairing expired. New pairing code: ${code}`);
    }
    if (req.method === 'GET' && path === '/v1/health')
      return reply(200, {
        ok: true,
        name: 'oply-bridge',
        version: '0.1.0',
        paired: !!token,
      });
    if (['/v1/providers', '/v1/ask', '/v1/unpair'].includes(path)) {
      // Compare bearer tokens without leaking their contents through timing.
      const supplied = req.headers.authorization || '';
      const expected = token ? `Bearer ${token}` : '';
      if (
        !expected ||
        Buffer.byteLength(supplied) !== Buffer.byteLength(expected) ||
        !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
      )
        return reply(401, { error: 'unauthorized' });
    }
    if (req.method === 'GET' && path === '/v1/providers')
      return reply(200, {
        providers: (await providers).map(({ id, label, installed }) => ({ id, label, installed })),
      });
    if (req.method === 'POST' && path === '/v1/unpair') {
      unpair();
      log(`Unpaired. New pairing code: ${code}`);
      return reply(200, { ok: true });
    }
    if (req.method !== 'POST' || !['/v1/pair', '/v1/ask'].includes(path))
      return reply(404, { error: 'not_found' });
    if (!/^application\/json(?:\s*;|\s*$)/i.test(req.headers['content-type'] || ''))
      return reply(415, { error: 'unsupported_media_type' });
    let body = '',
      size = 0,
      tooLarge = false;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 256 * 1024) {
        tooLarge = true;
        break;
      }
      body += chunk;
    }
    if (tooLarge) {
      res.setHeader('Connection', 'close');
      reply(413, { error: 'body_too_large' });
      return req.destroy();
    }
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return reply(400, { error: 'invalid_json' });
    }
    if (!data || typeof data !== 'object' || Array.isArray(data))
      return reply(400, { error: 'invalid_request' });
    if (path === '/v1/pair') {
      const candidate =
          typeof data.code === 'string' ? Buffer.from(data.code) : Buffer.alloc(0),
        current = Buffer.from(code);
      if (
        token ||
        candidate.length !== current.length ||
        !timingSafeEqual(candidate, current)
      ) {
        if (!token && ++attempts >= 5) {
          const previousCode = code;
          do {
            code = makeCode();
          } while (code === previousCode);
          attempts = 0;
          log(`Too many wrong codes. New pairing code: ${code}`);
        }
        return reply(401, { error: 'unauthorized' });
      }
      token = randomBytes(32).toString('hex');
      tokenExpires = Date.now() + tokenTtlMs;
      log(`Paired with ${req.headers.origin}`);
      return reply(200, { token });
    }
    provider = ['claude', 'codex', 'grok'].includes(data.provider) ? data.provider : '-';
    length = typeof data.prompt === 'string' ? data.prompt.length : 0;
    const selected = (await providers).find((p) => p.id === data.provider);
    if (
      !selected ||
      typeof data.prompt !== 'string' ||
      !data.prompt.length ||
      data.prompt.length > 100000 ||
      (data.system !== undefined &&
        (typeof data.system !== 'string' || data.system.length > 20000))
    )
      return reply(400, { error: 'invalid_request' });
    if (busy) return reply(429, { error: 'busy' });
    busy = true;
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });
    try {
      const result = await run(
        selected,
        data.system ? `${data.system}\n\n---\n\n${data.prompt}` : data.prompt,
        { timeoutMs, keepEnvKeys, pathEnv, signal: abort.signal },
      );
      if (result.error) return reply(result.error === 'timeout' ? 504 : 502, result);
      return reply(200, {
        text: result.text,
        provider: selected.id,
        ms: Date.now() - start,
      });
    } catch {
      return reply(502, { error: 'cli_failed', detail: 'Unable to run CLI' });
    } finally {
      busy = false;
    }
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
  server.listen(port, '127.0.0.1');
  return {
    server,
    get url() {
      return `http://127.0.0.1:${server.address()?.port ?? port}`;
    },
    code: () => code,
    close: () =>
      new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}
