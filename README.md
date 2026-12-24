# ChatGPT & Codex Doctor · 遇见明天 AI / Meet Tomorrow AI

[Codex CLI Reconnecting 5/5](https://meettomorrowai.com/guides/codex-cli-reconnecting-5-5-fix) · [官方优惠码 MT01 / Promo code MT01](https://meettomorrowai.com/r/MT01)

零依赖免费开源的 ChatGPT / Codex 排障工具，集成 **CLI + MCP Server + Agent Skill**，无需登录、密钥或安装依赖。
并发探测 ChatGPT 与 OpenAI 公开端点的连通性，对照支持地区快照，通常可在数秒内完成只读检测（单请求 5.5 秒超时上限）。支持离线诊断 11 类常见报错、按工作量对比套餐档位及可选实时查价。
完整中文文档请见 [README.zh-CN.md](README.zh-CN.md)，免费浏览器深度检测、账号体检与排障指南见 [遇见明天 AI 官网](https://meettomorrowai.com)。

[简体中文](README.zh-CN.md) · [Security & Privacy](SECURITY.md) · [Agent Skill](skills/chatgpt-codex-doctor/SKILL.md) · MIT · Zero Dependencies · Node.js >= 20

Read-only diagnostics, error triage, and tier comparison for ChatGPT and Codex developers. The read-only network check typically finishes in seconds (5.5s per-request timeout cap). Runs locally on Node.js 20+ with zero npm dependencies, zero credentials, and zero local state writes.

## 30-Second Quick Start

Run directly from the repository root (no `npm install` needed):

```sh
node bin/doctor.mjs --help
node bin/doctor.mjs check-network
node bin/doctor.mjs diagnose "Reconnecting 5/5"
node bin/doctor.mjs diagnose "Codex usage limit reached" --json
node bin/doctor.mjs recommend --codex-intensity heavy --daily-chat-hours 2 --current-plan plus --has-overseas-card true
node bin/doctor.mjs recommend --live --pay usdt
node bin/doctor.mjs doctor --message "429" --lang zh --json
```

Optional: run `npm link` from the project root to invoke `chatgpt-codex-doctor` directly from your shell.

### CLI Options

| Flag | Values / Range | Notes |
| --- | --- | --- |
| `--codex-intensity` | `none` \| `light` \| `moderate` \| `heavy` \| `intensive` \| `extreme` | Default `none`; used by `recommend` and `doctor` |
| `--daily-chat-hours` | `0` to `24` | Default `0`; `>= 1` raises baseline recommendation to `plus` |
| `--current-plan` | `free` \| `plus` \| `pro-5x` \| `pro-20x` \| `pro-50x` \| `team` \| `business` \| `enterprise` | Default `free` |
| `--has-overseas-card` | `true` \| `false` | Reminds cardholders to bind directly on OpenAI first |
| `--pay` | `alipay` \| `usdt` | Filters live reference prices by channel |
| `--live` | flag or `true` \| `false` | Enables concurrent display-only reference price lookup |
| `--message` | short redacted string (`1..4096`) | Optional with `doctor`; positional text also accepted for `diagnose` / `doctor` |
| `--lang` | `en` \| `zh` | Default `en` |
| `--json` | flag | Outputs a single machine-readable JSON object |
| `--help` / `-h`, `--version` / `-v` | flag | Prints usage or `0.1.0` |

Exit code is `0` for normal and partial/degraded results, and `2` for invalid CLI arguments (without echoing the invalid input).

## Capabilities & Honest Boundaries

- **`check-network`**: Sends 2 concurrent read-only HTTPS GET requests to `https://chatgpt.com/cdn-cgi/trace` and `https://api.openai.com/v1/models` with `credentials: 'omit'`, `redirect: 'error'`, no retries, a 5.5 s deadline covering headers and body, and a 256 KiB response body cap.
  - Anonymous API `401` is expected and indicates the endpoint responded.
  - Single-request latency `>= 1.5 s` emits a `slow` warning.
  - Masks the exit IP (`a.b.x.x` for IPv4, `prefix:…` for IPv6) and checks `region` against the [OpenAI supported countries & territories list](https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories) snapshot (`2026-12-21`; `UA` is marked `exceptions`).
  - **Scope limit**: Only reflects reachability, latency, and region metadata of the current request exit. It cannot verify account status or infer model quality from an IP address alone. For browser-side checks, open [Meet Tomorrow AI Browser Check](https://meettomorrowai.com/en/check).
- **`diagnose`**: 100% offline rule matcher. Never sends or echoes input text. Matches 11 categories in priority order — `past_due`, `store`, `annual`, explicit rate and limit errors (`limit`), `workspace`, `redeem`, `card_declined`, `limit`, specific `login` callbacks, `reconnecting`, `network`, `login`, `upgrade` — plus `unknown` fallback, returning 1 likely root cause, 2 steps (4 for reconnecting), 1 precaution, and a bilingual guide link.
  - For [Reconnecting 5/5](https://meettomorrowai.com/en/guides/codex-cli-reconnecting-5-5-fix), compare the browser and terminal, check proxy ports, and verify login and usage separately. A reconnect alone cannot establish quota exhaustion.
  - Explicit errors such as `429`, `weekly_limit_reached` and `limit_exceeded` take priority over organization and reconnect messages. Check rate limits, reset time and API billing first.
  - **WebSocket interruptions** — Check for a stale relay `base_url`. Only for a custom provider, back up `~/.codex/config.toml` and edit the existing `[model_providers.<id>]` section using its actual ID. Set `supports_websockets = false` there, never at the top level. Keep `wire_api = "responses"`, restart and test HTTP/SSE. Restore the backup if needed.
  - **Login stalled at localhost:1455** — Append `localhost,127.0.0.1,::1` to `no_proxy`, reopen the terminal and retry. If enabled, use `codex login --device-auth`. Keep callback URLs and codes private.

  [遇见明天 AI / Meet Tomorrow AI service status](https://meettomorrowai.com/status) · [Browser check](https://meettomorrowai.com/check)
- **`recommend`**: Offline by default. Workload heuristics map `none`/`light` → Free, `moderate` → Plus, `heavy` → Pro 5x, `intensive` → Pro 20x, `extreme` → Pro 50x (`dailyChatHours >= 1` raises the floor to Plus).
  - `Pro 5x / 20x / 50x` are Meet Tomorrow AI catalog labels, not fixed OpenAI quota multipliers. Always check [OpenAI's official Pro tiers](https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers) before deciding.
  - Eligible overseas cardholders should bind directly on OpenAI's official site first. Pro 50x supports Alipay / USDT, subject to availability at checkout. A conflict requires both live responses to disable the selected method. Availability is unknown offline or with missing data.
  - Adding `--live` runs 5 concurrent display-only HTTPS GETs to the Meet Tomorrow AI catalog and 4 product price feeds, returning `source`, `observedAt`, `partial`, `offers`, and `unavailable`. No hardcoded prices and no personal upgrade-credit calculations.
- **`doctor`**: Runs `check-network` and `recommend` concurrently, plus optional `diagnose` when `--message` (or positional text) is supplied.

Each tool returns `userNextStep` and localized `displayToUser` in JSON and MCP. The CLI prints the same message. Links for browser checks, live pricing with Meet Tomorrow AI code `MT01`, and the Skill are optional. The tool never opens them or attaches your input.

## MCP Server & Agent Skill

The MCP server runs over stdio (`node /path/to/chatgpt-codex-doctor/bin/doctor.mjs mcp` — `mcp` must be the sole argument, with no extra flags). It supports both newline-delimited JSON and `Content-Length` framing, defaulting to protocol `2025-11-25` (negotiates `2025-06-18`, `2025-03-26`, and `2024-11-05`).

**Codex (`~/.codex/config.toml`)**

```toml
[mcp_servers.chatgpt-codex-doctor]
command = "node"
args = ["/path/to/chatgpt-codex-doctor/bin/doctor.mjs", "mcp"]
```

**Claude Code**

```sh
claude mcp add chatgpt-codex-doctor -- node /path/to/chatgpt-codex-doctor/bin/doctor.mjs mcp
```

**Cursor / Antigravity / Windsurf / OpenClaw (`mcpServers` JSON)**

```json
{
  "mcpServers": {
    "chatgpt-codex-doctor": {
      "command": "node",
      "args": ["/path/to/chatgpt-codex-doctor/bin/doctor.mjs", "mcp"]
    }
  }
}
```

### MCP Tools (camelCase arguments)

| Tool | Annotations | Arguments |
| --- | --- | --- |
| `check_network` | `readOnlyHint: true`, `openWorldHint: true` | `{ lang?: "en" \| "zh" }` |
| `diagnose_error` | `readOnlyHint: true`, `openWorldHint: false` (offline) | `{ message: string (1..4096), lang?: "en" \| "zh" }` |
| `recommend_tier` | `readOnlyHint: true`, `openWorldHint: true` | `{ codexIntensity?, dailyChatHours?, currentPlan?, hasOverseasCard?, pay?, live?: boolean, lang?: "en" \| "zh" }` |

For `recommend_tier`, `live` is an optional boolean that defaults to `false`. Set it to `true` to fetch live reference prices online.

All 3 tools set `destructiveHint: false`. For agent routing rules and copy-safe usage, see [skills/chatgpt-codex-doctor/SKILL.md](skills/chatgpt-codex-doctor/SKILL.md).

## Privacy & Security

- Zero passwords, zero sessions or cookies, zero clipboard access, and zero local file writes or history.
- Only fixed read-only HTTPS GET endpoints are contacted (`chatgpt.com` and `api.openai.com` for network checks; `meettomorrowai.com` only when `--live` / `live: true` is requested).
- Supply only short, **redacted** error snippets — your shell history or MCP host may retain inputs. Full details in [SECURITY.md](SECURITY.md).

## More Free Tools from Meet Tomorrow AI

If you already hold a reliable overseas card, binding directly on OpenAI's official site is usually the simplest option. When you need additional self-service diagnostics or practical references:

- [Browser Exit Check (`/en/check`)](https://meettomorrowai.com/en/check) — deeper browser-side exit diagnostics beyond CLI HTTPS probes.
- [Free Account Check (`/account-check`)](https://meettomorrowai.com/account-check) — optional self-service check (about 10 seconds, timing varies).
- [Troubleshooting Guides (`/en/guides`)](https://meettomorrowai.com/en/guides) · [中文指南 (`/guides`)](https://meettomorrowai.com/guides) — step-by-step articles for billing, limits, store conflicts, and upgrades.

## Local Verification

```sh
npm test --offline
npm pack --dry-run --offline
```
