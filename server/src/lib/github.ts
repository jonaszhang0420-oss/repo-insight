/**
 * GitHub Search API 抓取（契约 6.2）。
 *
 * 查询：`created:>YYYY-MM-DD stars:>=N`，sort=stars，三个窗口 7d/30d/90d。
 * 窗口之间 sleep ≥ 2s，避免触发二级限流。
 *
 * 复用 HTTPS / SOCKS 代理连接，HTTP 分块由 Node 客户端解码。
 */
import https from 'node:https';
import type http from 'node:http';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { AppError } from './errors.js';
import { GITHUB_TOKEN, HTTP_PROXY } from './paths.js';
import type { RawRepo, WindowKey } from '../types.js';
import { WINDOW_KEYS } from '../types.js';

const GITHUB_SEARCH_ENDPOINT = 'https://api.github.com/search/repositories';
const USER_AGENT = 'repo-insight/1.0';
const INTER_WINDOW_DELAY_MS = 2200;
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_PER_PAGE = 100;

let proxyAgent: http.Agent | undefined;

interface GithubResponse {
  status: number;
  headers: Headers;
  body: string;
}

function githubGet(url: string, headers: Record<string, string>): Promise<GithubResponse> {
  if (HTTP_PROXY && !proxyAgent) {
    const protocol = new URL(HTTP_PROXY).protocol;
    proxyAgent = protocol.startsWith('socks')
      ? new SocksProxyAgent(HTTP_PROXY, { timeout: REQUEST_TIMEOUT_MS })
      : new HttpsProxyAgent(HTTP_PROXY, { timeout: REQUEST_TIMEOUT_MS });
  }
  return new Promise((resolve, reject) => {
    const request = https.get(url, {
      agent: proxyAgent, headers: { ...headers, 'Accept-Encoding': 'identity' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }, (response) => {
      const responseHeaders = new Headers();
      for (const [name, value] of Object.entries(response.headers)) {
        if (value !== undefined) responseHeaders.set(name, String(value));
      }
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { body += chunk; });
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: responseHeaders, body }));
    });
    request.on('error', reject);
  });
}

export interface FetchOptions {
  windows: WindowKey[];
  perPage: number;
  minStars: number;
}

export interface FetchWindowResult {
  window: WindowKey;
  repos: RawRepo[];
  totalCount: number;
}

export interface FetchAllResult {
  repos: Array<{ window: WindowKey; repo: RawRepo }>;
  warnings: string[];
  windowCounts: Record<string, number>;
}

interface GithubSearchItem {
  full_name?: unknown;
  stargazers_count?: unknown;
  forks_count?: unknown;
  language?: unknown;
  description?: unknown;
  html_url?: unknown;
  topics?: unknown;
  created_at?: unknown;
}

interface GithubSearchResponse {
  total_count?: unknown;
  items?: unknown;
}

export function hasGithubToken(): boolean {
  return GITHUB_TOKEN !== null;
}

/** 窗口 → 起始日期（今天往前 N 天，YYYY-MM-DD）。 */
export function windowStartDate(window: WindowKey, now: Date): string {
  const days = window === '7d' ? 7 : window === '30d' ? 30 : 90;
  const start = new Date(now.getTime() - days * 86_400_000);
  return start.toISOString().slice(0, 10);
}

function toFiniteInt(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : fallback;
}

function toNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function normalizeItem(item: GithubSearchItem): RawRepo | null {
  const fullName = toNullableString(item.full_name);
  const url = toNullableString(item.html_url);
  if (!fullName || !url) return null;
  return {
    fullName,
    stars: toFiniteInt(item.stargazers_count),
    forks: toFiniteInt(item.forks_count),
    language: toNullableString(item.language),
    description: toNullableString(item.description),
    url,
    topics: toStringArray(item.topics),
    createdAt: toNullableString(item.created_at),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': USER_AGENT,
  };
  if (GITHUB_TOKEN) headers.Authorization = `Bearer ${GITHUB_TOKEN}`;
  return headers;
}

