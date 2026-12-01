# organic-chemistry-graph-mcp

有机化学机理图解与核验的 MCP 服务器。零依赖，Node ≥ 18（Deno、Bun 也能跑）。

- **分析分子**：SMILES → 分子式、分子量、不饱和度（与共振式写法无关，约定见结果里的 `notes`）、电子总数、逐原子电子账，抓出价键错误；
- **画结构式**：骨架式 SVG（⊕/⊖、孤对、单电子、追踪圈）；
- **反应守恒**：元素 / 电荷 / 电子 / 原子映射号；
- **核验机理**：逐帧电子账 + 守恒 + 按弯箭头推算下一帧的键级变化与每对电子的去向（非键电子增减），与画出的结构对照；
- **生成页面**：单文件、离线可开的交互机理页；
- **查专题**：`list_topics` / `get_topic` / `search` / `fetch`（兼容 ChatGPT 连接器）。

```bash
node server.mjs                              # stdio
node server.mjs --http --port 8848           # Streamable HTTP：/mcp；旧版 SSE：/sse
```

Claude Code 里接入（名字要写在 `--env` 前面：`--env` 能跟多个值，会把后面的名字也当成 `KEY=value`）：

```bash
claude mcp add --scope user organic-chemistry-graph --env OCG_OUTPUT_DIR=/你的目录 -- node /ABS/PATH/mcp/server.mjs
```

Windows PowerShell 里把 `--` 写成带引号的 `'--'`：npm 装的 `claude.ps1` 会把裸的 `--` 当成 PowerShell 自己的参数结束符吞掉（或改用 `claude.cmd`）。

仓库根目录的 `node tools/install.mjs --mcp-only` 会按本机绝对路径打印各家客户端的配置（路径已加好引号；Windows 上默认按 PowerShell 打印，`--shell posix|powershell` 可指定）。

| 环境变量 | 作用 |
|---|---|
| `OCG_OUTPUT_DIR` | 生成的 HTML / SVG 写到哪里（默认 `~/OrganicChemistryGraph`）。`output_path` / `save_path` 必须落在这个目录里（相对路径以它为基准），指到目录外的路径、`..`、经符号链接逃出去的写法都会被拒绝 |
| `OCG_ALLOW_ANY_PATH` | `1` 时允许 `output_path` / `save_path` 指向 `OCG_OUTPUT_DIR` 以外（只建议本机 stdio 使用） |
| `OCG_TOKEN` | HTTP 模式的令牌：请求头 `Authorization: Bearer <令牌>`，或地址里的 `?token=<令牌>`（claude.ai、ChatGPT 这类不能自定义请求头的平台用后者；SSE 会把它带进返回的 `/messages` 地址）。除健康检查 `/`、`/health` 外都要过令牌（设了令牌时，不带令牌访问健康检查只回 `{"ok":true}`，不回版本与工具列表）。公网暴露时必须设置 |
| `OCG_HTTP_WRITE` | `1` 时 HTTP 模式也写文件（默认只把 HTML / SVG 放在返回结果里） |
| `OCG_ALLOWED_HOSTS` | 没设 `OCG_TOKEN` 时 HTTP 模式接受的 `Host`，逗号分隔（`mcp.example.com`、`*.trycloudflare.com`、`host:8443`；`*` 不检查）。没设令牌、监听本机地址时默认只接受 `127.0.0.1` / `localhost` / `[::1]` 加本端口，其余 403（防 DNS 重绑定）。**设了 `OCG_TOKEN` 就不检查 `Host`**，隧道 / 反向代理的外部域名直接可用（见 [`docs/platforms.md`](../docs/platforms.md) 第 4 节） |
| `OCG_TOOL_TIMEOUT_MS` | 重计算工具（`analyze_molecule`、`render_structure`、`check_reaction`、`verify_mechanism`、`build_mechanism_page`）单次调用的时限，毫秒，默认 `15000`。这些工具在 worker 线程里跑，超时就终止该线程并返回 `isError`，服务器其余部分不受影响 |
| `OCG_ALLOWED_ORIGINS` | 允许跨域调用的浏览器来源，逗号分隔（`*` 任意来源）。默认只放行本机来源（localhost、127.x.x.x、[::1]，任意端口）；不带 `Origin` 的请求（命令行客户端、平台的服务器端连接器）不受影响 |

写文件：`build_mechanism_page` / `render_structure` 遇到同名文件默认报错、原文件不动，确认覆盖要传 `overwrite: true`。

输入上限（超出时工具直接返回错误）：SMILES ≤ 500 字符、反应 SMILES ≤ 2000 字符、`render_structure` 与机理规格里的单个分子 ≤ 150 个原子（`analyze_molecule`、`check_reaction` 只限字符数）；机理规格 ≤ 1,000,000 字符、≤ 60 帧、每帧各类物种 ≤ 30 个、弯箭头 ≤ 60 根、原子总数 ≤ 4000、绘制规模 Σn² ≤ 50,000；HTTP 请求体 ≤ 4 MB（413）、批量请求 ≤ 50 条；排队等计算的调用 > 64 个时回“服务器正忙”。

支持的协议版本：2025-11-25、2025-06-18、2025-03-26、2024-11-05（按客户端请求协商）。

部署：Streamable HTTP（`/mcp`）无状态，可以放在多实例负载均衡或无服务器平台后面；旧版 SSE（`/sse` + `/messages`）的会话记在进程内存里，且要保持长连接，只能单实例（或粘性会话）部署。

各家平台（Claude、ChatGPT、Codex、Cursor、VS Code、Gemini CLI、Windsurf、Cline、Zed、Trae、通义灵码、Qoder、CodeBuddy、文心快码、Kimi、Cherry Studio、Dify、扣子、百炼、魔搭……）的配置见 [`../docs/platforms.md`](../docs/platforms.md)。

`lib/` 是仓库根目录 `core/` 的副本、`docs/` 与 `catalog.json` 由 `node tools/sync.mjs` 生成，不要直接改。
