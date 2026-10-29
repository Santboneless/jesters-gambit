import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `npm run dev:web` serves on :5173 with hot reload and forwards /ws to the game server on :3001.
// For playing with friends use `npm run online` instead (one port, built app).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/ws': { target: 'ws://127.0.0.1:3001', ws: true } },
  },
});
