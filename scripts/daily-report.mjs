#!/usr/bin/env node
/**
 * 每日热点推送 —— 抓取 GitHub 最新趋势，生成热力图，发到飞书。
 *
 * 设计成「跑一次就退出」的幂等任务，由系统计划任务（Windows 任务计划程序 /
 * cron）在每天 9:00 调用。这样不依赖本进程常驻，机器重启也不会失效。
 *
 * 用法：
 *   node scripts/daily-report.mjs                    # 完整流程
 *   node scripts/daily-report.mjs --no-image         # 不发图片
 *   node scripts/daily-report.mjs --dry-run          # 只抓取，不推送
 *   node scripts/daily-report.mjs --windows 7d,30d   # 指定窗口
 *
 * 退出码：0 成功，1 失败（便于计划任务记录状态）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { root, base as BASE } from './config.mjs';

const LOG_DIR = path.join(root, 'data', 'logs');
const LARK_CLI =
  process.env.LARK_CLI ??
  path.join(process.env.APPDATA ?? '', 'npm', 'node_modules', '@larksuite', 'cli', 'bin', 'lark-cli.exe');

/* ------------------------------------------------------------------ */
/* 工具                                                                */
/* ------------------------------------------------------------------ */

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const file = path.join(LOG_DIR, `daily-${reportDay()}.log`);
    fs.appendFileSync(file, `${line}\n`, 'utf8');
  } catch {
    /* 日志失败不影响主流程 */
  }
}

function parseArgs(argv) {
  const o = { noImage: false, dryRun: false, windows: ['7d', '30d', '90d'], perPage: 60, minStars: 200 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--no-image') o.noImage = true;
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--windows') o.windows = (argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--per-page') o.perPage = Number(argv[++i]);
    else if (a === '--min-stars') o.minStars = Number(argv[++i]);
    else throw new Error(`未知选项：${a}`);
  }
  if (!Number.isInteger(o.perPage) || o.perPage < 1 || o.perPage > 100) {
    throw new Error('--per-page 应为 1 到 100 的整数');
  }
  if (!Number.isInteger(o.minStars) || o.minStars < 0 || o.minStars > 1_000_000) {
    throw new Error('--min-stars 应为 0 到 1000000 的整数');
  }
  if (!o.windows.length || o.windows.some(w => !['7d', '30d', '90d'].includes(w))) {
    throw new Error('--windows 可选 7d、30d、90d');
  }
  return o;
}

