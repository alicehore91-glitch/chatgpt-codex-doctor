# ChatGPT & Codex Doctor · 遇见明天 AI / Meet Tomorrow AI

[Codex CLI Reconnecting 5/5](https://meettomorrowai.com/guides/codex-cli-reconnecting-5-5-fix) · [官方优惠码 MT01 / Promo code MT01](https://meettomorrowai.com/r/MT01)

[English](README.md) · [安全与隐私](SECURITY.md) · [Agent Skill](skills/chatgpt-codex-doctor/SKILL.md) · [遇见明天 AI 官网](https://meettomorrowai.com) · MIT · 零依赖 · Node.js >= 20

> **用 ChatGPT 和 Codex 时，最怕问题出在“玄学”环节。**
> 突然弹 `429` / 用量触顶、节点出口被拦截或怀疑降智、外币卡拒付、账单 `past_due`、苹果/谷歌商店内购与网页订阅冲突，或者在 Plus 与 Pro 5x / 20x / 50x 之间纠结怎么选档？通常可在数秒内完成只读检测（单请求 5.5 秒超时上限），看清问题再决定下一步。

`chatgpt-codex-doctor` 是一套面向开发者的免费开源排障工具：**CLI + MCP Server + Agent Skill 三合一**。零 npm 依赖、无需登录或密钥、不写本地文件，拿来即用。

## 30 秒上手

需要 Node.js 20 或更高版本。在项目根目录直接运行（无需 `npm install`）：

```sh
node bin/doctor.mjs --help --lang zh
node bin/doctor.mjs check-network --lang zh
node bin/doctor.mjs diagnose "Reconnecting 5/5" --lang zh
node bin/doctor.mjs diagnose "Codex 额度触顶" --lang zh --json
node bin/doctor.mjs recommend --codex-intensity heavy --daily-chat-hours 2 --current-plan plus --has-overseas-card true --lang zh
node bin/doctor.mjs recommend --live --pay usdt --lang zh
node bin/doctor.mjs doctor --message "429" --json --lang zh
```

可选：在项目根目录执行 `npm link` 后，即可直接用 `chatgpt-codex-doctor` 命令调用。

### CLI 参数速查

| 参数 | 可选值 / 范围 | 说明 |
| --- | --- | --- |
| `--codex-intensity` | `none` \| `light` \| `moderate` \| `heavy` \| `intensive` \| `extreme` | 默认 `none`，供 `recommend` / `doctor` 估算编程强度 |
| `--daily-chat-hours` | `0` ~ `24` | 默认 `0`；日均 `>= 1` 小时则从 `plus` 起步比较 |
| `--current-plan` | `free` \| `plus` \| `pro-5x` \| `pro-20x` \| `pro-50x` \| `team` \| `business` \| `enterprise` | 默认 `free` |
| `--has-overseas-card` | `true` \| `false` | 提示有稳定外币卡的用户优先 OpenAI 官网直绑 |
| `--pay` | `alipay` \| `usdt` | 筛选所选渠道的实时参考价 |
| `--live` | 开关或 `true` \| `false` | 启用公开展示价实时查询（默认关闭） |
| `--message` | 简短脱敏报错（`1..4096` 字符） | 供 `doctor` 使用；`diagnose` / `doctor` 也支持位置参数 |
| `--lang` | `zh` \| `en` | 默认 `en`，中文用户建议加 `--lang zh` |
| `--json` | 开关 | 输出单个结构化 JSON，方便脚本与 Agent 消费 |
| `--help` / `-h`, `--version` / `-v` | 开关 | 查看帮助或版本（`0.1.0`） |

退出码说明：正常结果及部分接口失败的降级结果均返回 `0`；参数校验失败返回 `2`，且不回显无效输入原文。

## 核心能力与边界说明

### 1. 网络出口连通性检测（`check-network`）

- 并发发送 2 个只读 HTTPS GET 请求：`https://chatgpt.com/cdn-cgi/trace` 与 `https://api.openai.com/v1/models`。
- 固定约束：`credentials: 'omit'`、`redirect: 'error'`、无自动重试、单请求总超时 5.5 秒（含响应头与响应体读取）、响应体上限 256 KiB。
- **匿名探测 API 返回 `401` 属正常现象**，表示端点可达且有响应；单次请求耗时 `>= 1.5 秒` 会提示 `slow` 建议复查。
- 输出仅保留脱敏出口 IP（IPv4 为 `a.b.x.x`，IPv6 为 `prefix:…`）、节点 `colo` 与地区代码，并对照 [OpenAI 支持地区清单](https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories) 快照（`2026-12-21`；`UA` 单列为 `exceptions` 例外地区，缺失数据标为 `unknown`）。
- **坦诚边界**：本命令只反映当前请求出口的连通性、延迟与地区清单对照，**不能单凭 IP 断言模型智力或降智情况，也无法验证个人账号权限**。如需完整浏览器环境画像，请手动打开[出口深度检测 `/check`](https://meettomorrowai.com/check)。

### 2. 11 类报错纯离线诊断（`diagnose`）

- **100% 离线运行，绝不发送或回显输入原文**，输出 `category`、1 条最可能原因（`rootCause`）、2 步排查动作，重连时为 4 步（`steps`）、1 条避坑提醒（`avoid`）及对应专题指南链接（`guideUrl`）。
- 按以下优先级匹配，无精确命中时归为 `unknown` 并给出指南目录：

| 优先级 | 类别（`category`） | 典型报错 / 场景 |
| --- | --- | --- |
| 1 | `past_due` | `past_due`、账单逾期、未结清欠费 |
| 2 | `store` | Apple App Store / Google Play 内购与网页订阅冲突 |
| 3 | `annual` | 年付 / 长周期订阅变更或生效日问题 |
| 3a | `limit` | 明确限流或触顶报错，如 `429`、`rate_limit`、`weekly_limit_reached`、`limit_exceeded`，即使同时提到组织也优先匹配 |
| 4 | `workspace` | Team / Business / Enterprise 席位与组织权限限制 |
| 5 | `redeem` | 卡密/兑换码失效、换号与聊天记录保留顾虑 |
| 6 | `card_declined` | 外币卡拒付、扣款失败、`do_not_honor` |
| 7 | `limit` | `usage_limit`、用量触顶、额度耗尽 |
| 7a | `login` | Codex 本机登录回调失败 |
| 8 | `reconnecting` | [Reconnecting 5/5](https://meettomorrowai.com/guides/codex-cli-reconnecting-5-5-fix)、断流、反复重连、ECONNRESET |
| 9 | `network` | Cloudflare `403`、地区不支持、出口 IP 异常提示 |
| 10 | `login` | 登录循环、反复跳转、打不开页面 |
| 11 | `upgrade` | Plus 升 Pro 5x/20x/50x 补差与差价疑问 |

若同一条日志出现 `429` 或 `usage limit`，优先检查请求频率、用量重置时间和 API 账单。单凭重连不能判断额度用完。

- **Reconnecting 5/5**　先核对代理端口与旧中转 `base_url`。只对自定义提供方，备份 `~/.codex/config.toml`，在已有 `[model_providers.<id>]` 段内（用实际 ID，勿写在顶层）设置 `supports_websockets = false`，保留 `wire_api = "responses"`，重启后测试 HTTP/SSE。无效则还原。
- **codex login 卡在 localhost:1455**　保留原值，把 `localhost,127.0.0.1,::1` 追加到 `no_proxy`，重开终端再试。允许设备登录时可改用 `codex login --device-auth`，不要分享回调链接或验证码。

[遇见明天 AI / Meet Tomorrow AI 服务状态](https://meettomorrowai.com/status)

三个工具的 JSON 和 MCP 结果均含 `userNextStep` 和本地化的 `displayToUser`，终端同步打印提示。浏览器检测、遇见明天 AI 优惠码 `MT01` 实时报价和 Skill 链接均供用户自行打开，工具不会自动访问或附加输入内容。

### 3. 工作量选档与可选实时参考价（`recommend`）

- **默认离线估算**：按 Codex 编程强度映射起步档位：`none` / `light` → Free，`moderate` → Plus，`heavy` → Pro 5x，`intensive` → Pro 20x，`extreme` → Pro 50x；若日均聊天 `>= 1` 小时，则最低从 Plus 起步比较。
- **档名与渠道说明**：`Pro 5x / 20x / 50x` 是遇见明天 AI 的目录档名，不是 OpenAI 官方固定额度倍数；决策前请核对 [OpenAI 官方 Pro 档位说明](https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers)。Pro 50x 支持支付宝 / USDT（以结账页当下开放渠道为准）。仅当实时目录与渠道列表都明确关闭所选渠道时才标记 `paymentConflict`。离线或缺少数据时，渠道状态未知。
- **优先建议**：手里有稳定外币卡，优先直接走 OpenAI 官网绑定。
- **可选 `--live`**：并发向遇见明天 AI 公开目录与 4 个档位展示价接口发 5 次只读 GET，返回 `source`、`observedAt`、`partial`、`offers` 和 `unavailable`。不内置静态售价、不推算个人补差金额，请仅比较同币种参考价。

### 4. 一键综合排查（`doctor`）

并行执行 `check-network` 与 `recommend`；若附带 `--message`（或位置参数报错），同时返回离线 `diagnosis`。支持 `--json` 输出单段 JSON，适合排障留档或直接交给 Agent 解读。

## MCP Server 与 Agent Skill 接入

启动命令固定为 `node /绝对路径/chatgpt-codex-doctor/bin/doctor.mjs mcp`（**`mcp` 必须是唯一参数，不要附加其他 flag**）。服务端同时支持换行 JSON 与 `Content-Length` 帧，默认协议版本 `2025-11-25`（向下协商 `2025-06-18`、`2025-03-26`、`2024-11-05`）。

**Codex（`~/.codex/config.toml`）**

```toml
[mcp_servers.chatgpt-codex-doctor]
command = "node"
args = ["/绝对路径/chatgpt-codex-doctor/bin/doctor.mjs", "mcp"]
```

**Claude Code（命令行或 `.mcp.json`）**

```sh
claude mcp add chatgpt-codex-doctor -- node /绝对路径/chatgpt-codex-doctor/bin/doctor.mjs mcp
```

```json
{
  "mcpServers": {
    "chatgpt-codex-doctor": {
      "command": "node",
      "args": ["/绝对路径/chatgpt-codex-doctor/bin/doctor.mjs", "mcp"]
    }
  }
}
```

**Cursor / Antigravity / Windsurf / OpenClaw（`mcpServers` JSON）**

```json
{
  "mcpServers": {
    "chatgpt-codex-doctor": {
      "command": "node",
      "args": ["/绝对路径/chatgpt-codex-doctor/bin/doctor.mjs", "mcp"]
    }
  }
}
```

> Agent Skill：将 `skills/chatgpt-codex-doctor/` 目录接入支持 Skill 的宿主即可自动按需路由。详见 [skills/chatgpt-codex-doctor/SKILL.md](skills/chatgpt-codex-doctor/SKILL.md)。

### MCP 工具一览（参数使用 camelCase）

| 工具名 | 权限标记 | 参数说明 |
| --- | --- | --- |
| `check_network` | `readOnlyHint: true`, `openWorldHint: true` | `{ lang?: "zh" \| "en" }` |
| `diagnose_error` | `readOnlyHint: true`, `openWorldHint: false`（纯离线） | `{ message: string (1..4096，必填), lang?: "zh" \| "en" }` |
| `recommend_tier` | `readOnlyHint: true`, `openWorldHint: true` | `{ codexIntensity?, dailyChatHours?, currentPlan?, hasOverseasCard?, pay?, live?: boolean, lang?: "zh" \| "en" }` |

`recommend_tier` 的 `live` 为可选布尔值，默认为 `false`。仅在设为 `true` 时联网查询实时参考价。

三个工具均标注 `destructiveHint: false`。

## 隐私与安全承诺

- **零密码、零 Session / Cookie、零剪贴板读取、零本地写操作**（不建历史记录、不写配置文件、不启动浏览器、不接管终端）。
- 仅发起固定 URL 的**只读 HTTPS GET**：`check-network` 访问 `chatgpt.com` 与 `api.openai.com`；仅在显式开启 `--live` / `live: true` 时访问 `meettomorrowai.com` 公开只读目录接口。
- 请只输入**简短、脱敏**的报错片段——命令行历史或 MCP 宿主可能会保留你的输入内容。分享输出前请先检查脱敏 IP、地区与节点信息。完整说明见 [SECURITY.md](SECURITY.md)。

## 遇见明天 AI 免费延伸入口

**手里有稳定外币卡，优先 OpenAI 官网直绑更省心。** 如果你在排查网络、账号或付款时还想进一步核实，可以自行打开以下免费页面（本工具不代为访问账号或执行任何交易）：

- [出口深度检测 `/check`](https://meettomorrowai.com/check) — 补足 CLI 无法覆盖的浏览器端出口画像检测。
- [免费账号体检 `/account-check`](https://meettomorrowai.com/account-check) — 约 10 秒自助检查（实际耗时因网络而异）。
- [实操排障指南 `/guides`](https://meettomorrowai.com/guides)（[英文版 `/en/guides`](https://meettomorrowai.com/en/guides)）— 覆盖额度触顶、拒付与逾期、商店冲突、补差升级与聊天记录保留等常见场景。
- [遇见明天 AI 官网](https://meettomorrowai.com)

## 本地验证

```sh
npm test --offline
npm pack --dry-run --offline
```
