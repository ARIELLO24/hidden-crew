import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // No build da Vercel a URL do servidor é obrigatória e precisa ser HTTPS (o Socket.IO usa WSS a partir dela).
  if (process.env.VERCEL) {
    const url = loadEnv(mode, '../../', 'VITE_').VITE_SERVER_URL ?? process.env.VITE_SERVER_URL;
    if (!url?.startsWith('https://')) {
      throw new Error('Defina VITE_SERVER_URL com a URL HTTPS do servidor (ex.: https://hidden-crew-server.onrender.com)');
    }
  }
  return {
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
  };
});
