import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { startMcp } from '../lib/mcp.mjs';

function client(t) {
  const input = new PassThrough();
  const output = new PassThrough();
  const rl = startMcp(input, output);
  t.after(() => {
    rl.close();
    input.destroy();
    output.destroy();
  });
  let nextId = 0;
  let buffer = '';
  const pending = new Map();
  output.on('data', (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const response = JSON.parse(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
      pending.get(response.id)(response);
      pending.delete(response.id);
    }
  });
  return (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++nextId;
      pending.set(id, resolve);
      input.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
}
async function call(send, name, args) {
  return (await send('tools/call', { name, arguments: args })).result;
}
test('MCP initialize negotiates protocol', async (t) => {
  const response = await client(t)('initialize', { protocolVersion: '2024-11-05' });
  assert.equal(response.result.protocolVersion, '2024-11-05');
});
test('MCP lists exactly eight tools', async (t) => {
  const response = await client(t)('tools/list');
  assert.deepEqual(
    response.result.tools.map((tool) => tool.name),
    [
      'json_format',
      'json_validate',
      'regex_test',
      'base64',
      'hash',
      'uuid',
      'jwt_decode',
      'cron_explain',
    ],
  );
});
test('MCP json_format', async (t) => {
  const result = await call(client(t), 'json_format', { json: '{"a":1}' });
  assert.equal(result.content[0].text, '{\n  "a": 1\n}');
});
test('MCP regex timeout', async (t) => {
  const start = Date.now();
  const result = await call(client(t), 'regex_test', {
    pattern: '(a+)+$',
    text: 'a'.repeat(100) + '!',
  });
  assert.equal(result.content[0].text, 'Pattern took too long');
  assert.equal(result.isError, true);
  assert.ok(Date.now() - start < 5000);
});
test('MCP base64 round trip', async (t) => {
  const send = client(t);
  const encoded = await call(send, 'base64', { mode: 'encode', text: 'hello 🌍' });
  const decoded = await call(send, 'base64', {
    mode: 'decode',
    text: encoded.content[0].text,
  });
  assert.equal(decoded.content[0].text, 'hello 🌍');
});
test('MCP sha256', async (t) => {
  const result = await call(client(t), 'hash', { text: 'abc' });
  assert.equal(
    result.content[0].text,
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});
test('MCP UUID v7 format', async (t) => {
  const result = await call(client(t), 'uuid', { version: 'v7' });
  assert.match(
    result.content[0].text,
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});
test('MCP JWT decoding', async (t) => {
  const result = await call(client(t), 'jwt_decode', {
    token: 'eyJhbGciOiJub25lIn0.eyJleHAiOjF9.',
  });
  assert.match(result.content[0].text, /Signature not verified/);
});
test('MCP cron explanation', async (t) => {
  const result = await call(client(t), 'cron_explain', {
    expression: '*/15 9-17 * * 1-5',
  });
  assert.match(result.content[0].text, /Next run times/);
});
