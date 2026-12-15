/**
 * Altura de mundo visível desejada (px). O canvas ocupa a janela inteira e a câmera usa
 * zoom inteiro (pixels nítidos); a altura visível fica perto de 270px em qualquer monitor.
 */
export const TARGET_VIEW_HEIGHT = 270;
export const MIN_VIEW_WIDTH = 320;

/** Telas baixas (celular deitado): mostra menos mundo para o personagem não ficar minúsculo. */
export const SHORT_SCREEN = 540;
export const SHORT_VIEW_HEIGHT = 180;

export function pixelZoomFor(width: number, height: number): number {
  const target = height < SHORT_SCREEN ? SHORT_VIEW_HEIGHT : TARGET_VIEW_HEIGHT;
  const byHeight = Math.max(1, Math.round(height / target));
  const byWidth = Math.max(1, Math.floor(width / MIN_VIEW_WIDTH));
  return Math.min(byHeight, byWidth);
}
