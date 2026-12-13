/**
 * Altura de mundo visível desejada (px). O canvas ocupa a janela inteira e a câmera usa
 * zoom inteiro (pixels nítidos); a altura visível fica perto de 270px em qualquer monitor.
 */
export const TARGET_VIEW_HEIGHT = 270;
export const MIN_VIEW_WIDTH = 320;

export function pixelZoomFor(width: number, height: number): number {
  const byHeight = Math.max(1, Math.round(height / TARGET_VIEW_HEIGHT));
  const byWidth = Math.max(1, Math.floor(width / MIN_VIEW_WIDTH));
  return Math.min(byHeight, byWidth);
}