function rateLimitMessage(resetHeader: string | null): string {
  const base = 'GitHub API 已限流，请在服务端配置 GITHUB_TOKEN（只读 token 即可，无需任何 scope）后重试。';
  if (!resetHeader) return base;
  const resetSeconds = Number.parseInt(resetHeader, 10);
  if (!Number.isFinite(resetSeconds)) return base;
  const resetAt = new Date(resetSeconds * 1000);
  return `${base} 配额重置时间：${resetAt.toISOString()}。`;
}

/** 抓取单个窗口。 */
export async function fetchWindow(window: WindowKey, options: FetchOptions): Promise<FetchWindowResult> {
  const perPage = Math.min(Math.max(Math.trunc(options.perPage), 1), MAX_PER_PAGE);
  const minStars = Math.max(Math.trunc(options.minStars), 0);
  const since = windowStartDate(window, new Date());
  const query = `created:>${since} stars:>=${minStars}`;

  const params = new URLSearchParams({
    q: query,
    sort: 'stars',
    order: 'desc',
    per_page: String(perPage),
  });

  let response: Awaited<ReturnType<typeof githubGet>>;
  try {
    response = await githubGet(`${GITHUB_SEARCH_ENDPOINT}?${params.toString()}`, buildHeaders());
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const hint = HTTP_PROXY
      ? '（请检查配置的代理是否可用）'
      : '（若网络需要代理，请设置 HTTPS_PROXY 环境变量）';
    throw new AppError('GITHUB_UPSTREAM', `请求 GitHub Search API 失败：${reason}${hint}`);
  }

  if (response.status === 429 || response.status === 403) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    if (response.status === 429 || remaining === '0' || response.headers.has('retry-after') || /secondary rate limit/i.test(response.body)) {
      throw new AppError('GITHUB_RATE_LIMIT', rateLimitMessage(response.headers.get('x-ratelimit-reset')));
    }
  }

  if (response.status < 200 || response.status >= 300) {
    let detail = '';
    try {
      const body: unknown = JSON.parse(response.body);
      if (body && typeof body === 'object' && 'message' in body) {
        detail = String((body as { message: unknown }).message);
      }
    } catch {
      /* ignore */
    }
    throw new AppError(
      'GITHUB_UPSTREAM',
      `GitHub Search API 返回 HTTP ${response.status}${detail ? `：${detail}` : ''}`,
    );
  }

  let payload: GithubSearchResponse;
  try {
    payload = JSON.parse(response.body) as GithubSearchResponse;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new AppError('GITHUB_UPSTREAM', `解析 GitHub 响应失败：${reason}`);
  }

  if (!Array.isArray(payload?.items)) throw new AppError('GITHUB_UPSTREAM', 'GitHub 响应缺少仓库列表');
  const items = payload.items as GithubSearchItem[];
  const repos: RawRepo[] = [];
  for (const item of items) {
    const repo = normalizeItem(item);
    if (repo) repos.push(repo);
  }

  return { window, repos, totalCount: toFiniteInt(payload.total_count) };
}

/**
 * 依次抓取多个窗口，窗口之间 sleep 2.2s。
 * 单窗口失败时记录 warning 并继续；全部失败则抛出首个错误。
 */
export async function fetchAllWindows(options: FetchOptions): Promise<FetchAllResult> {
  const windows = options.windows.length > 0 ? options.windows : [...WINDOW_KEYS];
  const repos: Array<{ window: WindowKey; repo: RawRepo }> = [];
  const warnings: string[] = [];
  const windowCounts: Record<string, number> = {};
  let firstError: unknown = null;

  for (let index = 0; index < windows.length; index += 1) {
    const window = windows[index] as WindowKey;
    if (index > 0) await sleep(INTER_WINDOW_DELAY_MS);

    try {
      const result = await fetchWindow(window, options);
      windowCounts[window] = result.repos.length;
      for (const repo of result.repos) repos.push({ window, repo });
    } catch (error) {
      firstError = firstError ?? error;
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`窗口 ${window} 抓取失败：${message}`);
      // 限流后继续请求只会更糟，直接中断。
      if (error instanceof AppError && error.code === 'GITHUB_RATE_LIMIT') break;
    }
  }

  if (Object.keys(windowCounts).length === 0 && firstError) throw firstError;
  return { repos, warnings, windowCounts };
}
