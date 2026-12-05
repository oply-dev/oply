#!/usr/bin/env node
import { createBridge } from '../lib/server.mjs';
import { detect } from '../lib/run.mjs';
import { startMcp } from '../lib/mcp.mjs';
const args = process.argv.slice(2);
const command = args[0] && !args[0].startsWith('-') ? args.shift() : 'serve';
if (command === 'mcp') {
  if (args.length) {
    console.error('Unexpected arguments');
    process.exitCode = 1;
  } else startMcp();
} else if (command === 'serve') {
  try {
    const opts = { allowOrigins: [] };
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === '--keep-env-keys') opts.keepEnvKeys = true;
      else if (arg === '--enable-grok') opts.enableGrok = true;
      else if (['--port', '--timeout', '--allow-origin'].includes(arg)) {
        const value = args[++i];
        if (value === undefined) throw Error(`Missing value for ${arg}`);
        if (arg === '--allow-origin') opts.allowOrigins.push(value);
        else {
          const n = Number(value);
          if (
            !Number.isFinite(n) ||
            n <= 0 ||
            (arg === '--port' && (!Number.isInteger(n) || n > 65535))
          )
            throw Error(`Invalid ${arg}`);
          opts[arg === '--port' ? 'port' : 'timeoutMs'] =
            arg === '--timeout' ? n * 1000 : n;
        }
      } else if (arg === '--help') {
        console.log(
          'Usage: oply-bridge [serve] [--port N] [--timeout seconds] [--allow-origin origin] [--keep-env-keys] [--enable-grok]\n       oply-bridge mcp',
        );
        process.exit(0);
      } else throw Error(`Unknown argument: ${arg}`);
    }
    const bridge = createBridge(opts);
    bridge.server.on('error', (e) => {
      console.error(`Bridge error: ${e.message}`);
      process.exitCode = 1;
    });
    bridge.server.on('listening', async () => {
      const found = await detect(undefined, { grok: !!opts.enableGrok });
      if (opts.enableGrok)
        console.log('Grok CLI enabled. Oply could not verify that its tools are off; it may read local files if a prompt asks it to.');
      console.log(
        `Oply Bridge listening at ${bridge.url}\nDetected CLIs: ${found.map((p) => p.id).join(', ') || 'none'}\nPairing code: ${bridge.code()}
Open https://oply.dev/#/ai, choose 'Use my subscription' and enter this code.`,
      );
    });
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
} else {
  console.error(`Unknown command: ${command}`);
  process.exitCode = 1;
}
