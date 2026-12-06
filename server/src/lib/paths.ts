/**
 * 路径与环境变量解析。
 *
 * 目录布局：
 *   <root>/server/src/lib/paths.ts   （源码，tsx 直接运行）
 *   <root>/server/dist/lib/paths.js  （tsc 产物）
 *   <root>/data/*.json               （真实 GitHub 样本）
 *   <root>/web/dist                  （生产构建产物）
 *
 * 因此统一从 import.meta.url 向上定位 server/ 与仓库根目录，不依赖 process.cwd()。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** server/ 目录（源码与产物都在其下一层，故向上两级）。 */
export const SERVER_ROOT = path.resolve(HERE, '..', '..');

/** 仓库根目录。 */
export const REPO_ROOT = path.resolve(SERVER_ROOT, '..');

/** data/ 目录（真实 GitHub 样本）。 */
export const DATA_DIR = path.join(REPO_ROOT, 'data');

/** 前端生产构建产物目录。 */
export const WEB_DIST_DIR = path.join(REPO_ROOT, 'web', 'dist');

/** 服务版本号，GET /api/health 返回。 */
export const APP_VERSION = '1.0.0';

/**
 * 轻量 .env 加载（无第三方依赖）。
 * `npm start` 用 node --env-file-if-exists 加载；`npm run dev`（tsx）走这里补上，
 * 已存在的真实环境变量优先，不会被覆盖。
 */
function loadDotEnv(): void {
  const envPath = path.join(REPO_ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  process.loadEnvFile(envPath);
}

loadDotEnv();

export const PORT = toPositiveInt(process.env.PORT, 8787);

/**
 * SQLite 数据库文件路径。
 * 默认 ../data/repo-insight.db，相对 server 目录解析（与 .env.example 一致）。
 */
export const DB_PATH = resolveFromServer(process.env.DB_PATH, '../data/repo-insight.db');

/** 是否在首次启动时生成种子快照，默认开启（与 .env.example 的 SEED_DEMO=1 一致）。 */
export const SEED_DEMO = readFlag(process.env.SEED_DEMO, true);

/** 可选 GitHub Token。 */
export const GITHUB_TOKEN = normalizeToken(process.env.GITHUB_TOKEN);

/** 服务端配置的飞书 webhook（可选）。 */
export const FEISHU_WEBHOOK = normalizeToken(process.env.FEISHU_WEBHOOK);

/** 飞书应用身份（可选）：填了就能以应用名义发消息、内嵌图片。 */
export const FEISHU_APP_ID = normalizeToken(process.env.FEISHU_APP_ID);
export const FEISHU_APP_SECRET = normalizeToken(process.env.FEISHU_APP_SECRET);
/** 默认接收者与其类型（open_id / user_id / email / chat_id）。 */
export const FEISHU_RECEIVE_ID = normalizeToken(process.env.FEISHU_RECEIVE_ID);
export const FEISHU_RECEIVE_ID_TYPE = normalizeToken(process.env.FEISHU_RECEIVE_ID_TYPE);

/**
 * 可选 HTTP 代理，例如 http://127.0.0.1:7897。
 * Node 的 fetch 不会读取系统代理设置，因此在需要代理才能访问 GitHub 的网络里
 * （企业网络 / 本地代理软件）必须显式配置，否则会得到 "fetch failed"。
 * 未配置时自动探测常见的本地代理端口。
 */
export const HTTP_PROXY = normalizeToken(process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY) ?? detectSystemProxy();

/**
 * 从 Windows 注册表读取系统代理（仅 win32）。
 * 读到就直接用，省得用户手动配置；读不到返回 null。
 */
function detectSystemProxy(): string | null {
  if (process.platform !== 'win32') return null;
  try {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
    const enabled = execFileSync('reg', ['query', key, '/v', 'ProxyEnable'], {
      encoding: 'utf8', timeout: 3000, windowsHide: true,
    });
    if (!/REG_DWORD\s+0x1\b/i.test(enabled)) return null;
    const out = execFileSync(
      'reg',
      ['query', key, '/v', 'ProxyServer'],
      { encoding: 'utf8', timeout: 3000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const match = /ProxyServer\s+REG_SZ\s+(\S+)/i.exec(out);
    if (!match) return null;
    const value = match[1].trim();
    // 可能是 "http=host:port;https=host:port" 形式
    const httpsPart = /https=([^;\s]+)/i.exec(value);
    const candidate = httpsPart ? httpsPart[1] : value;
    if (!/^[\w.-]+:\d+$/.test(candidate)) return null;
    return `http://${candidate}`;
  } catch {
    return null;
  }
}

/** 允许的前端来源：Vite 开发服务器 5173。 */
export const CORS_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://[::1]:5173',
];

function resolveFromServer(value: string | undefined, fallbackRelative: string): string {
  const raw = (value ?? '').trim();
  if (raw.length === 0) return path.resolve(SERVER_ROOT, fallbackRelative);
  return path.isAbsolute(raw) ? raw : path.resolve(SERVER_ROOT, raw);
}

function toPositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt((value ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeToken(value: string | undefined): string | null {
  const raw = (value ?? '').trim();
  return raw.length > 0 ? raw : null;
}

function readFlag(value: string | undefined, fallback: boolean): boolean {
  const raw = (value ?? '').trim().toLowerCase();
  if (raw.length === 0) return fallback;
  return !['0', 'false', 'no', 'off'].includes(raw);
}
