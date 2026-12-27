import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const SERVER = process.env.WIKI_SERVER ?? 'http://127.0.0.1:8080';

// The server refuses a write whose Origin and Host differ, so the browser's Host must survive.
const proxy = { target: SERVER, changeOrigin: false };

export default defineConfig({
  plugins: [react()],
  build: { assetsDir: '_assets' },
  server: {
    proxy: { '/api': proxy, '/files': proxy },
  },
});
