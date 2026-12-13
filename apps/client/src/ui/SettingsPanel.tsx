import { useEffect, useState } from 'react';
import { Page } from './Page';
import { isAllowedInteractKey, keyLabel, updateSettings, useSettings } from '../state/settings';

export function SettingsPanel({ onBack }: { onBack: () => void }) {
  const settings = useSettings();
  const [capturing, setCapturing] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') {
        setCapturing(false);
        setMessage('Troca cancelada.');
        return;
      }
      if (!isAllowedInteractKey(e.code)) {
        setMessage(`A tecla ${keyLabel(e.code)} é reservada ou não é suportada. Escolha uma letra, número, Espaço, Enter ou Shift.`);
        return;
      }
      updateSettings({ interactKey: e.code });
      setCapturing(false);
      setMessage(`Tecla de interação: ${keyLabel(e.code)}.`);
    };
    // Captura antes do Esc da página.
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [capturing]);

  return (
    <Page title="Configurações" onBack={capturing ? () => undefined : onBack}>
      <section className="settings">
        <div className="setting">
          <div>
            <h2 id="interact-label">Tecla de interação</h2>
            <p>Usada para abrir terminais. Movimento usa WASD e setas.</p>
          </div>
          <button
            type="button"
            className={`btn keycap-btn${capturing ? ' is-capturing' : ''}`}
            aria-labelledby="interact-label"
            aria-describedby="settings-msg"
            onClick={() => {
              setCapturing(true);
              setMessage('Pressione a nova tecla. Esc cancela.');
            }}
          >
            {capturing ? 'Pressione uma tecla…' : <kbd>{keyLabel(settings.interactKey)}</kbd>}
          </button>
        </div>

        <div className="setting">
          <div>
            <h2 id="motion-label">Reduzir movimento</h2>
            <p>Câmera presa ao personagem, sem marcadores pulsando nem tremor de erro. Segue a preferência do sistema por padrão.</p>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(e) => updateSettings({ reducedMotion: e.target.checked })}
              aria-labelledby="motion-label"
            />
            <span aria-hidden="true" />
          </label>
        </div>

        <p id="settings-msg" className="settings__msg" role="status" aria-live="polite">
          {message}
        </p>
      </section>
    </Page>
  );
}
