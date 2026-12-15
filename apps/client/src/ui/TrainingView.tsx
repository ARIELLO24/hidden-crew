import { useCallback, useEffect, useRef, useState } from 'react';
import { applyTaskAction, startTask, taskView, type AnyTaskSession, type TaskAction, type TaskKind } from '@hidden-crew/shared';
import { createGame } from '../game/createGame';
import { STATION, taskInfo } from '../game/content';
import { EventBus, type GameBus, type GameEvents } from '../state/bus';
import { keyLabel, updateSettings, useSettings } from '../state/settings';
import { TUTORIAL_STEPS, advanceTutorial } from './tutorial';
import { TaskPanel } from './tasks/TaskPanel';
import { Dialog } from './Dialog';
import { TouchControls } from './touch/TouchControls';
import { useTouchControls } from './touch/useTouchControls';

interface OpenTask {
  interactableId: string;
  kind: TaskKind;
  session: AnyTaskSession;
}

/** Tarefas do treinamento: todos os terminais de tarefa (consoles de ação só funcionam online). */
const TRAINING_TASKS = STATION.interactables.flatMap((i) => (i.kind === 'task' ? [i] : []));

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
  const [tutorial, setTutorial] = useState<number | null>(() => (settings.tutorialDone ? null : 0));
  const [moved, setMoved] = useState(false);
  const touch = useTouchControls();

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
        setOpenTask({ interactableId, kind, session: startTask(kind, interactableId, Math.floor(Math.random() * 2 ** 31), performance.now()) }),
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

  // Tutorial: primeiro movimento detectado pelas teclas; os outros sinais já existem na tela.
  useEffect(() => {
    if (moved || tutorial === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) setMoved(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moved, tutorial]);
  const nearTerminal = !!hint?.available;
  // Avanço calculado no render (estado derivado; nunca volta atrás).
  if (tutorial !== null) {
    const next = advanceTutorial(tutorial, { moved, nearTerminal, taskOpen: !!openTask, tasksDone: done.size });
    if (next !== tutorial) setTutorial(next);
  }
  const endTutorial = useCallback(() => {
    setTutorial(null);
    updateSettings({ tutorialDone: true });
  }, []);
  const step = tutorial === null ? null : TUTORIAL_STEPS[tutorial];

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

  const onTaskAction = useCallback(
    (a: TaskAction) => setOpenTask((t) => (t ? { ...t, session: applyTaskAction(t.session, a, performance.now()) } : t)),
    [],
  );

  // Tarefa concluída fecha sozinha depois de um instante de confirmação.
  const completed = openTask?.session.status === 'completed';
  useEffect(() => {
    if (!completed) return;
    const t = window.setTimeout(() => closeTask(true), settings.reducedMotion ? 400 : 900);
    return () => window.clearTimeout(t);
  }, [completed, closeTask, settings.reducedMotion]);

  return (
    <div className={`training${touch ? ' has-touch' : ''}`}>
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
                  {!touch && <kbd>{keyLabel(settings.interactKey)}</kbd>} {hint.title}
                </>
              ) : (
                <>
                  {hint.title} · {hint.note ?? 'indisponível'}
                </>
              )}
            </div>
          )}

          {step && !openTask && !paused && !showSummary && (
            <aside className="tutorial" aria-label="Tutorial" data-testid="tutorial" data-step={step.id}>
              <p className="hud__label">
                Tutorial · {(tutorial ?? 0) + 1}/{TUTORIAL_STEPS.length}
              </p>
              <h2 aria-live="polite">{step.title}</h2>
              <p>{((touch && step.touchBody) || step.body).replace('{key}', keyLabel(settings.interactKey))}</p>
              <div className="tutorial__actions">
                {step.done === null ? (
                  <button type="button" className="btn btn--small btn--primary" onClick={endTutorial}>
                    Entendi
                  </button>
                ) : (
                  <button type="button" className="btn btn--small" onClick={endTutorial}>
                    Pular tutorial
                  </button>
                )}
              </div>
            </aside>
          )}

          {!touch && (
            <p className="hud__controls">
              WASD/setas mover · {keyLabel(settings.interactKey)} usar · Esc pausa
            </p>
          )}
        </div>
      )}

      {ready && touch && !openTask && !paused && !showSummary && (
        <TouchControls
          hint={hint}
          onDir={(dir) => busRef.current?.emit('ui:touch-dir', dir)}
          onUse={() => busRef.current?.emit('ui:interact', {})}
          onMenu={() => setPause(true)}
          onMove={() => setMoved(true)}
        />
      )}

      {openTask && (
        <Dialog
          title={taskInfo(openTask.kind).title}
          description={taskInfo(openTask.kind).description}
          onClose={() => closeTask(false)}
          testId="task-dialog"
        >
          <TaskPanel view={taskView(openTask.session)} reducedMotion={settings.reducedMotion} onAction={onTaskAction} />
        </Dialog>
      )}

      {paused && !openTask && (
        <Dialog title="Pausa" onClose={() => setPause(false)} testId="pause-dialog">
          <div className="dialog__actions">
            <button type="button" className="btn btn--primary" onClick={() => setPause(false)} autoFocus>
              Continuar
            </button>
            {tutorial === null && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setTutorial(0);
                  setMoved(false);
                  setPause(false);
                }}
              >
                Rever tutorial
              </button>
            )}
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
