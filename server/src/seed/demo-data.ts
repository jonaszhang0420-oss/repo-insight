/**
 * 演示数据与真实样本加载（契约第九节）。
 *
 * 优先顺序：
 *  1. 仓库根目录 data/gh-7d.json、gh-30d.json、gh-90d.json（GitHub 离线样本，source = 'sample'）
 *  2. 内置演示仓库集（source = 'demo'），≥ 40 条，覆盖全部 16 个方向 × 三个窗口
 */
import fs from 'node:fs';
import path from 'node:path';
import type { RawRepo, WindowKey } from '../types.js';
import { WINDOW_KEYS } from '../types.js';
import { DATA_DIR } from '../lib/paths.js';

/** 演示仓库种子：createdAt 用「距今天数」表示，落库时再换算成 ISO。 */
export interface DemoRepoSeed {
  fullName: string;
  stars: number;
  forks: number;
  language: string;
  description: string;
  topics: string[];
  window: WindowKey;
  daysAgo: number;
}

/**
 * 内置演示仓库集：每个方向在 7d / 30d / 90d 三个窗口都有样本，
 * 另外包含若干跨方向的重叠样本，模拟真实数据的多方向命中。
 */
export const DEMO_REPOS: readonly DemoRepoSeed[] = [
  // ── ai-agent ──────────────────────────────────────────────────────────
  {
    fullName: 'nova-agents/hivemind',
    stars: 4200,
    forks: 310,
    language: 'Python',
    description: 'A tiny autonomous agent runtime with browser-use and computer-use tools plus swarm orchestration built in',
    topics: ['ai-agent', 'agents', 'autonomous', 'browser-use', 'swarm'],
    window: '7d',
    daysAgo: 3,
  },
  {
    fullName: 'loopcraft/autoloop',
    stars: 9800,
    forks: 720,
    language: 'TypeScript',
    description: 'Autonomous agent loop that plans, executes and self-corrects long-horizon tasks across tools',
    topics: ['agent', 'autoloop', 'orchestration'],
    window: '30d',
    daysAgo: 17,
  },
  {
    fullName: 'swarmshq/swarm-core',
    stars: 26400,
    forks: 2100,
    language: 'Python',
    description: 'Multi-agent swarm orchestration framework for long-horizon autonomous task execution',
    topics: ['agents', 'swarm', 'orchestration', 'autonomous'],
    window: '90d',
    daysAgo: 61,
  },
  // ── ai-coding ─────────────────────────────────────────────────────────
  {
    fullName: 'pairforge/copilot-cli',
    stars: 5100,
    forks: 260,
    language: 'Rust',
    description: 'A fast CLI agent for pair programming in your terminal with automated code review built in',
    topics: ['copilot', 'cli-agent', 'code-review', 'pair-programming'],
    window: '7d',
    daysAgo: 2,
  },
  {
    fullName: 'refactorlabs/codemender',
    stars: 11200,
    forks: 840,
    language: 'Go',
    description: 'Refactor and codegen assistant that rewrites legacy code together with its tests',
    topics: ['refactor', 'codegen', 'swe'],
    window: '30d',
    daysAgo: 24,
  },
  {
    fullName: 'swebench/agent-coder',
    stars: 19800,
    forks: 1450,
    language: 'TypeScript',
    description: 'Copilot alternative focused on SWE tasks: coding, codegen and automated code review',
    topics: ['copilot', 'coding', 'code-review', 'swe'],
    window: '90d',
    daysAgo: 77,
  },
  // ── llm-infra ─────────────────────────────────────────────────────────
  {
    fullName: 'tensorlite/vllm-mini',
    stars: 6900,
    forks: 420,
    language: 'C++',
    description: 'Minimal LLM inference server with hand-written CUDA kernels and GGUF quantization',
    topics: ['llm', 'inference', 'cuda', 'gguf'],
    window: '7d',
    daysAgo: 5,
  },
  {
    fullName: 'servingstack/quantcraft',
    stars: 12400,
    forks: 900,
    language: 'Python',
    description: 'Quantization and serving stack for fine-tune and training of large transformer models',
    topics: ['quantization', 'serving', 'transformer', 'fine-tune'],
    window: '30d',
    daysAgo: 19,
  },
  {
    fullName: 'kernelforge/llm-kernels',
    stars: 23100,
    forks: 1600,
    language: 'C++',
    description: 'Hand-written CUDA kernel library for transformer LLM inference at scale',
    topics: ['llm', 'cuda', 'kernel', 'inference'],
    window: '90d',
    daysAgo: 70,
  },
  // ── mcp ───────────────────────────────────────────────────────────────
  {
    fullName: 'mcpforge/registry',
    stars: 3800,
    forks: 190,
    language: 'TypeScript',
    description: 'A fast MCP server registry with model context protocol tool calling support',
    topics: ['mcp', 'tool-calling', 'model-context-protocol'],
    window: '7d',
    daysAgo: 4,
  },
  {
    fullName: 'toolpipe/mcp-gateway',
    stars: 8600,
    forks: 610,
    language: 'Python',
    description: 'Gateway that turns any HTTP API into an MCP tool with function calling schemas',
    topics: ['mcp', 'function-calling', 'tool-protocol'],
    window: '30d',
    daysAgo: 21,
  },
  {
    fullName: 'contextkit/mcp-hub',
    stars: 14200,
    forks: 980,
    language: 'Rust',
    description: 'Model context protocol hub with tool protocol adapters and MCP servers for every stack',
    topics: ['mcp', 'model-context-protocol', 'tool-protocol'],
    window: '90d',
    daysAgo: 55,
  },
  // ── rag ───────────────────────────────────────────────────────────────
  {
    fullName: 'vectorpond/ragbase',
    stars: 4400,
    forks: 280,
    language: 'Python',
    description: 'RAG knowledge base with semantic search over a hybrid vector index',
    topics: ['rag', 'vector', 'semantic-search'],
    window: '7d',
    daysAgo: 6,
  },
  {
    fullName: 'retrievalops/embedkit',
    stars: 10200,
    forks: 760,
    language: 'Python',
    description: 'Embedding and retrieval pipeline for production RAG with reranking and evaluation',
    topics: ['embedding', 'retrieval', 'rag'],
    window: '30d',
    daysAgo: 26,
  },
  {
    fullName: 'knowledgestack/indexly',
    stars: 17300,
    forks: 1240,
    language: 'Go',
    description: 'Knowledge base engine with vector index, embeddings and retrieval at scale',
    topics: ['knowledge-base', 'vector', 'index', 'embedding'],
    window: '90d',
    daysAgo: 66,
  },
  // ── local-ai ──────────────────────────────────────────────────────────
  {
    fullName: 'edgebox/on-device-llm',
    stars: 5900,
    forks: 340,
    language: 'TypeScript',
    description: 'Run a local LLM fully offline on-device with llama.cpp and WebGPU',
    topics: ['local', 'on-device', 'offline', 'llama.cpp'],
    window: '7d',
    daysAgo: 3,
  },
  {
    fullName: 'ollamalite/wasm-runner',
    stars: 9100,
    forks: 590,
    language: 'Rust',
    description: 'WASM runtime that runs local models directly in the browser, no server needed',
    topics: ['wasm', 'local', 'offline'],
    window: '30d',
    daysAgo: 23,
  },
  {
    fullName: 'tinyedge/local-infer',
    stars: 15600,
    forks: 1100,
    language: 'C',
    description: 'Edge inference runtime for embedded devices with an ollama-compatible local API',
    topics: ['edge', 'embedded', 'ollama', 'local'],
    window: '90d',
    daysAgo: 74,
  },
  // ── multimodal ────────────────────────────────────────────────────────
  {
    fullName: 'pixelforge/diffusion-ui',
    stars: 7300,
    forks: 460,
    language: 'Python',
    description: 'Multimodal playground for image and video diffusion with TTS voice-over',
    topics: ['multimodal', 'image', 'diffusion', 'tts'],
    window: '7d',
    daysAgo: 4,
  },
  {
    fullName: 'visionary/asr-vision',
    stars: 11800,
    forks: 870,
    language: 'Python',
    description: 'Vision and speech toolkit: ASR, TTS and audio understanding models',
    topics: ['vision', 'asr', 'speech', 'audio'],
    window: '30d',
    daysAgo: 20,
  },
  {
    fullName: 'blendkit/3d-gen',
    stars: 18900,
    forks: 1320,
    language: 'Python',
    description: 'Generate 3D assets from images for Blender with a video preview pipeline',
    topics: ['3d', 'image', 'blender', 'video'],
    window: '90d',
    daysAgo: 68,
  },
  // ── rust-rewrite ──────────────────────────────────────────────────────
  {
    fullName: 'porttolab/rust-rewrite',
    stars: 6200,
    forks: 380,
    language: 'Rust',
    description: 'Rewrite hot paths of your app in Rust with zero-copy bindings, checked at every step',
    topics: ['rust', 'rewrite', 'zero-copy'],
    window: '7d',
    daysAgo: 2,
  },
  {
    fullName: 'perfscope/profiler',
    stars: 9600,
    forks: 640,
    language: 'Rust',
    description: 'Profiling toolkit for native performance work on hot path bottlenecks',
    topics: ['profiling', 'performance', 'native'],
    window: '30d',
    daysAgo: 18,
  },
  {
    fullName: 'nativecore/rustport',
    stars: 20500,
    forks: 1500,
    language: 'Rust',
    description: 'A native Rust rewrite of a popular CLI with performance parity and profiling hooks',
    topics: ['rust', 'rewrite', 'performance', 'native'],
    window: '90d',
    daysAgo: 63,
  },
  // ── devtools ──────────────────────────────────────────────────────────
  {
    fullName: 'editorcraft/vscode-lens',
    stars: 4800,
    forks: 300,
    language: 'TypeScript',
    description: 'A VSCode plugin and formatter for faster editor navigation in large monorepos',
    topics: ['vscode', 'plugin', 'editor', 'formatter'],
    window: '7d',
    daysAgo: 5,
  },
  {
    fullName: 'buildsmith/bundler',
    stars: 10800,
    forks: 790,
    language: 'Rust',
    description: 'Zero-config bundler with a linter, formatter and incremental build cache built in',
    topics: ['bundler', 'build', 'linter', 'formatter'],
    window: '30d',
    daysAgo: 25,
  },
  {
    fullName: 'debugkit/devtools-pro',
    stars: 16200,
    forks: 1150,
    language: 'TypeScript',
    description: 'Browser devtools extension: debugger, IDE integration and a performance panel',
    topics: ['devtools', 'debugger', 'ide'],
    window: '90d',
    daysAgo: 72,
  },
  // ── infra-platform ────────────────────────────────────────────────────
  {
    fullName: 'kubesail/deploykit',
    stars: 5400,
    forks: 330,
    language: 'Go',
    description: 'One-command deploy to Kubernetes with serverless and container presets',
    topics: ['kubernetes', 'deploy', 'container', 'serverless'],
    window: '7d',
    daysAgo: 6,
  },
  {
    fullName: 'observability/lighthouse',
    stars: 12100,
    forks: 880,
    language: 'Go',
    description: 'Observability platform for CI/CD pipelines with cloud-native tracing',
    topics: ['observability', 'ci', 'cd', 'cloud'],
    window: '30d',
    daysAgo: 22,
  },
  {
    fullName: 'terraformstack/platcore',
    stars: 18400,
    forks: 1290,
    language: 'HCL',
    description: 'Platform engineering toolkit: Terraform modules, docker images and CI templates',
    topics: ['terraform', 'docker', 'ci', 'cloud'],
    window: '90d',
    daysAgo: 69,
  },
  // ── data-stack ────────────────────────────────────────────────────────
  {
    fullName: 'sqlstack/analytics-lite',
    stars: 5700,
    forks: 320,
    language: 'Rust',
    description: 'Embedded SQLite analytics engine with a SQL pipeline and ETL connectors',
    topics: ['sqlite', 'sql', 'analytics', 'etl'],
    window: '7d',
    daysAgo: 3,
  },
  {
    fullName: 'warehouse/clickstream',
    stars: 11300,
    forks: 810,
    language: 'Go',
    description: 'ClickHouse warehouse pipeline for real-time analytics and ETL',
    topics: ['clickhouse', 'warehouse', 'etl', 'pipeline'],
    window: '30d',
    daysAgo: 27,
  },
  {
    fullName: 'postgreslabs/datacore',
    stars: 17700,
    forks: 1260,
    language: 'SQL',
    description: 'Postgres database toolkit: SQL migrations, ETL jobs and analytics warehouse',
    topics: ['postgres', 'database', 'sql', 'analytics'],
    window: '90d',
    daysAgo: 64,
  },
  // ── security ──────────────────────────────────────────────────────────
  {
    fullName: 'sandboxlabs/credential-guard',
    stars: 6600,
    forks: 400,
    language: 'Rust',
    description: 'Sandbox for untrusted code plus credential encryption and audit logging',
    topics: ['sandbox', 'credential', 'encryption', 'audit'],
    window: '7d',
    daysAgo: 4,
  },
  {
    fullName: 'exploitwatch/cve-scan',
    stars: 10400,
    forks: 720,
    language: 'Python',
    description: 'CVE scanner with exploit detection and a privacy-preserving audit trail',
    topics: ['cve', 'exploit', 'audit', 'security'],
    window: '30d',
    daysAgo: 20,
  },
  {
    fullName: 'privacycore/securestack',
    stars: 19100,
    forks: 1380,
    language: 'Go',
    description: 'Security and privacy platform: encryption at rest, credential vault and CVE feed',
    topics: ['security', 'privacy', 'encryption', 'credential'],
    window: '90d',
    daysAgo: 71,
  },
  // ── web-frontend ──────────────────────────────────────────────────────
  {
    fullName: 'uiworks/tailwind-components',
    stars: 8100,
    forks: 520,
    language: 'TypeScript',
    description: 'A React and Tailwind component library with copy-paste UI blocks',
    topics: ['react', 'tailwind', 'component', 'ui'],
    window: '7d',
    daysAgo: 2,
  },
  {
    fullName: 'frontendlab/svelte-kit-pro',
    stars: 12700,
    forks: 930,
    language: 'TypeScript',
    description: 'Svelte and Vite frontend starter with CSS layers and design tokens',
    topics: ['svelte', 'frontend', 'css'],
    window: '30d',
    daysAgo: 24,
  },
  {
    fullName: 'nextstack/webforge',
    stars: 21400,
    forks: 1560,
    language: 'TypeScript',
    description: 'Next.js web framework with React server components and a modern CSS engine',
    topics: ['nextjs', 'react', 'frontend', 'web'],
    window: '90d',
    daysAgo: 67,
  },
  // ── mobile-client ─────────────────────────────────────────────────────
  {
    fullName: 'tauridesk/desktop-shell',
    stars: 6300,
    forks: 390,
    language: 'Rust',
    description: 'A Tauri desktop shell that ships your web app to macOS and Windows',
    topics: ['tauri', 'desktop', 'macos', 'windows'],
    window: '7d',
    daysAgo: 5,
  },
  {
    fullName: 'swiftui/ios-kit',
    stars: 9900,
    forks: 680,
    language: 'Swift',
    description: 'iOS and macOS app kit in Swift with a Kotlin multiplatform bridge',
    topics: ['ios', 'macos', 'swift', 'app'],
    window: '30d',
    daysAgo: 19,
  },
  {
    fullName: 'electronlab/clientcore',
    stars: 15800,
    forks: 1120,
    language: 'TypeScript',
    description: 'Electron desktop client with Android and iOS companion apps',
    topics: ['electron', 'android', 'ios', 'desktop'],
    window: '90d',
    daysAgo: 65,
  },
  // ── game-media ────────────────────────────────────────────────────────
  {
    fullName: 'unityforge/emu-core',
    stars: 6000,
    forks: 360,
    language: 'C++',
    description: 'Game emulator core with a rendering pipeline for Unity and Unreal projects',
    topics: ['emulator', 'rendering', 'unity', 'game'],
    window: '7d',
    daysAgo: 6,
  },
  {
    fullName: 'pixelrend/playstation-emu',
    stars: 11600,
    forks: 850,
    language: 'C++',
    description: 'PlayStation and Switch emulator with a modern rendering backend',
    topics: ['emulator', 'playstation', 'switch', 'rendering'],
    window: '30d',
    daysAgo: 23,
  },
  {
    fullName: 'gamestack/unreal-tools',
    stars: 18200,
    forks: 1300,
    language: 'C++',
    description: 'Unreal and Unity game tooling: rendering, assets and GTA-style mods',
    topics: ['game', 'unity', 'unreal', 'rendering'],
    window: '90d',
    daysAgo: 70,
  },
  // ── hardware-iot ──────────────────────────────────────────────────────
  {
    fullName: 'iotlab/firmware-kit',
    stars: 4900,
    forks: 290,
    language: 'C',
    description: 'Firmware toolkit for Arduino and Raspberry Pi with a device driver layer',
    topics: ['firmware', 'arduino', 'raspberry', 'driver'],
    window: '7d',
    daysAgo: 4,
  },
  {
    fullName: 'edgehardware/battery-mon',
    stars: 8900,
    forks: 600,
    language: 'C',
    description: 'IoT battery monitoring with embedded device drivers and a kernel module',
    topics: ['iot', 'battery', 'device', 'kernel-module'],
    window: '30d',
    daysAgo: 21,
  },
  {
    fullName: 'driverforge/embeddedos',
    stars: 14500,
    forks: 1010,
    language: 'C',
    description: 'Embedded OS for IoT devices: firmware, Arduino HAL and device drivers',
    topics: ['embedded', 'firmware', 'iot', 'arduino'],
    window: '90d',
    daysAgo: 68,
  },
  // ── 跨方向重叠样本（模拟真实数据的多方向命中） ─────────────────────────
  {
    fullName: 'nova-labs/agent-blender',
    stars: 5600,
    forks: 340,
    language: 'Python',
    description: 'Headless Blender automation driven by autonomous agents over MCP tool calling',
    topics: ['agent', 'blender', 'mcp', '3d'],
    window: '7d',
    daysAgo: 3,
  },
  {
    fullName: 'visionguard/privacy-vision',
    stars: 6300,
    forks: 400,
    language: 'Python',
    description: 'On-device vision pipeline with privacy-preserving image redaction',
    topics: ['on-device', 'vision', 'privacy', 'image'],
    window: '7d',
    daysAgo: 5,
  },
  {
    fullName: 'safeops/agent-sandbox',
    stars: 7400,
    forks: 500,
    language: 'Rust',
    description: 'Sandbox for autonomous agents with credential isolation and audit of tool calling',
    topics: ['sandbox', 'agent', 'credential', 'audit'],
    window: '30d',
    daysAgo: 15,
  },
  {
    fullName: 'wasmfront/wasm-ui',
    stars: 8100,
    forks: 560,
    language: 'Rust',
    description: 'Compile React components to WASM for fully offline on-device UI',
    topics: ['wasm', 'react', 'component', 'offline'],
    window: '30d',
    daysAgo: 28,
  },
  {
    fullName: 'datamind/rag-pipeline',
    stars: 13200,
    forks: 920,
    language: 'Python',
    description: 'ETL pipeline that builds a RAG knowledge base on Postgres with embeddings',
    topics: ['etl', 'pipeline', 'rag', 'postgres'],
    window: '90d',
    daysAgo: 58,
  },
  {
    fullName: 'cloudgame/game-server',
    stars: 11900,
    forks: 830,
    language: 'Go',
    description: 'Kubernetes operator for deploying game servers with built-in observability',
    topics: ['kubernetes', 'deploy', 'game', 'observability'],
    window: '90d',
    daysAgo: 62,
  },
];

