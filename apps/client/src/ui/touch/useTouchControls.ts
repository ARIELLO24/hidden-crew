import { useSyncExternalStore } from 'react';
import { useSettings } from '../../state/settings';

const COARSE = '(pointer: coarse)';

function subscribe(cb: () => void): () => void {
  const mq = window.matchMedia?.(COARSE);
  mq?.addEventListener('change', cb);
  return () => mq?.removeEventListener('change', cb);
}
const coarsePointer = () => window.matchMedia?.(COARSE).matches === true;

/** Mostra joystick e botões? "auto" segue o ponteiro principal do aparelho (dedo = sim). */
export function useTouchControls(): boolean {
  const { touchControls } = useSettings();
  const coarse = useSyncExternalStore(subscribe, coarsePointer, () => false);
  return touchControls === 'on' || (touchControls === 'auto' && coarse);
}
