import { useEffect, useState } from 'react';
import { Page } from './Page';
import { play, unlockAudio } from '../audio/sfx';
import { isAllowedInteractKey, keyLabel, updateSettings, useSettings, type TouchMode } from '../state/settings';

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

        <div className="setting">
          <div>
            <h2 id="volume-label">Volume dos efeitos</h2>
            <p>Sons sintetizados no próprio navegador: tarefas, alertas, reuniões e resultado.</p>
          </div>
          <div className="setting__audio">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.volume * 100)}
              onChange={(e) => updateSettings({ volume: Number(e.target.value) / 100 })}
              aria-labelledby="volume-label"
              aria-valuetext={`${Math.round(settings.volume * 100)}%`}
              disabled={settings.muted}
            />
            <span className="setting__value" aria-hidden="true">
              {Math.round(settings.volume * 100)}%
            </span>
            <button
              type="button"
              className="btn btn--small"
              onClick={() => {
                unlockAudio();
                window.setTimeout(() => play('task-complete'), 30);
              }}
              disabled={settings.muted}
            >
              Testar
            </button>
          </div>
        </div>

        <div className="setting">
          <div>
            <h2 id="mute-label">Silenciar</h2>
            <p>Desliga todos os efeitos sonoros.</p>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.muted}
              onChange={(e) => updateSettings({ muted: e.target.checked })}
              aria-labelledby="mute-label"
            />
            <span aria-hidden="true" />
          </label>
        </div>

        <div className="setting">
          <div>
            <h2 id="touch-label">Controles de toque</h2>
            <p>Joystick e botão Usar na tela, para celular e tablet. No automático, aparecem em telas de toque.</p>
          </div>
          <select
            className="setting__select"
            value={settings.touchControls}
            onChange={(e) => updateSettings({ touchControls: e.target.value as TouchMode })}
            aria-labelledby="touch-label"
          >
            <option value="auto">Automático</option>
            <option value="on">Sempre</option>
            <option value="off">Nunca</option>
          </select>
        </div>

        <p id="settings-msg" className="settings__msg" role="status" aria-live="polite">
          {message}
        </p>
      </section>
    </Page>
  );
}
