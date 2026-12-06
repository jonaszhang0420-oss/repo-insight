/**
 * 趋势方向分类规则（契约第四节）。
 *
 * 分类基于仓库的 `name + description + topics + language` 文本匹配关键词，
 * 不区分大小写，一个仓库可命中多个方向。
 *
 * 匹配策略（避免 "app" 命中 "approximate" 这类噪声）：
 *  - 含空格 / 连字符 / 点号的复合关键词（如 "code review"、"computer-use"、"llama.cpp"）
 *    在归一化后的文本里做子串匹配；
 *  - 单词关键词按 token 边界匹配：完全相等，或以常见词形后缀结尾（agent → agents / agentic）；
 *    长度 ≥ 5 的关键词额外允许前缀匹配（agent → agentflow）。
 */
import type { RawRepo, TrendDefinition } from '../types.js';

export const TREND_DEFINITIONS: readonly TrendDefinition[] = [
  {
    id: 'ai-agent',
    name: 'AI Agent 与自主任务',
    color: '#6366f1',
    keywords: ['agent', 'agents', 'autonomous', 'autoloop', 'computer-use', 'browser-use', 'swarm', 'orchestration'],
  },
  {
    id: 'ai-coding',
    name: 'AI 编程与代码生成',
    color: '#8b5cf6',
    keywords: ['coding', 'codegen', 'copilot', 'code review', 'refactor', 'coder', 'swe', 'pair programming', 'cli agent'],
  },
  {
    id: 'llm-infra',
    name: '大模型与推理基础设施',
    color: '#06b6d4',
    keywords: ['llm', 'inference', 'vllm', 'quantization', 'gguf', 'serving', 'fine-tune', 'training', 'transformer', 'kernel', 'cuda'],
  },
  {
    id: 'mcp',
    name: 'MCP 与工具协议',
    color: '#0ea5e9',
    keywords: ['mcp', 'model context protocol', 'tool protocol', 'function calling', 'tool calling'],
  },
  {
    id: 'rag',
    name: '检索增强与知识库',
    color: '#14b8a6',
    keywords: ['rag', 'retrieval', 'embedding', 'vector', 'knowledge base', 'semantic search', 'index'],
  },
  {
    id: 'local-ai',
    name: '本地 / 端侧 AI',
    color: '#22c55e',
    keywords: ['local', 'on-device', 'offline', 'edge', 'wasm', 'embedded', 'llama.cpp', 'ollama'],
  },
  {
    id: 'multimodal',
    name: '多模态与生成式媒体',
    color: '#ec4899',
    keywords: ['multimodal', 'image', 'video', 'audio', 'speech', 'diffusion', 'tts', 'asr', 'vision', '3d', 'blender'],
  },
  {
    id: 'rust-rewrite',
    name: 'Rust 重写与系统性能',
    color: '#f97316',
    keywords: ['rust', 'rewrite', 'performance', 'profiling', 'hot path', 'zero-copy', 'native'],
  },
  {
    id: 'devtools',
    name: '开发工具与效率',
    color: '#eab308',
    keywords: ['devtools', 'ide', 'editor', 'linter', 'formatter', 'build', 'bundler', 'debugger', 'vscode', 'plugin'],
  },
  {
    id: 'infra-platform',
    name: '云原生与平台工程',
    color: '#3b82f6',
    keywords: ['kubernetes', 'docker', 'container', 'ci', 'cd', 'deploy', 'serverless', 'cloud', 'terraform', 'observability'],
  },
  {
    id: 'data-stack',
    name: '数据工程与分析',
    color: '#a855f7',
    keywords: ['database', 'sql', 'etl', 'pipeline', 'analytics', 'warehouse', 'clickhouse', 'postgres', 'sqlite'],
  },
  {
    id: 'security',
    name: '安全与隐私',
    color: '#ef4444',
    keywords: ['security', 'privacy', 'cve', 'exploit', 'encryption', 'credential', 'sandbox', 'audit'],
  },
  {
    id: 'web-frontend',
    name: 'Web 与前端工程',
    color: '#f43f5e',
    keywords: ['react', 'vue', 'svelte', 'nextjs', 'frontend', 'css', 'ui', 'tailwind', 'component', 'web'],
  },
  {
    id: 'mobile-client',
    name: '移动与桌面客户端',
    color: '#84cc16',
    keywords: ['ios', 'android', 'macos', 'windows', 'swift', 'kotlin', 'desktop', 'electron', 'tauri', 'app'],
  },
  {
    id: 'game-media',
    name: '游戏与互动内容',
    color: '#d946ef',
    keywords: ['game', 'unity', 'unreal', 'emulator', 'gta', 'switch', 'playstation', 'rendering'],
  },
  {
    id: 'hardware-iot',
    name: '硬件与嵌入式',
    color: '#64748b',
    keywords: ['firmware', 'driver', 'iot', 'embedded', 'arduino', 'raspberry', 'battery', 'device', 'kernel module'],
  },
];

