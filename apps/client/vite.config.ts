import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // .env único na raiz do monorepo (ver .env.example).
  envDir: '../../',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: {
    target: 'es2022',
    // O Phaser sozinho passa de 1 MB; fica num chunk próprio, cacheável entre versões do jogo.
    chunkSizeWarningLimit: 1600,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ debugName: 'phaser-vendor', name: (id: string) => (/[\\/]node_modules[\\/].*phaser/.test(id) ? 'phaser' : null) }],
        },
      },
    },
  },
});
