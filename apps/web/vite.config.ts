import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `npm run dev:web` serves on :5173 with hot reload and forwards /ws to the game server on :3001.
// For playing with friends use `npm run online` instead (one port, built app).
export default defineConfig({
  plugins: [react()],
  // What is loaded when it is opened (later.tsx) is called part-….js; the pieces several parts share keep their own names.
  build: { rollupOptions: { output: { chunkFileNames: (c) => `assets/${c.isDynamicEntry ? 'part-' : ''}[name]-[hash].js` } } },
  server: {
    port: 5173,
    proxy: { '/ws': { target: 'ws://127.0.0.1:3001', ws: true } },
  },
});
