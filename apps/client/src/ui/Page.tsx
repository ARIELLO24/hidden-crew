import { useEffect, type ReactNode } from 'react';

/** Página secundária simples, com voltar por botão ou Esc. */
export function Page({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onBack();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);
  return (
    <div className="page">
      <header className="page__header">
        <button type="button" className="btn btn--ghost btn--small" onClick={onBack} autoFocus>
          ← Voltar
        </button>
        <h1>{title}</h1>
      </header>
      <main className="page__body">{children}</main>
    </div>
  );
}
