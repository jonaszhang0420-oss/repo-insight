/**
 * 飞书 OAuth 授权回调（一次性，用于获取用户 open_id）。
 *
 * 流程：
 * 1. 用户在浏览器打开 /api/oauth/login
 * 2. 跳转飞书授权页，用户确认
 * 3. 飞书带 code 回跳 /api/oauth/callback
 * 4. 本服务用 code 换 user_access_token，再查 user_info 拿 open_id
 * 5. 把 open_id 显示在页面上，并写入 data/.feishu_user.json
 */
import { Router } from 'express';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { FEISHU_APP_ID, FEISHU_APP_SECRET, DATA_DIR, PORT } from '../lib/paths.js';

export const oauthRouter = Router();

const FEISHU_BASE = 'https://open.feishu.cn/open-apis';
const USER_FILE = path.join(DATA_DIR, '.feishu_user.json');

function escapeHtml(value: string | undefined): string {
  return (value ?? '—').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]!);
}

function html(body: string): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>Repo Insight · 飞书授权</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0f19;color:#e2e8f0;
       font-family:ui-sans-serif,system-ui,"Segoe UI",sans-serif;padding:24px}
  .card{max-width:640px;width:100%;background:#111827;border:1px solid #1f2937;border-radius:14px;padding:28px}
  h1{margin:0 0 6px;font-size:20px}
  p{color:#94a3b8;font-size:14px;line-height:1.7;margin:8px 0}
  code{background:#0b1220;border:1px solid #1f2937;border-radius:6px;padding:2px 7px;
       font-family:ui-monospace,Consolas,monospace;color:#7dd3fc;font-size:13px;word-break:break-all}
  .big{font-size:16px;color:#34d399;font-weight:600;margin:14px 0;word-break:break-all}
  a.btn{display:inline-block;margin-top:18px;background:#4f46e5;color:#fff;text-decoration:none;
        padding:10px 18px;border-radius:9px;font-size:14px;font-weight:600}
  .err{color:#f87171}
</style></head><body><div class="card">${body}</div></body></html>`;
}

/** 步骤 1：跳转到飞书授权页。 */
oauthRouter.get('/login', (req, res) => {
  if (req.hostname !== '127.0.0.1') {
    res.redirect(`http://127.0.0.1:${PORT}/api/oauth/login`);
    return;
  }
  if (!FEISHU_APP_ID) {
    res.status(400).type('html').send(html('<h1 class="err">未配置 FEISHU_APP_ID</h1><p>请在 .env 中填写应用凭据。</p>'));
    return;
  }
  const state = randomBytes(32).toString('hex');
  res.cookie('repo_oauth_state', state, { httpOnly: true, sameSite: 'lax', maxAge: 600_000, path: '/api/oauth' });
  const redirect = `http://127.0.0.1:${PORT}/api/oauth/callback`;
  const url =
    `${FEISHU_BASE}/authen/v1/index?app_id=${encodeURIComponent(FEISHU_APP_ID)}` +
    `&redirect_uri=${encodeURIComponent(redirect)}&state=${state}`;
  res.redirect(url);
});

/** 步骤 2：飞书回跳，用 code 换 open_id。 */
oauthRouter.get('/callback', async (req, res) => {
  const state = /(?:^|;\s*)repo_oauth_state=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  res.clearCookie('repo_oauth_state', { path: '/api/oauth' });
  if (!state || state !== req.query.state) {
    res.status(400).type('html').send(html('<p>授权会话无效，请从本机重新授权。</p>'));
    return;
  }
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!code) {
    res.status(400).type('html').send(
      html(`<h1 class="err">没有收到授权码</h1><p>飞书回跳时未带 code。</p>
        <a class="btn" href="/api/oauth/login">重新授权</a>`),
    );
    return;
  }

  try {
    // 1) 应用身份 token
    const appTokenRes = await fetch(`${FEISHU_BASE}/auth/v3/app_access_token/internal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ app_id: FEISHU_APP_ID, app_secret: FEISHU_APP_SECRET }),
    });
    const appToken = (await appTokenRes.json()) as { code?: number; app_access_token?: string; msg?: string };
    if (appToken.code !== 0 || !appToken.app_access_token) {
      throw new Error(`获取 app_access_token 失败：${appToken.msg ?? appToken.code}`);
    }

    // 2) 用 code 换 user_access_token
    const userTokenRes = await fetch(`${FEISHU_BASE}/authen/v1/oidc/access_token`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${appToken.app_access_token}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({ grant_type: 'authorization_code', code }),
    });
    const userToken = (await userTokenRes.json()) as {
      code?: number;
      msg?: string;
      data?: { access_token?: string; open_id?: string; name?: string; email?: string };
    };
    if (userToken.code !== 0 || !userToken.data?.access_token) {
      throw new Error(`换取 user_access_token 失败：${userToken.msg ?? userToken.code}`);
    }

    // 3) 查用户信息
    const infoRes = await fetch(`${FEISHU_BASE}/authen/v1/user_info`, {
      headers: { Authorization: `Bearer ${userToken.data.access_token}` },
    });
    const info = (await infoRes.json()) as {
      code?: number;
      msg?: string;
      data?: { open_id?: string; name?: string; en_name?: string; email?: string; user_id?: string };
    };
    if (info.code !== 0 || !info.data?.open_id) {
      throw new Error(`获取用户信息失败：${info.msg ?? info.code}`);
    }

    const user = info.data;
    const record = {
      openId: user.open_id,
      userId: user.user_id ?? null,
      name: user.name ?? user.en_name ?? null,
      email: user.email ?? null,
      capturedAt: new Date().toISOString(),
    };
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(USER_FILE, JSON.stringify(record, null, 2), 'utf8');

    res.type('html').send(
      html(`
        <h1>✓ 授权成功</h1>
        <p>你的飞书身份已获取，已写入 <code>data/.feishu_user.json</code></p>
        <p class="big">open_id: ${escapeHtml(user.open_id)}</p>
        <p>昵称：${escapeHtml(user.name)}　邮箱：${escapeHtml(user.email)}</p>
        <p>现在可以直接推送了：</p>
        <p><code>npm run push -- --to ${escapeHtml(user.open_id)} --type open_id</code></p>
        <a class="btn" href="/">返回仪表盘</a>
      `),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).type('html').send(
      html(`<h1 class="err">授权失败</h1><p>${escapeHtml(message)}</p>
        <a class="btn" href="/api/oauth/login">重新授权</a>`),
    );
  }
});

/** 查询已捕获的身份。 */
oauthRouter.get('/whoami', (_req, res) => {
  try {
    if (!fs.existsSync(USER_FILE)) {
      res.json({ ok: true, data: null });
      return;
    }
    res.json({ ok: true, data: JSON.parse(fs.readFileSync(USER_FILE, 'utf8')) });
  } catch {
    res.json({ ok: true, data: null });
  }
});
