import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, chmod, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { createBridge } from '../lib/server.mjs';

async function fixture(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'oply-cases-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const script = `#!/bin/sh
input=$(/bin/cat)
case "$input" in
  SLOW*) echo $$ > '${dir}/pid'; /bin/sleep 5 ;;
  ENV2) printf '%s|%s|%s' "$GITHUB_TOKEN" "$SSH_AUTH_SOCK" "$HOME"; exit ;;
  ENV) printf '%s|%s|%s|%s|%s|%s' "$ANTHROPIC_API_KEY" "$OPENAI_API_KEY" "$XAI_API_KEY" "$GEMINI_API_KEY" "$GOOGLE_API_KEY" "$OPENROUTER_API_KEY"; exit ;;
esac
if [ "$1" = exec ]; then
  while [ "$1" != --output-last-message ]; do shift; done
  shift
  printf '%s' "$input" > "$1"
else
  printf 'FAKE:%s' "$input"
fi
`;
  for (const name of ['claude', 'codex', 'grok']) {
    const file = join(dir, name);
    await writeFile(file, script);
    await chmod(file, 0o755);
  }
  const logs = [];
  const bridge = createBridge({
    port: 0,
    pathEnv: dir,
    log: (line) => logs.push(line),
    ...options,
  });
  t.after(async () => {
    if (bridge.server.listening) await bridge.close();
  });
  await once(bridge.server, 'listening');
  function request(
    path,
    {
      method = 'GET',
      origin = 'https://oply.dev',
      host,
      body,
      raw,
      token,
      headers = {},
    } = {},
  ) {
    return new Promise((resolve, reject) => {
      const req = http.request(
        bridge.url + path,
        {
          method,
          headers: {
            ...(origin ? { Origin: origin } : {}),
            ...(host ? { Host: host } : {}),
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...headers,
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: data ? JSON.parse(data) : null,
            }),
          );
        },
      );
      req.on('error', reject);
      req.end(raw ?? (body === undefined ? undefined : JSON.stringify(body)));
    });
  }
  async function pair() {
    const response = await request('/v1/pair', {
      method: 'POST',
      body: { code: bridge.code() },
    });
    return response.body.token;
  }
  const ask = (token, prompt) =>
    request('/v1/ask', { method: 'POST', token, body: { provider: 'claude', prompt } });
  return { bridge, dir, logs, request, pair, ask };
}

test('binds only to loopback', async (t) => {
  const { bridge } = await fixture(t);
  assert.equal(bridge.server.address().address, '127.0.0.1');
});

test('missing Origin is rejected', async (t) => {
  const { request } = await fixture(t);
  assert.equal((await request('/v1/health', { origin: null })).status, 403);
});

test('foreign Origin is rejected without CORS headers', async (t) => {
  const { request } = await fixture(t);
  const res = await request('/v1/health', { origin: 'https://evil.test' });
  assert.equal(res.status, 403);
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('bad Host is rejected', async (t) => {
  const { request } = await fixture(t);
  assert.equal((await request('/v1/health', { host: 'evil.test' })).status, 403);
});

test('private network preflight is allowed', async (t) => {
  const { request } = await fixture(t);
  const res = await request('/v1/health', {
    method: 'OPTIONS',
    headers: { 'Access-Control-Request-Private-Network': 'true' },
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers['access-control-allow-private-network'], 'true');
});

test('health works', async (t) => {
  const { request } = await fixture(t);
  assert.equal((await request('/v1/health')).body.ok, true);
});

test('providers requires a token', async (t) => {
  const { request } = await fixture(t);
  assert.equal((await request('/v1/providers')).status, 401);
});

test('ask requires a token', async (t) => {
  const { request } = await fixture(t);
  assert.equal((await request('/v1/ask', { method: 'POST', body: {} })).status, 401);
});

test('wrong pairing code is rejected', async (t) => {
  const { request } = await fixture(t);
  assert.equal(
    (await request('/v1/pair', { method: 'POST', body: { code: 'wrong' } })).status,
    401,
  );
});

test('five wrong codes rotate the code', async (t) => {
  const { request, bridge, logs } = await fixture(t);
  const old = bridge.code();
  for (let i = 0; i < 5; i++) {
    assert.equal(
      (await request('/v1/pair', { method: 'POST', body: { code: 'wrong' } })).status,
      401,
    );
  }
  assert.notEqual(bridge.code(), old);
  assert.ok(logs.includes(`Too many wrong codes. New pairing code: ${bridge.code()}`));
  assert.equal(
    (await request('/v1/pair', { method: 'POST', body: { code: old } })).status,
    401,
  );
  assert.equal(
    (await request('/v1/pair', { method: 'POST', body: { code: bridge.code() } })).status,
    200,
  );
});

test('pairing is one-time', async (t) => {
  const { pair, request, bridge } = await fixture(t);
  assert.ok(await pair());
  assert.equal(
    (await request('/v1/pair', { method: 'POST', body: { code: bridge.code() } })).status,
    401,
  );
});

test('providers lists installed fake CLIs; grok only when enabled; no paths', async (t) => {
  const { pair, request } = await fixture(t);
  const response = await request('/v1/providers', { token: await pair() });
  assert.deepEqual(
    response.body.providers.map((provider) => provider.id),
    ['claude', 'codex'],
  );
  assert.ok(response.body.providers.every((p) => !('command' in p)));
  const withGrok = await fixture(t, { enableGrok: true });
  const r2 = await withGrok.request('/v1/providers', { token: await withGrok.pair() });
  assert.deepEqual(r2.body.providers.map((p) => p.id), ['claude', 'codex', 'grok']);
});

test('dev origins are rejected unless allowed', async (t) => {
  const { request } = await fixture(t);
  assert.equal((await request('/v1/health', { origin: 'http://localhost:8000' })).status, 403);
  const dev = await fixture(t, { allowOrigins: ['http://localhost:8000'] });
  assert.equal((await dev.request('/v1/health', { origin: 'http://localhost:8000' })).status, 200);
});

test('relative PATH entries are ignored', async (t) => {
  const { dir } = await fixture(t);
  const { detect } = await import('../lib/run.mjs');
  const prev = process.cwd();
  process.chdir(dir);
  t.after(() => process.chdir(prev));
  assert.deepEqual(await detect('.'), []);
  assert.equal((await detect(dir)).length, 3);
});

test('unpair revokes the token and rotates the code', async (t) => {
  const { pair, request, bridge } = await fixture(t);
  const before = bridge.code();
  const token = await pair();
  assert.equal((await request('/v1/unpair', { method: 'POST', token, body: {} })).status, 200);
  assert.equal((await request('/v1/providers', { token })).status, 401);
  assert.notEqual(bridge.code(), before);
  assert.ok(await pair());
});

test('pairing token expires', async (t) => {
  const { pair, request } = await fixture(t, { tokenTtlMs: 50 });
  const token = await pair();
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await request('/v1/providers', { token })).status, 401);
});

test('each CLI gets only its own login variable', async () => {
  const { childEnv } = await import('../lib/run.mjs');
  const src = { PATH: '/bin', HOME: '/h', CLAUDE_CODE_OAUTH_TOKEN: 'c', CODEX_HOME: '/x', AWS_SECRET_ACCESS_KEY: 'a' };
  assert.deepEqual(childEnv(src, { provider: 'claude' }), { PATH: '/bin', HOME: '/h', CLAUDE_CODE_OAUTH_TOKEN: 'c' });
  assert.deepEqual(childEnv(src, { provider: 'codex' }), { PATH: '/bin', HOME: '/h', CODEX_HOME: '/x' });
});

test('child environment is an allowlist', async (t) => {
  const prev = [process.env.GITHUB_TOKEN, process.env.SSH_AUTH_SOCK];
  process.env.GITHUB_TOKEN = 'ghp_secret';
  process.env.SSH_AUTH_SOCK = '/tmp/agent.sock';
  t.after(() => {
    prev[0] === undefined ? delete process.env.GITHUB_TOKEN : (process.env.GITHUB_TOKEN = prev[0]);
    prev[1] === undefined ? delete process.env.SSH_AUTH_SOCK : (process.env.SSH_AUTH_SOCK = prev[1]);
  });
  const { pair, ask } = await fixture(t);
  assert.equal((await ask(await pair(), 'ENV2')).body.text, `||${process.env.HOME}`);
});

test('client disconnect kills the child', async (t) => {
  const { pair, dir, bridge } = await fixture(t, { timeoutMs: 10000 });
  const token = await pair();
  const req = http.request(bridge.url + '/v1/ask', {
    method: 'POST',
    headers: { Origin: 'https://oply.dev', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  });
  req.on('error', () => {});
  req.end(JSON.stringify({ provider: 'claude', prompt: 'SLOW' }));
  let pid;
  for (let i = 0; i < 200 && !pid; i++) {
    try { pid = Number(await readFile(join(dir, 'pid'), 'utf8')); } catch { await new Promise((r) => setTimeout(r, 10)); }
  }
  assert.ok(pid);
  req.destroy();
  for (let i = 0; i < 100; i++) {
    try { process.kill(pid, 0); } catch { break; }
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});

test('CLI argument lists turn tools off', async () => {
  const src = await readFile(new URL('../lib/run.mjs', import.meta.url), 'utf8');
  for (const flag of ["'--tools'", "'--strict-mcp-config'", "'--ignore-user-config'", "'shell_tool'", "'unified_exec'", 'web_search="disabled"'])
    assert.ok(src.includes(flag), flag);
});

test('ask returns fake CLI output', async (t) => {
  const { pair, ask } = await fixture(t);
  assert.equal((await ask(await pair(), 'hello')).body.text, 'FAKE:hello');
});

test('POST requires JSON content type', async (t) => {
  const { request } = await fixture(t);
  assert.equal(
    (
      await request('/v1/pair', {
        method: 'POST',
        raw: '{}',
        headers: { 'Content-Type': 'text/plain' },
      })
    ).status,
    415,
  );
});

test('oversized request is rejected', async (t) => {
  const { request } = await fixture(t);
  assert.equal(
    (
      await request('/v1/pair', {
        method: 'POST',
        body: { code: 'x'.repeat(256 * 1024) },
      })
    ).status,
    413,
  );
});

const keys = [
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'XAI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENROUTER_API_KEY',
];
async function testKeys(t, keepEnvKeys) {
  const previous = keys.map((key) => process.env[key]);
  t.after(() =>
    keys.forEach((key, i) =>
      previous[i] === undefined
        ? delete process.env[key]
        : (process.env[key] = previous[i]),
    ),
  );
  keys.forEach((key) => {
    process.env[key] = 'test-key';
  });
  const { pair, ask } = await fixture(t, { keepEnvKeys });
  const res = await ask(await pair(), 'ENV');
  assert.equal(
    res.body.text,
    keepEnvKeys ? Array(6).fill('test-key').join('|') : '|||||',
  );
}
test('API keys are stripped from child environment', (t) => testKeys(t, false));
test('keepEnvKeys preserves API keys', (t) => testKeys(t, true));

test('concurrent ask returns 429', async (t) => {
  const { pair, ask, dir } = await fixture(t, { timeoutMs: 500 });
  const token = await pair();
  const first = ask(token, 'SLOW');
  for (let i = 0; i < 100; i++) {
    try {
      await readFile(join(dir, 'pid'));
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  assert.equal((await ask(token, 'second')).status, 429);
  await first;
});

test('timeout returns 504 and kills the child', async (t) => {
  const { pair, ask, dir } = await fixture(t, { timeoutMs: 300 });
  const res = await ask(await pair(), 'SLOW');
  assert.equal(res.status, 504);
  assert.equal(res.body.error, 'timeout');
  const pid = Number(await readFile(join(dir, 'pid'), 'utf8'));
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});

test('request logs never contain prompt text', async (t) => {
  const { pair, ask, logs } = await fixture(t);
  await ask(await pair(), 'sensitive prompt text');
  assert.ok(logs.some((line) => line.includes('/v1/ask')));
  assert.ok(logs.every((line) => !line.includes('sensitive prompt text')));
});
