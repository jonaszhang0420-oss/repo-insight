# Repo Insight · 技术趋势雷达

查看近 7、30、90 天创建的 GitHub 高星仓库，比较 16 个技术方向的相对热度。项目可以在本机运行，支持导出热力图，也可以配置飞书日报。

```
GitHub Search API  →  关键词聚类 + 热度评分  →  SQLite 落库
                                                      ↓
                                    React 热力图仪表盘（含当天发布统计）
                                                      ↓
                              飞书卡片 + 热力图图片（可选定时推送）
```

## 每日日报

日报默认每个时间窗口取 60 条记录，最低 200 stars。日报包含去重后的热门项目、方向热度、样本内当天新建项目和 14 天时间线。首次使用请先运行 `npm ci` 和 `npm run build`。

```powershell
npm run daily -- --dry-run    # 真实抓取并生成 output/daily-preview.json
npm run daily                 # 发送到配置的飞书接收者
npm run daily -- --no-image   # 仅发文字卡片
```

日报可自行启动已构建的服务。正式发送使用本机已登录的 Lark CLI 机器人身份，接收者由 `FEISHU_RECEIVE_ID` 和 `FEISHU_RECEIVE_ID_TYPE` 指定；可通过 `LARK_CLI` 指定可执行文件路径。图片上传失败时发送文字卡片。日志在 `data/logs/`。网页和 `npm run push` 也支持使用应用凭据。

### Windows 计划任务

```powershell
.\scripts\install-schedule.ps1 -Time 09:00
.\scripts\install-schedule.ps1 -Uninstall
```

安装会将同名任务 `RepoInsight-DailyHot` 的入口切换到本目录。任务在当前 Windows 用户登录时运行。可传 `-TaskName` 指定其他名称。

## 快速开始

```bash
npm ci               # 安装锁定依赖，推荐 Node 24 LTS
npm run dev          # 同时启动后端和 Vite 前端 :5173
```

打开 <http://localhost:5173>。

首次启动默认载入随附的 GitHub 离线样本，页面显示「GitHub 离线样本」。点「立即抓取」后可查看本次在线查询的结果。

### 抓真实数据

点页面右上角 **「立即抓取」**，服务端会实时请求 GitHub Search API。

> 仓库搜索有独立的限流配额，服务会提示 GitHub 返回的限流状态。建议在根目录建 `.env`：

```powershell
# 已有 .env 时可直接编辑
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

填入 `GITHUB_TOKEN`（只读 token 即可，不需要任何 scope）。不填也能跑，但可能遇到 `GITHUB_RATE_LIMIT`。

> **需要代理才能访问 GitHub 时**：Node 的 `fetch` 不读系统代理，服务端会自动读取 Windows 系统代理设置，也可在 `.env` 显式配置 `HTTPS_PROXY=http://127.0.0.1:7897`。

### 推送飞书

推送支持两种方式。

#### 方式一：应用身份（可指定接收人）

```bash
npm run discover        # 只读列出已配置接收者，或查询应用可见群
npm run push -- --to oc_xxxxxxxx --type chat_id
```

或填进 `.env` 后直接 `npm run push`：

```bash
FEISHU_APP_ID=cli_xxxxxxxx
FEISHU_APP_SECRET=xxxxxxxx
FEISHU_RECEIVE_ID=oc_xxxxxxxx        # 群 chat_id，或用户 open_id
FEISHU_RECEIVE_ID_TYPE=chat_id
```

#### 方式二：群机器人 Webhook（最简单，零权限）

1. 飞书群 → 右上角 `...` → 设置 → 群机器人 → 添加「自定义机器人」
2. 复制 Webhook 地址（`https://open.feishu.cn/open-apis/bot/v2/hook/xxxx`）
3. 页面右上角点 **「推送飞书」**，选「群机器人 Webhook」，粘贴地址

#### 关于图片

网页版与日报内嵌热力图需要应用开通 `im:resource:upload` 权限。**没有该权限时自动降级为文字卡片**（含原卡片的文字摘要），推送不会失败。

> 详细权限配置见 [docs/FEISHU-SETUP.md](docs/FEISHU-SETUP.md)。

## 生成热力图图片

