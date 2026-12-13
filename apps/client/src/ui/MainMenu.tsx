import { useMemo } from 'react';
import type { Screen } from '../App';
import { renderMapCanvas } from '../game/art/mapArt';
import { STATION } from '../game/content';
import { CrewLineup } from './CrewLineup';

export function MainMenu({ onNavigate }: { onNavigate: (s: Screen) => void }) {
  const backdrop = useMemo(() => renderMapCanvas(STATION).toDataURL(), []);
  return (
    <div className="menu" style={{ ['--map-backdrop' as string]: `url(${backdrop})` }}>
      <main className="menu__panel">
        <p className="eyebrow">Estação Ferrugem-7 · órbita baixa</p>
        <h1 className="menu__title">
          Hidden <span>Crew</span>
        </h1>
        <p className="menu__lead">
          Dedução social numa estação em órbita. Cumpra tarefas, observe quem anda com quem e descubra os infiltrados antes
          que a estação pare.
        </p>

        <nav className="menu__actions" aria-label="Menu principal">
          <button type="button" className="btn btn--primary" onClick={() => onNavigate('training')} autoFocus>
            Treinamento local
            <small>Explore a estação e pratique as tarefas sozinho</small>
          </button>
          <div className="menu__online" role="group" aria-labelledby="online-label">
            <p id="online-label" className="menu__online-label">
              Partida online <span className="tag">em construção</span>
            </p>
            <div className="menu__online-buttons">
              <button type="button" className="btn" disabled aria-describedby="online-label">
                Criar sala
              </button>
              <button type="button" className="btn" disabled aria-describedby="online-label">
                Entrar com código
              </button>
            </div>
          </div>
          <div className="menu__secondary">
            <button type="button" className="btn btn--ghost" onClick={() => onNavigate('howto')}>
              Como jogar
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => onNavigate('settings')}>
              Configurações
            </button>
          </div>
        </nav>
      </main>

      <aside className="menu__crew" aria-hidden="false">
        <CrewLineup count={5} scale={6} />
      </aside>

      <footer className="menu__footer">
        <span>Protótipo · etapa 2 de 7</span>
        <span>Arte, mapa e código originais</span>
      </footer>
    </div>
  );
}
