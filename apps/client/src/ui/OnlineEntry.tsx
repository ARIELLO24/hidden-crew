import { useId, useState, type FormEvent } from 'react';
import { PlayerNameSchema, RoomCodeSchema, ROOM_CODE_LENGTH } from '@hidden-crew/shared';
import type { JoinIntent } from '../network/OnlineSession';
import { loadName, saveName } from '../network/sessionStore';
import { Page } from './Page';

interface Props {
  mode: 'create' | 'join';
  onBack: () => void;
  onSubmit: (intent: JoinIntent) => void;
  /** Mensagem de uma tentativa anterior que falhou. */
  error?: string | null;
}

/** Formulário para criar sala ou entrar por código. Valida com os mesmos schemas do servidor. */
export function OnlineEntry({ mode, onBack, onSubmit, error }: Props) {
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const nameId = useId();
  const codeId = useId();
  const errId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = PlayerNameSchema.safeParse(name);
    if (!n.success) return setProblem(n.error.issues[0]?.message ?? 'Nome inválido.');
    if (mode === 'join') {
      const c = RoomCodeSchema.safeParse(code);
      if (!c.success) return setProblem(`O código tem ${ROOM_CODE_LENGTH} caracteres (letras e números, sem 0, 1, I, L ou O).`);
      saveName(n.data);
      onSubmit({ kind: 'join', code: c.data, name: n.data });
    } else {
      saveName(n.data);
      onSubmit({ kind: 'create', name: n.data });
    }
  };

  const message = problem ?? error ?? null;

  return (
    <Page title={mode === 'create' ? 'Criar sala' : 'Entrar com código'} onBack={onBack}>
      <form className="entry" onSubmit={submit} noValidate aria-describedby={message ? errId : undefined}>
        <label htmlFor={nameId}>Seu nome na estação</label>
        <input
          id={nameId}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setProblem(null);
          }}
          maxLength={16}
          autoComplete="nickname"
          autoFocus
          required
        />
        <p className="entry__help">Até 16 caracteres: letras, números, espaço, _ ou -. Não use seu nome completo.</p>

        {mode === 'join' && (
          <>
            <label htmlFor={codeId}>Código da sala</label>
            <input
              id={codeId}
              className="entry__code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase().replace(/\s/g, ''));
                setProblem(null);
              }}
              maxLength={ROOM_CODE_LENGTH}
              autoComplete="off"
              spellCheck={false}
              inputMode="text"
              required
            />
          </>
        )}

        {message && (
          <p id={errId} className="entry__error" role="alert">
            {message}
          </p>
        )}

        <button type="submit" className="btn btn--primary">
          {mode === 'create' ? 'Criar sala' : 'Entrar'}
        </button>
      </form>
    </Page>
  );
}
