import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // 本機開發時把 /api 轉給 backend
  server: { host: true, port: 5173, proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:3000' } },
});
