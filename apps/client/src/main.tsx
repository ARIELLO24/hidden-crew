import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { playedLog, unlockAudio } from './audio/sfx';
import './styles.css';

// O áudio só pode começar depois de um gesto do jogador.
for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, unlockAudio, { capture: true, passive: true });
if (import.meta.env.DEV) (window as unknown as { __hiddenCrewSounds: typeof playedLog }).__hiddenCrewSounds = playedLog;

const root = document.getElementById('root');
if (!root) throw new Error('Elemento #root ausente');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
