# Repo Insight · 项目契约（API & 数据模型）

> 本文件是前后端**唯一事实来源**。任何一方需要改动，先在共享任务板提出，由 Lead 更新本文件。

## 一、产品定位

**Repo Insight** 是一个「技术趋势雷达」：自动抓取 GitHub 近期热门仓库，聚类成**趋势方向**，用**热力图**直观展示各方向的热度，并可一键把报告**推送到飞书群**。

一句话流程：

```
GitHub API 抓取  →  主题聚类 + 热度评分  →  SQLite 落库  →  Web 热力图展示
                                                    ↓
                                              飞书机器人推送
```

## 二、核心概念

| 概念 | 说明 |
|---|---|
| **Snapshot（快照）** | 一次抓取任务的完整结果，含时间窗口、仓库列表、生成的方向聚类 |
| **Repo（仓库）** | 从 GitHub 抓到的单个仓库记录 |
| **Trend（趋势方向）** | 由关键词规则把仓库归类到「方向」上，并计算热度分 |
| **Heatmap（热力图）** | 方向 × 时间窗口 的二维热度矩阵 |
| **Push（推送）** | 一次飞书推送记录 |

## 三、时间窗口（window）

固定三个，前后端共用字符串枚举：

- `7d` — 最近 7 天新建的高星仓库（信号最快）
- `30d` — 最近 30 天
- `90d` — 最近 90 天（趋势更稳）

## 四、趋势方向分类规则（服务端内置）

分类基于仓库的 `name + description + topics + language` 文本匹配关键词，**一个仓库可命中多个方向**（允许重复计数），命中权重写入 `matched_keywords`。

方向定义（id 与名称固定，前端配色按 id 映射）：

| id | 名称 | 关键词（不区分大小写，任一命中即归类） |
|---|---|---|
| `ai-agent` | AI Agent 与自主任务 | agent, agents, autonomous, autoloop, computer-use, browser-use, swarm, orchestration |
| `ai-coding` | AI 编程与代码生成 | coding, codegen, copilot, code review, refactor, coder, swe, pair programming, cli agent |
| `llm-infra` | 大模型与推理基础设施 | llm, inference, vllm, quantization, gguf, serving, fine-tune, training, transformer, kernel, cuda |
| `mcp` | MCP 与工具协议 | mcp, model context protocol, tool protocol, function calling, tool calling |
| `rag` | 检索增强与知识库 | rag, retrieval, embedding, vector, knowledge base, semantic search, index |
| `local-ai` | 本地 / 端侧 AI | local, on-device, offline, edge, wasm, embedded, llama.cpp, ollama |
| `multimodal` | 多模态与生成式媒体 | multimodal, image, video, audio, speech, diffusion, tts, asr, vision, 3d, blender |
| `rust-rewrite` | Rust 重写与系统性能 | rust, rewrite, performance, profiling, hot path, zero-copy, native |
| `devtools` | 开发工具与效率 | devtools, ide, editor, linter, formatter, build, bundler, debugger, vscode, plugin |
| `infra-platform` | 云原生与平台工程 | kubernetes, docker, container, ci, cd, deploy, serverless, cloud, terraform, observability |
| `data-stack` | 数据工程与分析 | database, sql, etl, pipeline, analytics, warehouse, clickhouse, postgres, sqlite |
| `security` | 安全与隐私 | security, privacy, cve, exploit, encryption, credential, sandbox, audit |
| `web-frontend` | Web 与前端工程 | react, vue, svelte, nextjs, frontend, css, ui, tailwind, component, web |
| `mobile-client` | 移动与桌面客户端 | ios, android, macos, windows, swift, kotlin, desktop, electron, tauri, app |
| `game-media` | 游戏与互动内容 | game, unity, unreal, emulator, gta, switch, playstation, rendering |
| `hardware-iot` | 硬件与嵌入式 | firmware, driver, iot, embedded, arduino, raspberry, battery, device, kernel module |

> 规则表放在 `server/src/lib/classifier.ts` 的 `TREND_DEFINITIONS` 常量中，前端通过 `GET /api/trends/definitions` 拉取名称与配色，**不要在前端硬编码一份副本**。

## 五、热度评分公式（服务端计算，前端只展示）

```
stars 得分   = log10(stars + 1) * 10
成长得分     = log10(stars / max(ageDays, 1) + 1) * 15      # 日均涨星，体现"最近火"
互动得分     = log10(forks + 1) * 3
方向热度分   = Σ(该方向下仓库得分) ，再归一化到 0~100
仓库热度分   = stars 得分 + 成长得分 + 互动得分
```

