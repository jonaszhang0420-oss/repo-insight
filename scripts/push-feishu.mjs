#!/usr/bin/env node
/**
 * 一键推送趋势报告到飞书。
 *
 * 用法：
 *   node scripts/push-feishu.mjs --to <chat_id|open_id|email> [选项]
 *
 * 选项：
 *   --to <id>            接收者 ID（必需）
 *   --type <t>           chat_id | open_id | email | user_id（默认 chat_id）
 *   --snapshot <id>      快照 ID（默认最新）
 *   --format <f>         interactive | text（默认 interactive）
 *   --image <path>       内嵌图片路径（默认 output/heatmap.png，存在就带）
 *   --no-image           不内嵌图片
 *   --base <url>         服务地址（默认 http://127.0.0.1:8787）
 *
 * 凭据从 .env 读取（FEISHU_APP_ID / FEISHU_APP_SECRET）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { base as defaultBase, root } from './config.mjs';

function parseArgs(argv) {
  const options = {
    to: process.env.FEISHU_RECEIVE_ID || '',
    type: process.env.FEISHU_RECEIVE_ID_TYPE || 'chat_id',
    snapshot: null,
    format: 'interactive',
    image: null,
    noImage: false,
    base: defaultBase,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--to': options.to = argv[++i] ?? ''; break;
      case '--type': options.type = argv[++i] ?? 'chat_id'; break;
      case '--snapshot': options.snapshot = Number(argv[++i]); break;
      case '--format': options.format = argv[++i] ?? 'interactive'; break;
      case '--image': options.image = path.resolve(argv[++i]); break;
      case '--no-image': options.noImage = true; break;
      case '--base': options.base = (argv[++i] ?? '').replace(/\/$/, ''); break;
      default:
        if (!arg.startsWith('--') && !options.to) options.to = arg;
    }
  }
  return options;
}

const options = parseArgs(process.argv.slice(2));

async function main() {
  if (!options.to) {
    console.error('缺少 --to <接收者ID>。\n例：node scripts/push-feishu.mjs --to oc_xxxxxxxx --type chat_id');
    process.exit(1);
  }

  const appId = process.env.FEISHU_APP_ID;
  const appSecret = process.env.FEISHU_APP_SECRET;
  if (!appId || !appSecret) {
    console.error('未配置 FEISHU_APP_ID / FEISHU_APP_SECRET，请在 .env 中填写。');
    process.exit(1);
  }

  // 1. 解析快照
  let snapshotId = options.snapshot;
  if (!snapshotId) {
    const res = await fetch(`${options.base}/api/snapshots`);
    if (!res.ok) throw new Error(`获取快照列表失败：HTTP ${res.status}`);
    const body = await res.json();
    snapshotId = body?.data?.[0]?.id;
    if (!snapshotId) throw new Error('数据库里还没有快照，请先抓取数据。');
  }

  options.image ??= path.join(root, 'output', `heatmap-${snapshotId}.png`);
  // 2. 换 token
  const tokenRes = await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });
  const tokenBody = await tokenRes.json();
  if (tokenBody.code !== 0) throw new Error(`获取 token 失败：${tokenBody.msg}`);
  const token = tokenBody.tenant_access_token;

  // 3. 可选：上传图片
  let imageKey = null;
  if (!options.noImage && options.format === 'interactive') {
    if (fs.existsSync(options.image)) {
      try {
        const buf = fs.readFileSync(options.image);
        const form = new FormData();
        form.append('image_type', 'message');
        form.append('image', new Blob([new Uint8Array(buf)], { type: 'image/png' }), path.basename(options.image));
        const up = await fetch('https://open.feishu.cn/open-apis/im/v1/images', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const upBody = await up.json();
        if (upBody.code === 0) {
          imageKey = upBody.data.image_key;
          console.log(`✓ 图片已上传：${imageKey}`);
        } else {
          console.warn(`! 图片上传失败（继续发文字卡片）：${upBody.msg}`);
          console.warn('  需要应用权限 im:resource:upload');
        }
      } catch (error) {
        console.warn(`! 图片上传异常（继续发文字卡片）：${error.message}`);
      }
    } else {
      console.log('· 未找到图片，发送纯文字卡片（可先运行 npm run heatmap）');
    }
  }

  // 4. 组装消息
  const detailRes = await fetch(`${options.base}/api/snapshots/${snapshotId}`);
  const detailBody = await detailRes.json();
  if (!detailBody.ok) throw new Error(`获取快照详情失败：${detailBody.error?.message}`);
  const detail = detailBody.data;

  const payload = buildPayload(detail, options.format, imageKey);

  // 5. 发送
  const sendRes = await fetch(
    `https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=${encodeURIComponent(options.type)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({ receive_id: options.to, ...payload }),
    },
  );
  const sendBody = await sendRes.json();

  if (sendBody.code !== 0) {
    console.error(`✗ 发送失败：${sendBody.msg}（code ${sendBody.code}）`);
    if (sendBody.code === 230013) {
      console.error('  提示：机器人不在该会话中，或该用户未开通机器人。请先把机器人加进群/对话。');
    }
    if (sendBody.code === 230001) {
      console.error('  提示：receive_id 格式不对。chat_id 以 oc_ 开头，open_id 以 ou_ 开头。');
    }
    process.exit(1);
  }

  console.log(`✓ 已推送快照 #${detail.snapshot.id} 到 ${options.to}`);
  console.log(`  message_id: ${sendBody.data?.message_id}`);
  console.log(`  方向数: ${detail.trends.length} · 仓库数: ${detail.snapshot.repoCount}`);
  if (imageKey) console.log('  已内嵌热力图图片');
}

const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];

function buildPayload(detail, format, imageKey) {
  const s = detail.snapshot;
  const fmtTime = (iso) => {
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const compact = (n) => (n >= 10000 ? `${(n / 10000).toFixed(1)}万` : n.toLocaleString('en-US'));
  const shown = detail.trends.slice(0, 8);

  if (format === 'text') {
    const lines = [
      '🔥 Repo Insight · 技术趋势雷达',
      `统计窗口：${s.windows.join(' / ')}`,
      `仓库样本：${s.repoCount}`,
      `生成时间：${fmtTime(s.createdAt)}`,
      '',
    ];
    shown.forEach((t, i) => {
      lines.push(`${CIRCLED[i] ?? `${i + 1}.`} ${t.name} | 热度 ${t.heat.toFixed(1)} | ${t.repoCount} 仓库 | ${compact(t.totalStars)} stars`);
      if (t.topRepos[0]) lines.push(`   ${t.topRepos[0].fullName} — ${t.topRepos[0].url}`);
    });
    lines.push('', '由 Repo Insight 自动生成 · GitHub 公开数据');
    return { msg_type: 'text', content: JSON.stringify({ text: lines.join('\n') }) };
  }

  const elements = [
    {
      tag: 'div',
      text: {
        tag: 'lark_md',
        content: [
          `**统计窗口**：${s.windows.join(' / ')}`,
          `**仓库样本**：${s.repoCount}`,
          `**趋势方向**：${detail.trends.length}`,
          `**生成时间**：${fmtTime(s.createdAt)}`,
        ].join('\n'),
      },
    },
    { tag: 'hr' },
  ];

  shown.forEach((t, i) => {
    const top = t.topRepos[0];
    const lines = [
      `**${CIRCLED[i] ?? `${i + 1}.`} ${t.name}**  \`热度 ${t.heat.toFixed(1)}\``,
      `${t.repoCount} 个仓库 · ${compact(t.totalStars)} stars`,
    ];
    if (top) lines.push(`[${top.fullName}](${top.url})`);
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: lines.join('\n') } });
    elements.push({ tag: 'hr' });
  });

  const hidden = detail.trends.length - shown.length;
  if (hidden > 0) {
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: `另有 ${hidden} 个方向` } });
    elements.push({ tag: 'hr' });
  }

  if (imageKey) {
    elements.push({ tag: 'img', img_key: imageKey, alt: { tag: 'plain_text', content: '趋势热力图' } });
    elements.push({ tag: 'hr' });
  }

  elements.push({
    tag: 'note',
    elements: [{ tag: 'plain_text', content: '由 Repo Insight 自动生成 · GitHub 公开数据' }],
  });

  return {
    msg_type: 'interactive',
    content: JSON.stringify({
      config: { wide_screen_mode: true },
      header: {
        template: 'blue',
        title: { tag: 'plain_text', content: '🔥 Repo Insight · 技术趋势雷达' },
      },
      elements,
    }),
  };
}

main().catch((error) => {
  console.error(`✗ ${error.message}`);
  process.exit(1);
});
