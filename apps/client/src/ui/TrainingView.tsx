import { useCallback, useEffect, useRef, useState } from 'react';
import type { TaskKind } from '@hidden-crew/shared';
import { createGame } from '../game/createGame';
import { STATION, taskInfo } from '../game/content';
import { EventBus, type GameBus, type GameEvents } from '../state/bus';
import { keyLabel, useSettings } from '../state/settings';
import { SymbolMatchTask } from './tasks/SymbolMatchTask';
import { Dialog } from './Dialog';

interface OpenTask {
  interactableId: string;
  kind: TaskKind;
  seed: number;
}

/** Tarefas que contam no treinamento: apenas as já implementadas. */
const TRAINING_TASKS = STATION.interactables.filter((i) => taskInfo(i.task).implemented);

export function TrainingView({ onExit }: { onExit: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  /** Barramento do jogo atual. Um por instância: um jogo em destruição não fala com a UI viva. */
  const busRef = useRef<GameBus | null>(null);
  const settings = useSettings();
  const [ready, setReady] = useState(false);
  const [room, setRoom] = useState<string | null>(null);
  const [hint, setHint] = useState<GameEvents['world:hint']>(null);
  const [openTask, setOpenTask] = useState<OpenTask | null>(null);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [paused, setPaused] = useState(false);
  const [summaryDismissed, setSummaryDismissed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const bus: GameBus = new EventBus<GameEvents>();
    busRef.current = bus;
    const game = createGame(host, bus, 'rust');
    const offs = [
      bus.on('world:ready', () => setReady(true)),
      bus.on('world:room', ({ roomName }) => setRoom(roomName)),
      bus.on('world:hint', setHint),
      bus.on('world:task-open', ({ interactableId, kind }) =>
        setOpenTask({ interactableId, kind, seed: Math.floor(Math.random() * 2 ** 31) }),
      ),
    ];
    return () => {
      offs.forEach((off) => off());
      bus.clear();
      if (busRef.current === bus) busRef.current = null;
      // O Phaser destrói no próximo quadro; o barramento já está isolado.
      game.destroy(true);
    };
  }, []);

  const closeTask = useCallback(
    (completed: boolean) => {
      if (!openTask) return;
      const id = openTask.interactableId;
      if (completed) setDone((d) => new Set(d).add(id));
      setOpenTask(null);
      busRef.current?.emit('ui:task-closed', { interactableId: id, completed });
    },
    [openTask],
  );

  const setPause = useCallback(
    (value: boolean) => {
      setPaused(value);
      busRef.current?.emit('ui:input-lock', { locked: value });
    },
    [],
  );

  const allDone = done.size === TRAINING_TASKS.length;
  const showSummary = allDone && !summaryDismissed && !openTask;

  // O resumo final bloqueia o movimento enquanto está aberto.
  useEffect(() => {
    if (!showSummary) return;
    busRef.current?.emit('ui:input-lock', { locked: true });
    return () => busRef.current?.emit('ui:input-lock', { locked: false });
  }, [showSummary]);

  // Esc: fecha a tarefa; senão alterna a pausa.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (openTask) closeTask(false);
      else if (showSummary) setSummaryDismissed(true);
      else setPause(!paused);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openTask, paused, showSummary, closeTask, setPause]);

  const completeOpenTask = useCallback(() => closeTask(true), [closeTask]);

  return (
    <div className="training">
      <div
        ref={hostRef}
        className="training__canvas"
        data-testid="game-host"
        aria-label="Estação Ferrugem-7. Use WASD ou setas para mover."
        role="application"
      />

      {!ready && (
        <p className="training__loading" role="status">
          Pressurizando a estação…
        </p>
      )}

      {ready && (
        <div className="hud" aria-hidden={!!openTask || paused}>
          <div className="hud__room" data-testid="hud-room">
            <span className="hud__label">Local</span>
            <strong>{room ?? 'Corredor'}</strong>
          </div>

          <section className="hud__tasks" aria-label="Tarefas de treinamento">
            <h2 className="hud__label">
              Tarefas {done.size}/{TRAINING_TASKS.length}
            </h2>
            <ul>
              {TRAINING_TASKS.map((t) => {
                const isDone = done.has(t.id);
                const roomName = STATION.rooms.find((r) => r.id === t.room)?.name ?? t.room;
                return (
                  <li key={t.id} className={isDone ? 'is-done' : ''} data-testid={`hud-task-${t.id}`}>
                    <span className="check" aria-hidden="true">
                      {isDone ? '■' : '□'}
                    </span>
                    {roomName}: {taskInfo(t.task).title}
                    <span className="sr-only">{isDone ? ' (concluída)' : ' (pendente)'}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          {hint && !openTask && !paused && (
            <div className={`hud__hint${hint.available ? '' : ' is-offline'}`} role="status" data-testid="hud-hint">
              {hint.available ? (
                <>
                  <kbd>{keyLabel(settings.interactKey)}</kbd> {hint.title}
                </>
              ) : (
                <>Terminal offline · {hint.title} (em desenvolvimento)</>
              )}
            </div>
          )}

          <p className="hud__controls">
            WASD/setas mover · {keyLabel(settings.interactKey)} usar · Esc pausa
          </p>
        </div>
      )}

      {openTask && (
        <Dialog
          title={taskInfo(openTask.kind).title}
          description={taskInfo(openTask.kind).description}
          onClose={() => closeTask(false)}
          testId="task-dialog"
        >
          {openTask.kind === 'symbol-match' && (
            <SymbolMatchTask
              taskId={openTask.interactableId}
              seed={openTask.seed}
              reducedMotion={settings.reducedMotion}
              onComplete={completeOpenTask}
            />
          )}
        </Dialog>
      )}

      {paused && !openTask && (
        <Dialog title="Pausa" onClose={() => setPause(false)} testId="pause-dialog">
          <div className="dialog__actions">
            <button type="button" className="btn btn--primary" onClick={() => setPause(false)} autoFocus>
              Continuar
            </button>
            <button type="button" className="btn" onClick={onExit}>
              Sair para o menu
            </button>
          </div>
        </Dialog>
      )}

      {showSummary && (
        <Dialog title="Treinamento concluído" onClose={() => setSummaryDismissed(true)} testId="summary-dialog">
          <p>Você completou as {TRAINING_TASKS.length} tarefas de treinamento disponíveis.</p>
          <div className="dialog__actions">
            <button type="button" className="btn btn--primary" onClick={onExit} autoFocus>
              Voltar ao menu
            </button>
            <button type="button" className="btn" onClick={() => setSummaryDismissed(true)}>
              Continuar explorando
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
