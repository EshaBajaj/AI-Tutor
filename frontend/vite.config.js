import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build straight into ../web, which FastAPI serves. Dev server proxies /api to uvicorn.
export default defineConfig({
  plugins: [react()],
  build: { outDir: '../web', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:8000' } },
});
