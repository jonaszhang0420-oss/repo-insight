/**
 * 服务入口：初始化数据库 → 按需生成种子快照 → 启动 HTTP 服务。
 *
 * 环境变量（见 .env.example）：
 *   PORT             默认 8787
 *   DB_PATH          默认 ../data/repo-insight.db（相对 server 目录）
 *   SEED_DEMO        默认 1；库中无快照时生成种子快照
 *   GITHUB_TOKEN     可选，GitHub 抓取用
 *   FEISHU_WEBHOOK   可选，推送默认 webhook
 */
import { createApp } from './app.js';
import { closeDb, countRepos, countSnapshots, getDb } from './lib/db.js';
import { DB_PATH, PORT, SEED_DEMO } from './lib/paths.js';
import { hasGithubToken } from './lib/github.js';
import { seedIfEmpty } from './services/ingest.js';

function bootstrap(): void {
  getDb();

  const seeded = seedIfEmpty();
  if (seeded) {
    console.log(
      `[repo-insight] 已生成种子快照 #${seeded.snapshotId}（${seeded.repoCount} 条仓库记录，窗口 ${seeded.windows.join('/')}）`,
    );
    for (const warning of seeded.warnings) {
      console.warn(`[repo-insight] 种子提示：${warning}`);
    }
  } else if (SEED_DEMO) {
    console.log(`[repo-insight] 已有快照 ${countSnapshots()} 个，跳过种子生成。`);
  }

  const app = createApp();

  const server = app.listen(PORT, '127.0.0.1', () => {
    console.log(`[repo-insight] 服务已启动：http://127.0.0.1:${PORT}`);
    console.log(`[repo-insight] 数据库：${DB_PATH}`);
    console.log(`[repo-insight] 仓库记录：${countRepos()} 条`);
    console.log(`[repo-insight] GitHub Token：${hasGithubToken() ? '已配置' : '未配置（匿名仓库搜索）'}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`[repo-insight] 收到 ${signal}，正在关闭…`);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(0);
    }, 3000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

try {
  bootstrap();
} catch (error) {
  console.error('[repo-insight] 启动失败：', error);
  process.exit(1);
}
