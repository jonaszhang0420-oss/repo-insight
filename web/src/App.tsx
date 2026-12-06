import { type JSX } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { TopBar } from './components/TopBar';
import { DashboardPage } from './pages/DashboardPage';
import { HeatmapPage } from './pages/HeatmapPage';
import { TrendDetailPage } from './pages/TrendDetailPage';
import { PushesPage } from './pages/PushesPage';

/**
 * 应用外壳：顶栏 + 路由出口（契约第十节的三条路由）。
 *
 * 附加：?view=heatmap 时进入"独立热力图"模式 —— 只渲染热力图，
 * 供 scripts/render-heatmap.mjs 截图生成分享图片。
 */
export function App(): JSX.Element {
  const [params] = useSearchParams();
  const standalone = params.get('view') === 'heatmap';

  if (standalone) {
    return (
      <div className="app app--standalone">
        <main className="app__main app__main--standalone">
          <HeatmapPage />
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <TopBar />
      <main className="app__main">
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/trend/:id" element={<TrendDetailPage />} />
          <Route path="/pushes" element={<PushesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="app__foot">
        <span>Repo Insight · 数据来自 GitHub 公开 API</span>
        <span className="app__foot-sep" aria-hidden>
          ·
        </span>
        <span>热度分由服务端按契约公式计算</span>
      </footer>
    </div>
  );
}