/** 常见词形后缀，用于把 agent → agents / agentic 这类变形也计入命中。 */
const INFLECTION_SUFFIXES = [
  's',
  'es',
  'ing',
  'ed',
  'er',
  'ers',
  'or',
  'ors',
  'al',
  'ic',
  'ics',
  'ical',
  'ity',
  'ies',
  'ly',
  'ish',
];

const MULTI_WORD_PATTERN = /[\s\-.]/;

interface CompiledKeyword {
  raw: string;
  /** 复合关键词（含空格/连字符/点号）用归一化子串匹配。 */
  normalized: string | null;
  /** 单词关键词按 token 匹配。 */
  token: string | null;
}

interface CompiledTrend {
  definition: TrendDefinition;
  keywords: CompiledKeyword[];
}

export interface TrendMatch {
  id: string;
  keywords: string[];
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function compileKeyword(raw: string): CompiledKeyword {
  const lower = raw.toLowerCase();
  if (MULTI_WORD_PATTERN.test(lower)) {
    return { raw, normalized: normalizeText(lower), token: null };
  }
  return { raw, normalized: null, token: lower };
}

const COMPILED_TRENDS: readonly CompiledTrend[] = TREND_DEFINITIONS.map((definition) => ({
  definition,
  keywords: definition.keywords.map(compileKeyword),
}));

function tokenMatches(token: string, keyword: string): boolean {
  if (token === keyword) return true;
  if (!token.startsWith(keyword)) return false;
  // 长关键词允许任意前缀延伸（agent → agentflow、local → localhost）。
  if (keyword.length >= 5) return true;
  if (keyword.length < 3) return false;
  const rest = token.slice(keyword.length);
  return INFLECTION_SUFFIXES.includes(rest);
}

function buildHaystack(repo: RawRepo): { tokens: string[]; normalized: string } {
  const parts = [repo.fullName, repo.description ?? '', repo.topics.join(' '), repo.language ?? ''];
  const normalized = normalizeText(parts.join(' '));
  const tokens = new Set(normalized.split(/[^a-z0-9]+/).filter((token) => token.length > 0));
  return { tokens: [...tokens], normalized };
}

/**
 * 返回仓库命中的方向 id（按 TREND_DEFINITIONS 顺序，不重复）。
 */
export function classifyRepo(repo: RawRepo): string[] {
  return matchTrends(repo).map((match) => match.id);
}

/**
 * 返回仓库命中的方向及其命中的关键词，供 `matched_trends` / 关键词展示使用。
 */
export function matchTrends(repo: RawRepo): TrendMatch[] {
  const { tokens, normalized } = buildHaystack(repo);
  const matches: TrendMatch[] = [];

  for (const trend of COMPILED_TRENDS) {
    const hitKeywords: string[] = [];
    for (const keyword of trend.keywords) {
      const hit =
        keyword.normalized !== null
          ? normalized.includes(keyword.normalized)
          : keyword.token !== null && tokens.some((token) => tokenMatches(token, keyword.token as string));
      if (hit) hitKeywords.push(keyword.raw);
    }
    if (hitKeywords.length > 0) {
      matches.push({ id: trend.definition.id, keywords: hitKeywords });
    }
  }

  return matches;
}

export function getTrendDefinition(id: string): TrendDefinition | undefined {
  return TREND_DEFINITIONS.find((definition) => definition.id === id);
}

export function trendNameOf(id: string): string {
  return getTrendDefinition(id)?.name ?? id;
}
