import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build into ../public: Vercel serves it from the CDN (FastAPI serves it locally). Dev server proxies /api to uvicorn.
export default defineConfig({
  plugins: [react()],
  build: { outDir: '../public', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:8000' } },
});
