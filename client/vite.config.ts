import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@gamehub/shared/games': path.resolve(__dirname, '../shared/src/games'),
      '@gamehub/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  server: { port: 5173, host: true },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          phaser: ['phaser'],
          three: ['three'],
          physics: ['matter-js', '@dimforge/rapier3d-compat'],
          net: ['colyseus.js', 'howler'],
        },
      },
    },
  },
});
