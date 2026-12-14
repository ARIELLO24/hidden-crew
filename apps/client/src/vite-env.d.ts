/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL do servidor de jogo (Socket.IO). Padrão: http://127.0.0.1:3001 */
  readonly VITE_SERVER_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
