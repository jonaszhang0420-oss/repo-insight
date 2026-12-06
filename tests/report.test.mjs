import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-insight-test-'));
process.env.DB_PATH = path.join(work, 'report.db');
process.env.FEISHU_APP_ID = 'test-app';
process.env.FEISHU_APP_SECRET = 'test-secret';
process.env.FEISHU_RECEIVE_ID = 'test-recipient';
process.env.FEISHU_RECEIVE_ID_TYPE = 'chat_id';
process.env.FEISHU_WEBHOOK = '';
const { createSnapshot, getDb, closeDb, getSnapshot, listSnapshots, listRepos } = await import('../server/dist/lib/db.js');
const { buildSnapshotDetail } = await import('../server/dist/lib/aggregate.js');
const { createApp } = await import('../server/dist/app.js');

const windows = ['7d', '30d', '90d'];
const snapshotTime = '2026-05-22T16:05:00Z';
function row(fullName, window, stars, heat, matchedTrends = ['ai-agent']) {
  return {
    fullName, window, stars, heat, matchedTrends, language: 'Go', createdAt: '2026-05-22T16:00:00Z',
    forks: 0, topics: [], url: 'https://github.com/' + fullName, description: '',
  };
}
const records = [
  row('A/Core', '7d', 100, 40), row('a/core', '30d', 105, 42),
  row('B/Tool', '30d', 80, 30), row('C/Other', '90d', 120, 99, []),
];
const snapshot = createSnapshot({ source: 'github', windows, createdAt: snapshotTime, repos: records });
const detail = buildSnapshotDetail(snapshot, listRepos(snapshot.id));
const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
const localFetch = globalThis.fetch;
after(async () => {
  await new Promise(resolve => server.close(resolve));
  closeDb();
  fs.rmSync(work, { recursive: true, force: true });
});

test('重叠窗口的热度、方向、语言与全站榜单使用同一份去重样本', () => {
  assert.equal(snapshot.repoCount, 3);
  assert.equal(detail.trends[0].repoCount, 2);
  assert.equal(detail.trends[0].totalStars, 185);
  assert.deepEqual(detail.languages, [{ language: 'Go', count: 3, stars: 305 }]);
  assert.equal(detail.topRepos[0].fullName, 'C/Other');
  assert.equal(detail.topRepos[0].trendName, undefined);
  assert.deepEqual(detail.trends[0].byWindow, { '7d': 100, '30d': 100, '90d': null });
});

test('打开旧版数据库时将窗口行数重算为仓库数，并保留所有窗口行', () => {
  closeDb();
  const old = new DatabaseSync(process.env.DB_PATH);
  old.exec('UPDATE snapshots SET repo_count=4; PRAGMA user_version=0;');
  old.close();
  assert.equal(getSnapshot(snapshot.id).repoCount, 3);
  assert.equal(listSnapshots()[0].repoCount, 3);
  assert.equal(listRepos(snapshot.id).length, 4);
  assert.equal(getDb().prepare('PRAGMA user_version').get().user_version, 1);
});

test('历史快照固定在采集时的北京时间，跨 UTC 午夜按同一日计数', () => {
  assert.equal(detail.releases.date, '2026-05-23');
  assert.equal(detail.releases.today.count, 3);
  assert.equal(detail.releases.timeline.series.at(-1).date, '2026-05-23');
  assert.equal(detail.summary.fastestGrowing, null);
});

test('查询没有新增的日期返回零，时间线以查询日收尾', async () => {
  const res = await localFetch(base + '/api/snapshots/1/releases?date=2026-05-24&days=2');
  const { data } = await res.json();
  assert.equal(data.today.count, 0);
  assert.deepEqual(data.timeline.series.map(p => [p.date, p.count]), [['2026-05-23', 3], ['2026-05-24', 0]]);
});

test('无效日历日期和小数时间窗口返回 400', async () => {
  for (const query of ['date=2026-02-30', 'days=0.5']) {
    assert.equal((await localFetch(base + '/api/snapshots/1/releases?' + query)).status, 400);
  }
});

function push(body) {
  return localFetch(base + '/api/push/feishu', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

test('已配置应用凭据时，显式 Webhook 仍使用所选群机器人', async t => {
  const webhook = 'https://open.feishu.cn/open-apis/bot/v2/hook/test';
  const post = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, webhook);
    assert.equal(JSON.parse(options.body).msg_type, 'interactive');
    return Response.json({ code: 0 });
  });
  const result = await (await push({ mode: 'webhook', webhookUrl: webhook })).json();
  assert.equal(result.data.via, 'webhook');
  assert.equal(post.mock.callCount(), 1);
});

test('飞书返回非 JSON 时记录失败，不把 HTTP 200 当成成功', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('unavailable'));
  const res = await push({ mode: 'webhook', webhookUrl: 'https://open.feishu.cn/open-apis/bot/v2/hook/test' });
  assert.equal(res.status, 502);
  const { data } = await (await localFetch(base + '/api/pushes')).json();
  assert.equal(data[0].status, 'failed');
});

test('应用身份的卡片和文本使用飞书所需的序列化 content', async t => {
  const messages = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/internal')) return Response.json({ code: 0, tenant_access_token: 'mock-token' });
    assert.ok(url.endsWith('/im/v1/messages?receive_id_type=chat_id'));
    messages.push(JSON.parse(options.body));
    return Response.json({ code: 0, data: { message_id: 'mock-id' } });
  });
  for (const format of ['interactive', 'text']) {
    const res = await push({ mode: 'app', format });
    assert.equal(res.status, 200);
  }
  assert.ok(JSON.parse(messages[0].content).elements);
  assert.ok(JSON.parse(messages[1].content).text);
  assert.equal(messages[0].receive_id, 'test-recipient');
});

test('Webhook 仅接受官方机器人地址，校验失败前不会联网', async t => {
  const outbound = t.mock.method(globalThis, 'fetch', async () => { throw Error('unexpected request'); });
  const res = await push({ mode: 'webhook', webhookUrl: 'https://example.com/test' });
  assert.equal(res.status, 400);
  assert.equal(outbound.mock.callCount(), 0);
});