归一化：方向热度分 / 该窗口内最高方向热度分 × 100，保留 1 位小数。

## 六、REST API

Base: `/api`。响应统一包裹：

```json
{ "ok": true, "data": ... }
```

错误：

```json
{ "ok": false, "error": { "code": "NOT_FOUND", "message": "人类可读说明" } }
```

### 6.1 `GET /api/health`

```json
{ "ok": true, "data": { "status": "up", "version": "1.0.0", "hasToken": false, "dbRepos": 0 } }
```

### 6.2 `POST /api/ingest` — 触发抓取

请求体（全部可选）：

```json
{ "windows": ["7d", "30d"], "perPage": 100, "minStars": 50 }
```

响应：`{ "ok": true, "data": { "snapshotId": 1, "windows": ["7d","30d"], "repoCount": 287, "durationMs": 4210, "warnings": [] } }`

失败若 GitHub 限流，返回 `ok:false` 且 `error.code = "GITHUB_RATE_LIMIT"`，`error.message` 说明需配置 `GITHUB_TOKEN`。

### 6.3 `GET /api/snapshots` — 快照列表

```json
{ "ok": true, "data": [ { "id": 1, "createdAt": "2026-12-04T13:20:00.000Z", "windows": ["7d","30d","90d"], "repoCount": 287, "source": "github" } ] }
```

按 `createdAt` 倒序，最多 50 条。

### 6.4 `GET /api/snapshots/:id` — 快照详情（仪表盘主接口）

```json
{
  "ok": true,
  "data": {
    "snapshot": { "id": 1, "createdAt": "...", "windows": ["7d","30d","90d"], "repoCount": 287, "source": "github" },
    "trends": [
      {
        "id": "ai-agent",
        "name": "AI Agent 与自主任务",
        "color": "#6366f1",
        "totalStars": 152340,
        "repoCount": 47,
        "heat": 100.0,
        "byWindow": { "7d": 100.0, "30d": 92.4, "90d": 81.2 },
        "topRepos": [
          { "fullName": "owner/name", "stars": 15942, "language": "Rust", "description": "...", "url": "https://github.com/...", "heat": 88.2 }
        ]
      }
    ],
    "languages": [ { "language": "Rust", "count": 42, "stars": 210000 } ],
    "summary": { "topTrendId": "ai-agent", "topTrendName": "AI Agent 与自主任务", "fastestGrowing": "ai-coding", "windowHighlights": { "7d": "ai-agent", "30d": "ai-agent", "90d": "llm-infra" } }
  }
}
```

- `trends` 按 `heat` 倒序，只返回 `repoCount > 0` 的方向。
- `byWindow` 中每个窗口的热度为该方向在该窗口内的归一化分（窗口内独立归一化），无数据则为 `null`。
- 顶层 `topRepos` 包含全部样本按热度排序的前 12 个仓库，可包含未分类项目。每个方向内的 `topRepos` 最多 5 个。
- 快照、方向、语言按不区分大小写的仓库全名跨窗口去重。窗口热度独立计算。
- `releases` 按北京时间的快照日期统计，样本内当天无新增时返回 0。可通过 `GET /api/snapshots/:id/releases?date=YYYY-MM-DD&days=14` 查看指定日期和以该日为终点的时间线。
- `languages` 按 `count` 倒序，最多 12 条。

### 6.5 `GET /api/trends/definitions`

返回方向定义（id / name / color / keywords），供前端图例使用。

### 6.6 `POST /api/push/feishu` — 推送飞书

请求体：

```json
{ "snapshotId": 1, "webhookUrl": "https://open.feishu.cn/open-apis/bot/v2/hook/xxx", "format": "interactive" }
```

- 可传 `mode: "webhook" | "app"` 指定通道。省略时兼容旧调用，显式 webhook URL 优先。
- `webhookUrl` 可省略；省略时读取服务端 `.env` 的 `FEISHU_WEBHOOK`。
- `format`：`interactive`（默认，富文本卡片）| `text`（纯文本）。
- 响应：`{ "ok": true, "data": { "pushed": true, "format": "interactive", "snapshotId": 1, "trendCount": 16 } }`

服务端同时把推送记录写入 `pushes` 表（成功/失败都记）。

### 6.7 `GET /api/pushes` — 推送历史

```json
{ "ok": true, "data": [ { "id": 1, "snapshotId": 1, "createdAt": "...", "status": "success", "format": "interactive", "error": null } ] }
```

