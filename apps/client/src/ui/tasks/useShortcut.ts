import { useEffect, useRef } from 'react';

/**
 * Atalho de teclado global enquanto o painel está aberto. O handler devolve true quando
 * consumiu a tecla (aí o padrão do navegador é cancelado).
 */
export function useShortcut(handler: (e: KeyboardEvent) => boolean): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (ref.current(e)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