/** 运行子进程并收集输出。 */
function run(command, args, options = {}) {
  return new Promise((resolve) => {
    // 不用 shell：避免 Windows 下路径含空格（Program Files）被拆断，
    // 也避免参数转义问题。
    const child = spawn(command, args, {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      timeout: 90_000,
      ...options,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (c) => {
      stdout += c;
    });
    child.stderr.on('data', (c) => {
      stderr += c;
    });
    child.on('error', (e) => resolve({ code: -1, stdout, stderr: `${stderr}${e.message}` }));
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

/** 调用 lark-cli 并解析 JSON 输出。 */
async function lark(args) {
  const res = await run(LARK_CLI, [...args, '--json']);
  const text = res.stdout.trim();
  // CLI 有时在 JSON 前打印提示行，取最后一个 JSON 对象
  const start = text.lastIndexOf('\n{');
  const candidate = start >= 0 ? text.slice(start + 1) : text;
  try {
    return { ...JSON.parse(candidate), _exit: res.code };
  } catch {
    return { ok: false, error: { message: `CLI 输出无法解析: ${text.slice(-300)}${res.stderr.slice(-200)}` }, _exit: res.code };
  }
}

/* ------------------------------------------------------------------ */
/* 主流程                                                              */
/* ------------------------------------------------------------------ */

const options = parseArgs(process.argv.slice(2));
const CHAT_ID = process.env.FEISHU_RECEIVE_ID;
const RECEIVE_TYPE = process.env.FEISHU_RECEIVE_ID_TYPE || 'chat_id';

/** 确保服务在线；不在线就用已有构建产物起一个临时实例。 */
let serverProc = null;
async function ensureServer() {
  const probe = async () => {
    try {
      const res = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) return false;
      const health = await res.json();
      return health?.ok === true && health.data?.status === 'up' && typeof health.data?.dbRepos === 'number';
    } catch {
      return false;
    }
  };

  if (await probe()) {
    log(`服务已在线：${BASE}`);
    return true;
  }

  const entry = path.join(root, 'server', 'dist', 'index.js');
  if (!fs.existsSync(entry)) {
    log(`✗ 找不到服务端构建产物 ${entry}，请先运行 npm run build`);
    return false;
  }

  log('服务未运行，启动临时实例…');
  // stdio 用 pipe 而不是 ignore：ignore 时子进程在某些 Windows 计划任务环境下
  // 拿不到有效句柄会立刻退出。同时把输出收起来便于排错。
  let serverLog = '';
  serverProc = spawn(process.execPath, ['--env-file-if-exists=../.env', 'dist/index.js'], {
    cwd: path.join(root, 'server'),
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
    windowsHide: true,
  });
  serverProc.stdout?.setEncoding('utf8');
  serverProc.stderr?.setEncoding('utf8');
  serverProc.stdout?.on('data', (c) => {
    serverLog += c;
  });
  serverProc.stderr?.on('data', (c) => {
    serverLog += c;
  });
  serverProc.on('exit', (code) => {
    if (code !== null && code !== 0) log(`  临时实例退出 code=${code}: ${serverLog.slice(-300)}`);
  });

  for (let i = 0; i < 60; i += 1) {
    await new Promise((r) => setTimeout(r, 500));
    if (serverProc.exitCode !== null || serverProc.signalCode) return false;
    if (await probe()) {
      log('临时实例已就绪');
      return true;
    }
  }
  log(`✗ 临时实例启动超时${serverLog ? `：${serverLog.slice(-300)}` : ''}`);
  return false;
}

function shutdownServer() {
  if (serverProc && serverProc.exitCode === null && !serverProc.killed) serverProc.kill();
}

async function main() {
  const startedAt = Date.now();
  log('══════ 每日热点任务开始 ══════');

  if (!(await ensureServer())) {
    throw new Error('服务不可用，任务中止');
  }

  // ---------- 1. 抓取 ----------
  log(`抓取 GitHub 趋势（窗口 ${options.windows.join('/')}，每窗口 ${options.perPage} 条）…`);
  let snapshotId = null;
  try {
    const res = await fetch(`${BASE}/api/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ windows: options.windows, perPage: options.perPage, minStars: options.minStars }),
      signal: AbortSignal.timeout(240_000),
    });
    const body = await res.json();
    if (!body.ok) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
    snapshotId = body.data.snapshotId;
    log(`✓ 抓取完成：快照 #${snapshotId}，${body.data.repoCount} 个仓库，耗时 ${body.data.durationMs}ms`);
    if (body.data.warnings?.length) log(`  警告：${body.data.warnings.join('; ')}`);
  } catch (error) {
    throw new Error(`抓取失败：${error.message}`);
  }

  // ---------- 2. 取详情 ----------
  const detailRes = await fetch(`${BASE}/api/snapshots/${snapshotId}`, { signal: AbortSignal.timeout(15000) });
  const detailBody = await detailRes.json();
  if (!detailBody.ok) {
    throw new Error(`读取快照失败：${detailBody.error?.message}`);
  }
  const detail = detailBody.data;
  log(`✓ 聚合完成：${detail.trends.length} 个方向，Top1 = ${detail.trends[0]?.name ?? '—'}`);

  const card = buildCard(detail, snapshotId);
  if (options.dryRun) {
    const preview = path.join(root, 'output', 'daily-preview.json');
    fs.mkdirSync(path.dirname(preview), { recursive: true });
    fs.writeFileSync(preview, JSON.stringify(card, null, 2), 'utf8');
    log(`--dry-run：日报预览已写入 ${preview}`);
    log('══════ 完成 ══════');
    return;
  }

  // ---------- 3. 生成热力图 ----------
  let imagePath = null;
  if (!options.noImage) {
    const out = path.join(root, 'output', `heatmap-${snapshotId}.png`);
    log('生成热力图…');
    const res = await run(process.execPath, [path.join(root, 'scripts', 'render-heatmap.mjs'), String(snapshotId), '--base', BASE, '--out', out]);
    if (res.code === 0 && fs.existsSync(out)) {
      imagePath = out;
      log(`✓ 热力图：${out}（${Math.round(fs.statSync(out).size / 1024)} KB）`);
    } else {
      log(`! 热力图生成失败，降级为纯文字卡片：${res.stderr.slice(-200)}`);
    }
  }

  // ---------- 4. 推送 ----------
  if (!CHAT_ID) throw new Error('请在 .env 配置 FEISHU_RECEIVE_ID。');
  if (imagePath) {
    const up = await lark(['im', 'images', 'create', '--data', '{"image_type":"message"}', '--file', imagePath, '--as', 'bot']);
    if (up.ok && up._exit === 0 && up.data?.image_key) {
      card.elements.splice(-1, 0, { tag: 'img', img_key: up.data.image_key, alt: { tag: 'plain_text', content: '趋势热力图' } });
    } else {
      log('图片上传失败，继续发送文字卡片。');
    }
  }

  const cardFile = path.join(root, 'data', `.daily-card-${randomUUID()}.json`);
  // 同一天同一接收者的定时重试复用飞书消息去重键。
  const uuid = createHash('sha256').update([detail.releases.date, RECEIVE_TYPE, CHAT_ID].join('|')).digest('hex').slice(0, 40);
  try {
    fs.writeFileSync(cardFile, JSON.stringify({ receive_id: CHAT_ID, msg_type: 'interactive', content: JSON.stringify(card), uuid }));
    const sent = await lark([
      'api', 'POST', '/open-apis/im/v1/messages',
      '--params', JSON.stringify({ receive_id_type: RECEIVE_TYPE }), '--data', `@${cardFile}`, '--as', 'bot',
    ]);
    if (!sent.ok || sent._exit !== 0 || !sent.data?.message_id) throw new Error(`飞书发送失败：${sent.error?.message ?? '未收到消息 ID'}`);
    log(`✓ 日报已发送：${sent.data.message_id}`);
  } finally {
    fs.rmSync(cardFile, { force: true });
  }

  const elapsed = Math.round((Date.now() - startedAt) / 1000);
  log(`══════ 完成，耗时 ${elapsed}s ══════`);
}

/* ------------------------------------------------------------------ */
/* 卡片组装                                                            */
/* ------------------------------------------------------------------ */

const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];

function compact(n) {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return n.toLocaleString('en-US');
}

function fmtTime(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 计算「加速中 / 回落中」的方向。 */
function analyzeMomentum(trends) {
  const accelerated = [];
  const cooling = [];
  for (const t of trends) {
    const w7 = t.byWindow['7d'];
    const w90 = t.byWindow['90d'];
    if (w7 === null || w7 === undefined || w90 === null || w90 === undefined) continue;
    const delta = w7 - w90;
    if (delta >= 20) accelerated.push({ name: t.name, w7, w90, delta });
    else if (delta <= -20) cooling.push({ name: t.name, w7, w90, delta });
  }
  accelerated.sort((a, b) => b.delta - a.delta);
  cooling.sort((a, b) => a.delta - b.delta);
  return { accelerated, cooling };
}

function buildCard(detail, snapshotId) {
  const s = detail.snapshot;
  const trends = detail.trends;
  const { accelerated, cooling } = analyzeMomentum(trends);
  const dateLabel = detail.releases.date;

  const elements = [];

  // 概览
  elements.push({
    tag: 'div',
    text: {
      tag: 'lark_md',
      content: [
        `**📅 ${dateLabel} · 技术热点雷达**`,
        `统计窗口：${s.windows.join(' / ')}　仓库样本：**${s.repoCount}**　方向：**${trends.length}**`,
        `生成时间：${fmtTime(s.createdAt)}`,
      ].join('\n'),
    },
  });
  elements.push({ tag: 'hr' });

  // ---------- 当天发布（新增）----------
  const rel = detail.releases;
  if (rel) {
    const lines = [];
    const relDate = rel.date;
    const isToday = relDate === reportDay();
    lines.push(`**🗓 ${isToday ? '今天' : relDate} 新项目（${rel.today.count} 个）**`);

    if (rel.today.count === 0) {
      lines.push('样本内该日期暂无新建仓库。');
    } else {
      lines.push(`共 **${rel.today.count}** 个 · 合计 ${compact(rel.today.totalStars)} stars`);

      if (rel.today.topTrends.length > 0) {
        const dirLine = rel.today.topTrends
          .slice(0, 4)
          .map((t) => `${t.name}(${t.count})`)
          .join(' · ');
        lines.push(`**方向分布**：${dirLine}`);
      }

      if (rel.repos.length > 0) {
        lines.push('');
        lines.push('**当天最热新项目**');
        for (const repo of rel.repos.slice(0, 5)) {
          const lang = repo.language ? ` · ${repo.language}` : '';
          lines.push(`· [${repo.fullName}](${repo.url})　★${compact(repo.stars)}${lang}`);
        }
      }
    }

    // 时间线：最近 7 天的新增趋势
    if (rel.timeline?.series?.length) {
      const recent = rel.timeline.series;
      const spark = recent.map((p) => `${p.date.slice(5)}=${p.count}`).join('  ');
      lines.push('');
      lines.push(`**近 ${recent.length} 天新增**：${spark}`);
      if (rel.timeline.peak) {
        lines.push(`峰值：${rel.timeline.peak.date}（${rel.timeline.peak.count} 个）　日均：${rel.timeline.average}`);
      }
    }

    elements.push({ tag: 'div', text: { tag: 'lark_md', content: lines.join('\n') } });
    elements.push({ tag: 'hr' });
  }

  if (detail.topRepos?.length) {
    const projects = detail.topRepos.slice(0, 5).map((repo, index) =>
      `${index + 1}. [${repo.fullName}](${repo.url}) · ★${compact(repo.stars)} · ${repo.language ?? '未标注语言'}`);
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: ['**热门项目 Top 5**', ...projects].join('\n') } });
    elements.push({ tag: 'hr' });
  }

  // 今日 Top 5
  elements.push({
    tag: 'div',
    text: { tag: 'lark_md', content: '**🔥 今日最热方向**' },
  });
  trends.slice(0, 5).forEach((t, i) => {
    const top = t.topRepos[0];
    const lines = [
      `**${CIRCLED[i] ?? `${i + 1}.`} ${t.name}**　\`热度 ${t.heat.toFixed(1)}\``,
      `${t.repoCount} 个仓库 · ${compact(t.totalStars)} stars`,
    ];
    if (top) lines.push(`[${top.fullName}](${top.url}) ★${compact(top.stars)}`);
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: lines.join('\n') } });
  });
  elements.push({ tag: 'hr' });

  // 动量分析
  if (accelerated.length > 0 || cooling.length > 0) {
    const lines = ['**📈 样本窗口热度对比（7 天与 90 天）**'];
    for (const a of accelerated.slice(0, 3)) {
      lines.push(`🚀 **${a.name}** 短窗口较高：${a.w90.toFixed(1)} → ${a.w7.toFixed(1)}（+${a.delta.toFixed(1)}）`);
    }
    for (const c of cooling.slice(0, 3)) {
      lines.push(`📉 **${c.name}** 短窗口较低：${c.w90.toFixed(1)} → ${c.w7.toFixed(1)}（${c.delta.toFixed(1)}）`);
    }
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: lines.join('\n') } });
    elements.push({ tag: 'hr' });
  }

  // 语言分布
  if (detail.languages?.length) {
    const langLine = detail.languages
      .slice(0, 6)
      .map((l) => `${l.language}(${l.count})`)
      .join(' · ');
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: `**💻 语言分布**\n${langLine}` } });
    elements.push({ tag: 'hr' });
  }

  elements.push({
    tag: 'note',
    elements: [
      {
        tag: 'plain_text',
        content: `Repo Insight 每日自动生成 · 快照 #${snapshotId} · 数据来自 GitHub 公开 API`,
      },
    ],
  });

  return {
    config: { wide_screen_mode: true },
    header: {
      template: 'blue',
      title: { tag: 'plain_text', content: `🔥 ${dateLabel} 技术热点速递` },
    },
    elements,
  };
}

/** 本地时区的今天（YYYY-MM-DD）。 */
function reportDay() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
}

/* ------------------------------------------------------------------ */

main()
  .catch((error) => {
    log(`✗ 未捕获异常：${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    shutdownServer();
  });