## 七、飞书卡片结构（服务端组装）

使用飞书「消息卡片」`interactive` 格式，核心结构：

```json
{
  "msg_type": "interactive",
  "card": {
    "config": { "wide_screen_mode": true },
    "header": {
      "template": "blue",
      "title": { "tag": "plain_text", "content": "🔥 Repo Insight · 技术趋势雷达" }
    },
    "elements": [
      { "tag": "div", "text": { "tag": "lark_md", "content": "**统计窗口**：7d / 30d / 90d\n**仓库样本**：287\n**生成时间**：2026-12-04 21:20" } },
      { "tag": "hr" },
      { "tag": "div", "text": { "tag": "lark_md", "content": "**① AI Agent 与自主任务**  `热度 100.0`\n47 个仓库 · 15.2 万 stars\n[owner/name](https://github.com/owner/name) 等" } },
      { "tag": "hr" },
      { "tag": "note", "elements": [{ "tag": "plain_text", "content": "由 Repo Insight 自动生成 · GitHub 公开数据" }] }
    ]
  }
}
```

- 卡片最多展示 **前 8 个方向**，其余以「另有 N 个方向」结尾。
- 每个方向块包含：方向名、热度分、仓库数、总 stars、Top 1 仓库链接。
- 飞书返回 `{"code":0}` 视为成功；非 0 时把 `msg` 透传到 `error.message`。

## 八、数据库表结构（SQLite，`node:sqlite`）

```sql
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  windows TEXT NOT NULL,        -- JSON 数组字符串
  repo_count INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'github'
);

CREATE TABLE IF NOT EXISTS repos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  stars INTEGER NOT NULL,
  forks INTEGER NOT NULL,
  language TEXT,
  description TEXT,
  url TEXT NOT NULL,
  topics TEXT,                  -- JSON 数组字符串
  created_at TEXT,
  window TEXT NOT NULL,
  heat REAL NOT NULL DEFAULT 0,
  matched_trends TEXT           -- JSON 数组字符串（方向 id）
);

CREATE TABLE IF NOT EXISTS pushes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,         -- success | failed
  format TEXT NOT NULL,
  error TEXT
);

CREATE INDEX IF NOT EXISTS idx_repos_snapshot ON repos(snapshot_id);
CREATE INDEX IF NOT EXISTS idx_repos_window ON repos(snapshot_id, window);
```

> 趋势聚合**不落表**，在 `GET /api/snapshots/:id` 时实时从 `repos` 计算，保证改规则即时生效。

## 九、演示数据（离线可用）

`SEED_DEMO=1` 时，若库中无快照，服务端用 `server/src/seed/demo-data.ts` 内置的演示仓库集（≥ 40 条，覆盖全部 16 个方向、三个窗口）生成 1 个快照，`source = 'demo'`。

**真实数据**：仓库根目录 `data/gh-*.json` 存放了已抓取的 GitHub 真实样本，可在 `SEED_DEMO=1` 时优先加载这些文件（`source = 'sample'`），失败再退回内置演示数据。

## 十、前端页面结构

| 路由 | 页面 | 关键内容 |
|---|---|---|
| `/` | 仪表盘 | 顶部统计卡（样本数/方向数/最热方向/最快增长）· 方向热力图矩阵 · 语言分布条形图 · Top 仓库列表 |
| `/trend/:id` | 方向详情 | 该方向 Top 20 仓库、关键词命中、三个窗口热度对比 |
| `/pushes` | 推送历史 | 推送记录表格 + 重新推送按钮 |

热力图要求：
- 行 = 趋势方向（按总热度排序），列 = `7d / 30d / 90d`
- 单元格背景色由该方向的主色 + 热度值决定透明度，格内显示热度分
- 鼠标悬停显示 tooltip（方向名、窗口、热度、仓库数）
- 无数据单元格显示 `—` 且置灰

## 十一、错误码

| code | HTTP | 含义 |
|---|---|---|
| `BAD_REQUEST` | 400 | 参数校验失败 |
| `NOT_FOUND` | 404 | 快照/方向不存在 |
| `GITHUB_RATE_LIMIT` | 429 | GitHub 限流 |
| `GITHUB_UPSTREAM` | 502 | GitHub 其它错误 |
| `FEISHU_ERROR` | 502 | 飞书返回非 0 code |
| `NO_WEBHOOK` | 400 | 未提供 webhook 且服务端未配置 |
| `INTERNAL` | 500 | 兜底 |