/** 真实样本文件名 → 窗口。 */
const REAL_DATA_FILES: ReadonlyArray<{ file: string; window: WindowKey }> = [
  { file: 'gh-7d.json', window: '7d' },
  { file: 'gh-30d.json', window: '30d' },
  { file: 'gh-90d.json', window: '90d' },
];

interface RealSampleItem {
  full_name?: unknown;
  stargazers_count?: unknown;
  forks_count?: unknown;
  language?: unknown;
  description?: unknown;
  html_url?: unknown;
  topics?: unknown;
  created_at?: unknown;
}

export interface LoadedWindow {
  window: WindowKey;
  repos: RawRepo[];
}

function toInt(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : 0;
}

function toNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function normalizeRealItem(item: RealSampleItem): RawRepo | null {
  const fullName = toNullableString(item.full_name);
  const url = toNullableString(item.html_url);
  if (!fullName || !url) return null;
  return {
    fullName,
    stars: toInt(item.stargazers_count),
    forks: toInt(item.forks_count),
    language: toNullableString(item.language),
    description: toNullableString(item.description),
    url,
    topics: Array.isArray(item.topics) ? item.topics.filter((t): t is string => typeof t === 'string') : [],
    createdAt: toNullableString(item.created_at),
  };
}

/**
 * 尝试加载仓库根目录 data/gh-*.json 真实样本。
 * 任何一个文件读取失败都不抛错，返回已成功加载的部分。
 */
