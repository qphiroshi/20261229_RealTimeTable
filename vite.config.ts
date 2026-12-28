import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 開発サーバーおよびビルド設定
// /api/odpt へのリクエストを公共交通オープンデータセンター（ODPT）へプロキシし、CORSを回避する
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/odpt': {
        target: 'https://api.odpt.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/odpt/, ''),
      },
    },
  },
});