```bash
npm run heatmap                      # 输出 output/heatmap.png（独立热力图，适合分享）
npm run heatmap -- 2 --out my.png    # 指定快照 id 与输出路径
```

生产服务启动后，打开 <http://127.0.0.1:8787/?view=heatmap> 可查看独立热力图。导出 PNG 时需要本机安装 Chrome 或 Edge。

## 生产构建

```bash
npm test             # 运行离线回归测试
npm run build        # 构建前端静态资源 + 编译后端
npm start            # 后端单进程同时托管 API 与前端页面
```

默认地址为 <http://127.0.0.1:8787>。如果修改了 `.env` 中的 `PORT`，请使用对应端口。

## 项目结构

```
repo-insight/
├── docs/
│   ├── API-CONTRACT.md      # 前后端契约（唯一事实来源）
│   └── FEISHU-SETUP.md      # 飞书应用权限配置指南
├── data/                    # SQLite 数据库 + 真实 GitHub 样本
├── output/                  # 生成的热力图与截图
├── scripts/
│   ├── dev.mjs              # 一条命令并行起前后端
│   ├── render-heatmap.mjs   # 生成独立热力图 PNG
│   └── push-feishu.mjs      # 命令行推送飞书
├── server/
│   └── src/
│       ├── index.ts         # Express 入口
│       ├── routes/          # 7 个 REST 接口
│       ├── lib/
│       │   ├── db.ts        # node:sqlite 建表
│       │   ├── classifier.ts# 16 个趋势方向 + 关键词分类
│       │   ├── scoring.ts   # 热度评分与归一化
│       │   ├── aggregate.ts # 趋势聚合（查询时实时计算）
│       │   ├── github.ts    # GitHub Search API 抓取（支持 HTTP(S) / SOCKS 代理）
│       │   └── feishu.ts    # 飞书卡片组装与推送
│       └── seed/            # 种子数据
└── web/
    └── src/
        ├── pages/           # 仪表盘 / 方向详情 / 推送历史 / 独立热力图
        ├── components/      # 热力图等
        └── api.ts           # 类型化 API 客户端
```

## 核心设计

### 16 个趋势方向

分类靠关键词命中（仓库名 + 描述 + topics + 语言），一个仓库可命中多个方向：

AI Agent 与自主任务 · AI 编程与代码生成 · 大模型与推理基础设施 · MCP 与工具协议 · 检索增强与知识库 · 本地/端侧 AI · 多模态与生成式媒体 · Rust 重写与系统性能 · 开发工具与效率 · 云原生与平台工程 · 数据工程与分析 · 安全与隐私 · Web 与前端工程 · 移动与桌面客户端 · 游戏与互动内容 · 硬件与嵌入式

规则在 `server/src/lib/classifier.ts`。新快照在抓取时记录分类结果，查看快照时计算聚合统计。

### 热度评分

```
仓库热度 = log10(stars+1)*10 + log10(stars/ageDays+1)*15 + log10(forks+1)*3
```

公式中的日均值为累计 stars 除以仓龄。数据来自按创建时间和 stars 筛选的 GitHub Search 样本。

总榜与各方向合计按仓库全名跨窗口去重，重复记录取 stars 较高的一条。分窗口热度在各窗口内独立归一化到 0~100。同一快照的短、长窗口比较描述样本构成差异。

### 三个时间窗口

`7d` / `30d` / `90d` —— 分别选取最近 7、30、90 天创建的高星仓库。热力图并排展示三组样本中的方向热度。

## API

完整契约见 [docs/API-CONTRACT.md](docs/API-CONTRACT.md)。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查 |
| POST | `/api/ingest` | 触发抓取 |
| GET | `/api/snapshots` | 快照列表 |
| GET | `/api/snapshots/:id` | 仪表盘主数据 |
| GET | `/api/trends/definitions` | 方向定义 |
| POST | `/api/push/feishu` | 推送飞书 |
| GET | `/api/pushes` | 推送历史 |

## 技术栈

- **后端**：Node 24 · Express 4 · TypeScript · `node:sqlite`（内置，无原生编译）
- **前端**：React 19 · react-router-dom 7 · Vite 6 · 原生 CSS（无 UI 库、无图表库）
- **数据**：GitHub REST API v3

## License

[MIT](LICENSE)
