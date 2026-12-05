import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, readFile, access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, delimiter, isAbsolute } from 'node:path';

const names = { claude: 'Claude Code', codex: 'Codex', grok: 'Grok' };
export async function detect(pathEnv = process.env.PATH || '', { grok = true } = {}) {
  const found = [];
  for (const [id, label] of Object.entries(names)) {
    if (id === 'grok' && !grok) continue;
    // Relative PATH entries (such as '.') could let a file in the launch directory shadow the real CLI.
    for (const dir of pathEnv.split(delimiter).filter((d) => d && isAbsolute(d))) {
      let hit;
      for (const suffix of process.platform === 'win32' ? ['', '.cmd', '.exe'] : ['']) {
        const candidate = join(dir, id + suffix);
        try {
          await access(candidate, constants.X_OK);
          hit = candidate;
          break;
        } catch {}
      }
      if (hit) {
        found.push({ id, label, installed: true, command: hit });
        break;
      }
    }
  }
  return found;
}
// Only these variables reach the CLI. Everything else (cloud tokens, SSH agent sockets,
// API keys) stays in the bridge process. The CLIs find their own logins through HOME.
const ENV_ALLOW = new Set([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TERM', 'TMPDIR', 'TMP', 'TEMP', 'TZ',
  'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'PATHEXT', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH',
]);
const KEY_NAMES = [
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'XAI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENROUTER_API_KEY',
];
// Each CLI also gets its own login and config variables, and no other CLI's.
// CLAUDE_CODE_OAUTH_TOKEN is a Claude subscription login (from `claude setup-token`), not an API key.
const LOGIN_ENV = {
  claude: ['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN'],
  codex: ['CODEX_HOME'],
  grok: ['GROK_HOME'],
};
export function childEnv(source, { keepEnvKeys = false, pathEnv, provider } = {}) {
  const env = {};
  const own = LOGIN_ENV[provider] || [];
  for (const [k, v] of Object.entries(source)) {
    const up = k.toUpperCase();
    if (ENV_ALLOW.has(up) || own.includes(up) || up.startsWith('LC_') || up.startsWith('XDG_')) env[k] = v;
    // Keys pass only with --keep-env-keys, so a subscription login is not silently billed to an API key.
    else if (keepEnvKeys && KEY_NAMES.includes(up)) env[k] = v;
  }
  if (pathEnv !== undefined) env.PATH = pathEnv;
  return env;
}
const redact = (s) =>
  s.replace(
    /(?:sk-|xai-)[A-Za-z0-9_-]+|AIza[A-Za-z0-9_-]+|\b(?:[A-Fa-f0-9]{33,}|[A-Za-z0-9+/_=-]{33,})\b/g,
    '[REDACTED]',
  );
export async function run(
  provider,
  prompt,
  { timeoutMs = 120000, keepEnvKeys = false, pathEnv, signal } = {},
) {
  const dir = await mkdtemp(join(tmpdir(), 'oply-bridge-'));
  try {
    const env = childEnv(process.env, { keepEnvKeys, pathEnv, provider: provider.id });
    const last = join(dir, 'last.txt');
    let args;
    if (provider.id === 'claude')
      args = [
        '-p',
        '--output-format',
        'text',
        '--max-turns',
        '1',
        // No tools, no MCP servers, no user or project settings: the model can only answer
        // in text, so pasted page text cannot steer it into reading local files.
        '--tools',
        '',
        '--strict-mcp-config',
        '--setting-sources',
        '',
        '--disallowedTools',
        'Bash,Edit,Write,Read,Glob,Grep,WebFetch,WebSearch,NotebookEdit,Task',
      ];
    else if (provider.id === 'codex')
      args = [
        'exec',
        '--skip-git-repo-check',
        '--ignore-user-config',
        '--ignore-rules',
        '--sandbox',
        'read-only',
        // Turn off every tool Codex has, so it can only answer in text.
        ...['shell_tool', 'unified_exec', 'apps', 'plugins', 'browser_use', 'computer_use', 'in_app_browser']
          .flatMap((f) => ['--disable', f]),
        '-c',
        'web_search="disabled"',
        '--color',
        'never',
        '-C',
        dir,
        '--output-last-message',
        last,
        '-',
      ];
    else {
      const file = join(dir, 'prompt.txt');
      await writeFile(file, prompt);
      args = [
        '--no-auto-update',
        '--prompt-file',
        file,
        '--output-format',
        'plain',
        '--cwd',
        dir,
        '--max-turns',
        '1',
      ];
    }
    return await new Promise((resolve) => {
      let child,
        stdout = '',
        stderr = '',
        bytes = 0,
        reason;
      // Kill the process group as well, so CLI subprocesses cannot outlive a timeout.
      const finishKill = () => {
        if (!child?.pid) return;
        try {
          if (process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch {
          try {
            child.kill('SIGKILL');
          } catch {}
        }
      };
      try {
        child = spawn(provider.command, args, {
          cwd: dir,
          env,
          shell: false,
          detached: process.platform !== 'win32',
          stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch (e) {
        resolve({ error: 'cli_failed', detail: redact(e.message).slice(-500) });
        return;
      }
      const timer = setTimeout(() => {
        reason = 'timeout';
        finishKill();
      }, timeoutMs);
      // If the page goes away, stop the CLI instead of letting it run to the timeout.
      const onAbort = () => {
        reason ||= 'aborted';
        finishKill();
      };
      if (signal?.aborted) onAbort();
      else signal?.addEventListener('abort', onAbort, { once: true });
      const collect = (which, chunk) => {
        bytes += chunk.length;
        if (bytes > 1024 * 1024) {
          reason ||= 'output_limit';
          finishKill();
          return;
        }
        if (which === 'out') stdout += chunk.toString();
        else stderr += chunk.toString();
      };
      child.stdout.on('data', (c) => collect('out', c));
      child.stderr.on('data', (c) => collect('err', c));
      child.on('error', (e) => {
        stderr += e.message;
      });
      child.stdin.on('error', () => {});
      child.stdin.end(provider.id === 'grok' ? undefined : prompt);
      child.on('close', async (code) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (reason) return resolve({ error: reason });
        if (code !== 0)
          return resolve({ error: 'cli_failed', detail: redact(stderr).slice(-500) });
        if (provider.id === 'codex') {
          try {
            if ((await stat(last)).size > 1024 * 1024) return resolve({ error: 'output_limit' });
            stdout = (await readFile(last)).toString();
          } catch {}
        }
        resolve({ text: stdout });
      });
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
