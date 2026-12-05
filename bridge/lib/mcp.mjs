import readline from 'node:readline';
import { tools } from './tools.mjs';
export function startMcp(input = process.stdin, output = process.stdout) {
  const send = (obj) => output.write(JSON.stringify(obj) + '\n');
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    let msg;
    // Local stdio only, but still refuse very large messages.
    if (line.length > 2 * 1024 * 1024) {
      send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } });
      return;
    }
    try {
      msg = JSON.parse(line);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      send({
        jsonrpc: '2.0',
        id: msg?.id ?? null,
        error: { code: -32600, message: 'Invalid Request' },
      });
      return;
    }
    const hasId = Object.hasOwn(msg, 'id');
    if (!hasId) return;
    let result;
    if (msg.method === 'initialize') {
      const requested = msg.params?.protocolVersion;
      result = {
        protocolVersion: ['2025-06-18', '2025-03-26', '2024-11-05'].includes(requested)
          ? requested
          : '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'oply', version: '0.1.0' },
      };
    } else if (msg.method === 'ping') result = {};
    else if (msg.method === 'tools/list')
      result = {
        tools: tools.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      };
    else if (msg.method === 'tools/call') {
      const tool = tools.find((t) => t.name === msg.params?.name);
      if (!tool)
        result = { content: [{ type: 'text', text: 'Unknown tool' }], isError: true };
      else
        try {
          const text = await tool.run(msg.params?.arguments ?? {});
          result = { content: [{ type: 'text', text: String(text) }] };
          if (String(text).startsWith('Error:') || text === 'Pattern took too long')
            result.isError = true;
        } catch (e) {
          result = {
            content: [{ type: 'text', text: `Error: ${e.message}` }],
            isError: true,
          };
        }
    } else {
      send({
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32601, message: 'Method not found' },
      });
      return;
    }
    send({ jsonrpc: '2.0', id: msg.id, result });
  });
  return rl;
}
