import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { InputDir } from '@hidden-crew/shared';
import type { GameEvents } from '../../state/bus';
import { joystickDir, sameDir } from './joystick';

const RADIUS = 52;
const ZERO: InputDir = { x: 0, y: 0 };

interface Props {
  /** Direção atual do joystick (só quando muda). */
  onDir: (dir: InputDir) => void;
  /** Botão Usar: o mesmo que a tecla de interação. */
  onUse: () => void;
  hint: GameEvents['world:hint'];
  /** Abre a pausa do treinamento (o equivalente ao Esc). Online, o botão Menu da partida já fica na tela. */
  onMenu?: () => void;
  menuLabel?: string;
  /** Botão Usar (no lobby não há o que usar e o painel da sala ocupa o canto). */
  showUse?: boolean;
  /** Primeiro movimento pelo joystick (tutorial). */
  onMove?: () => void;
}

/**
 * Controles de toque: joystick virtual à esquerda e botões Usar/Menu à direita.
 * O joystick só manda a direção (8 setores, como o teclado); quem anda é a cena, com as mesmas regras.
 */
export function TouchControls({ onDir, onUse, hint, onMenu, menuLabel = 'Pausa', onMove, showUse = true }: Props) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const dirRef = useRef<InputDir>(ZERO);
  const pointerRef = useRef<number | null>(null);

  const send = (dir: InputDir) => {
    if (sameDir(dir, dirRef.current)) return;
    dirRef.current = dir;
    onDir(dir);
    if (dir.x !== 0 || dir.y !== 0) onMove?.();
  };

  // Ao sumir (painel aberto, pausa, fim de jogo), o personagem para.
  const onDirRef = useRef(onDir);
  useEffect(() => {
    onDirRef.current = onDir;
  }, [onDir]);
  useEffect(
    () => () => {
      if (!sameDir(dirRef.current, ZERO)) onDirRef.current(ZERO);
      dirRef.current = ZERO;
    },
    [],
  );

  const track = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const s = joystickDir(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), RADIUS);
    setKnob(s.knob);
    send(s.dir);
  };
  const release = () => {
    pointerRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    send(ZERO);
  };

  const usable = !!hint?.available;
  return (
    <div className="touch" data-testid="touch-controls">
      <div
        className={`touch__stick${active ? ' is-active' : ''}`}
        data-testid="touch-stick"
        aria-hidden="true"
        onPointerDown={(e) => {
          if (pointerRef.current !== null) return;
          pointerRef.current = e.pointerId;
          try {
            // Mantém o arrasto mesmo se o dedo sair do círculo.
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ponteiro já encerrado: segue sem captura.
          }
          setActive(true);
          track(e);
        }}
        onPointerMove={(e) => e.pointerId === pointerRef.current && track(e)}
        onPointerUp={(e) => e.pointerId === pointerRef.current && release()}
        onPointerCancel={(e) => e.pointerId === pointerRef.current && release()}
        onLostPointerCapture={(e) => e.pointerId === pointerRef.current && release()}
      >
        <span className="touch__knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>

      <div className="touch__buttons">
        {onMenu && (
          <button type="button" className="touch__menu" onClick={onMenu} data-testid="touch-menu">
            {menuLabel}
          </button>
        )}
        {showUse && (
          <button
            type="button"
            className="touch__use"
            disabled={!usable}
            onClick={onUse}
            data-testid="touch-use"
            aria-label={usable ? `Usar: ${hint.title}` : 'Usar'}
          >
            Usar
          </button>
        )}
      </div>
    </div>
  );
}
