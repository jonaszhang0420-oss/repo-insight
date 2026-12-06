#!/usr/bin/env node
import './config.mjs';

async function main() {
  const { FEISHU_RECEIVE_ID, FEISHU_RECEIVE_ID_TYPE, FEISHU_APP_ID, FEISHU_APP_SECRET } = process.env;
  if (FEISHU_RECEIVE_ID) {
    console.log(`已配置接收者：${FEISHU_RECEIVE_ID}（${FEISHU_RECEIVE_ID_TYPE || 'chat_id'}）`);
    return;
  }
  if (!FEISHU_APP_ID || !FEISHU_APP_SECRET) throw new Error('请在 .env 配置飞书应用凭据或直接填写 FEISHU_RECEIVE_ID。');
  const api = 'https://open.feishu.cn/open-apis';
  const tokenRes = await fetch(api + '/auth/v3/tenant_access_token/internal', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ app_id: FEISHU_APP_ID, app_secret: FEISHU_APP_SECRET }),
  });
  const token = await tokenRes.json();
  if (!tokenRes.ok || token.code !== 0 || !token.tenant_access_token) throw new Error('无法取得应用凭据，请检查飞书应用配置。');

  let pageToken = '';
  let count = 0;
  do {
    const query = new URLSearchParams({ page_size: '100' });
    if (pageToken) query.set('page_token', pageToken);
    const res = await fetch(api + '/im/v1/chats?' + query, {
      headers: { Authorization: 'Bearer ' + token.tenant_access_token }, signal: AbortSignal.timeout(15000),
    });
    const result = await res.json();
    if (!res.ok || result.code !== 0) throw new Error('无法读取群列表，请检查 im:chat:readonly 权限，或在 .env 手动填入接收者。');
    for (const chat of result.data.items ?? []) {
      console.log(`${chat.name}  ${chat.chat_id}`);
      count++;
    }
    pageToken = result.data.has_more ? result.data.page_token : '';
  } while (pageToken);
  console.log(`共 ${count} 个机器人可见群。选择目标后可将 chat_id 填入 FEISHU_RECEIVE_ID。`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
