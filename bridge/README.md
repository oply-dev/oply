# Oply Bridge

Oply Bridge connects the Oply website to local AI CLIs and provides local developer tools through MCP. It runs your own CLI (Claude Code, Codex, Grok) on your own machine, under your own account and each provider's terms. Oply never sees your credentials; the bridge never reads or exports credential files; the CLI gets only a short allowlist of environment variables (PATH, HOME, locale, and that CLI's own login and config variables such as `CLAUDE_CODE_OAUTH_TOKEN` or `CODEX_HOME`), so API keys, cloud tokens and SSH agent sockets stay out of it and your subscription login is used (`--keep-env-keys` passes the six provider API-key variables through).

Run `npx oply-bridge` (before the npm release: `node bridge/bin/oply-bridge.mjs` from a clone of the repository) and enter the terminal's pairing code on Oply. Options: `--port N` (default 47821), `--timeout seconds` (default 120), repeatable `--allow-origin <origin>` (for example `--allow-origin http://localhost:8000` when you run the site locally), `--keep-env-keys`, and `--enable-grok`. A pairing lasts 12 hours or until Forget on the site calls `/v1/unpair`; the terminal then shows a new code.

The server binds only to 127.0.0.1, checks the Origin allowlist and Host header, uses a one-time pairing code with rotation after five failed attempts, and holds one token in memory. CLI runs have a timeout and an empty temporary working directory; if the page closes the request, the CLI is stopped. The only default allowed origin is https://oply.dev.

Tools are off, so a prompt (which can contain text you pasted from anywhere) cannot make the CLI read your files:

- Claude Code runs with `--tools "" --strict-mcp-config --setting-sources ""` and one turn.
- Codex runs with `--ignore-user-config --ignore-rules --sandbox read-only`, its shell, exec, apps, plugins, browser and computer-use features disabled, and web search off.
- Grok is off by default. `--enable-grok` turns it on, but Oply could not verify a way to turn off the Grok CLI's tools, so only use it with text you trust.

HTTP JSON API: `GET /v1/health`; `POST /v1/pair` with `{ "code": "..." }`; authenticated `GET /v1/providers`; authenticated `POST /v1/unpair`; authenticated `POST /v1/ask` with `{ "provider": "claude", "prompt": "...", "system": "..." }`. Pass the pairing token as `Authorization: Bearer <token>`.

## MCP

Run `npx oply-bridge mcp` for a newline-delimited JSON-RPC stdio server. Claude Desktop (`claude_desktop_config.json`) and Cursor (`.cursor/mcp.json`) configuration:

```json
{"mcpServers":{"oply":{"command":"npx","args":["-y","oply-bridge","mcp"]}}}
```

Claude Code: `claude mcp add oply -- npx -y oply-bridge mcp`

Grok: `grok mcp add oply -- npx -y oply-bridge mcp` (check `grok mcp --help` for your version).

Tools: `json_format`, `json_validate`, `regex_test`, `base64`, `hash`, `uuid`, `jwt_decode`, `cron_explain`. These operate locally without network access.

Not affiliated with Anthropic, OpenAI or xAI.