export function loadRealGithubSamples(): { windows: LoadedWindow[]; warnings: string[] } {
  const windows: LoadedWindow[] = [];
  const warnings: string[] = [];

  for (const entry of REAL_DATA_FILES) {
    const filePath = path.join(DATA_DIR, entry.file);
    try {
      if (!fs.existsSync(filePath)) {
        warnings.push(`未找到真实样本文件 ${entry.file}，跳过。`);
        continue;
      }
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        warnings.push(`${entry.file} 不是数组，跳过。`);
        continue;
      }
      const repos: RawRepo[] = [];
      for (const item of parsed as RealSampleItem[]) {
        const repo = normalizeRealItem(item);
        if (repo) repos.push(repo);
      }
      if (repos.length === 0) {
        warnings.push(`${entry.file} 没有有效仓库记录，跳过。`);
        continue;
      }
      windows.push({ window: entry.window, repos });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      warnings.push(`读取 ${entry.file} 失败：${reason}`);
    }
  }

  return { windows, warnings };
}

/** 内置演示数据 → 按窗口分组（createdAt 由「距今天数」换算）。 */
export function buildDemoWindows(now: Date = new Date()): LoadedWindow[] {
  const byWindow = new Map<WindowKey, RawRepo[]>();
  for (const window of WINDOW_KEYS) byWindow.set(window, []);

  for (const seed of DEMO_REPOS) {
    const createdAt = new Date(now.getTime() - seed.daysAgo * 86_400_000).toISOString();
    const repo: RawRepo = {
      fullName: seed.fullName,
      stars: seed.stars,
      forks: seed.forks,
      language: seed.language,
      description: seed.description,
      url: `https://github.com/${seed.fullName}`,
      topics: [...seed.topics],
      createdAt,
    };
    byWindow.get(seed.window)?.push(repo);
  }

  return [...byWindow.entries()]
    .filter(([, repos]) => repos.length > 0)
    .map(([window, repos]) => ({ window, repos }));
}
