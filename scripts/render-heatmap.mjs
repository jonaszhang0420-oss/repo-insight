#!/usr/bin/env node
/**
 * 生成独立热力图 PNG（供飞书推送 / 存档分享）。
 *
 * 用 headless Chrome 渲染项目的 /heatmap 页面，截取趋势热力图区域。
 * 相比整页截图，这张图只包含热力图本体，适合直接发到群里。
 *
 * 用法：
 *   node scripts/render-heatmap.mjs [snapshotId] [--out output/heatmap.png]
 *
 * 前置：服务已启动（npm run dev 或 npm start）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';
import { base as defaultBase, root } from './config.mjs';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

function findBrowser() {
  for (const candidate of CHROME_CANDIDATES) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* 继续找 */
    }
  }
  return null;
}

function parseArgs(argv) {
  const options = { snapshotId: null, out: null, base: null, wait: 20000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') {
      options.out = path.resolve(argv[++i]);
    } else if (arg === '--base') {
      options.base = argv[++i];
    } else if (arg === '--wait') {
      options.wait = Number(argv[++i]);
    } else if (!arg.startsWith('--') && /^\d+$/.test(arg)) {
      options.snapshotId = Number(arg);
    }
  }
  return options;
}

const options = parseArgs(process.argv.slice(2));
const base = (options.base ?? defaultBase).replace(/\/$/, '');

function savePng(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, bytes);
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

async function main() {
  const browser = findBrowser();
  if (!browser) {
    console.error('未找到 Chrome / Edge。请安装 Chrome，或设置 CHROME_PATH 环境变量。');
    process.exit(1);
  }

  // 确认服务在线，并解析快照 id
  let snapshotId = options.snapshotId;
  try {
    const health = await fetch(`${base}/api/health`);
    if (!health.ok) throw new Error(`HTTP ${health.status}`);
  } catch (error) {
    console.error(`无法连接 ${base}，请先启动服务（npm run dev）。\n${error.message}`);
    process.exit(1);
  }

  if (!snapshotId) {
    const res = await fetch(`${base}/api/snapshots`);
    const body = await res.json();
    snapshotId = body?.data?.[0]?.id ?? null;
    if (!snapshotId) {
      console.error('数据库里还没有快照，请先在页面点「立即抓取」。');
      process.exit(1);
    }
  }

  const instance = await chromium.launch({ executablePath: browser, headless: true });
  try {
    const page = await instance.newPage({ viewport: { width: 1200, height: 1080 }, deviceScaleFactor: 2 });
    page.setDefaultTimeout(options.wait);
    await page.goto(`${base}/?s=${snapshotId}&view=heatmap`, { waitUntil: 'domcontentloaded' });
    const chart = page.locator(`[data-heatmap-snapshot="${snapshotId}"]`);
    await chart.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const png = await chart.screenshot({ animations: 'disabled' });
    const canonical = path.join(root, 'output', `heatmap-${snapshotId}.png`);
    const output = options.out ?? path.join(root, 'output', 'heatmap.png');
    savePng(canonical, png);
    if (output !== canonical) savePng(output, png);
    console.log(`热力图已生成：${output}（快照 #${snapshotId}）`);
  } finally {
    await instance.close();
  }
}

main().catch((error) => {
  console.error(`生成失败：${error.message}`);
  process.exit(1);
});
