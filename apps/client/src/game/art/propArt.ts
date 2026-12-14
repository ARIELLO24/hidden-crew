import type { PropKind } from '@hidden-crew/shared';
import { createPixelCanvas, outlineRegion, type PixelCanvas } from './canvas';
import { PAL } from './palette';

const T = 16;

export type ConsoleState = 'ready' | 'done' | 'offline';

/** Altura extra (px) que o prop ocupa acima da sua área de colisão. */
export const PROP_OVERHANG: Record<PropKind, number> = {
  console: 7,
  crate: 4,
  planter: 6,
  pipe: 2,
  tank: 12,
  bench: 3,
  antenna: 14,
  generator: 9,
};

function consoleArt(pc: PixelCanvas, oh: number, state: ConsoleState) {
  const y0 = oh;
  // Pedestal
  pc.rect(3, y0 + 6, 10, 9, PAL.steelDark);
  pc.rect(3, y0 + 6, 10, 1, PAL.steel);
  pc.rect(5, y0 + 9, 6, 1, PAL.outline);
  pc.rect(5, y0 + 11, 6, 1, PAL.outline);
  // Tela inclinada
  const screen = state === 'ready' ? PAL.screenReady : state === 'done' ? PAL.screenDone : PAL.screenOff;
  const hi = state === 'ready' ? PAL.screenReadyHi : state === 'done' ? PAL.screenDoneHi : PAL.screenOff;
  pc.rect(1, y0 - 6, 14, 12, PAL.steel);
  pc.rect(1, y0 - 6, 14, 1, PAL.steelHi);
  pc.rect(3, y0 - 4, 10, 7, screen);
  if (state === 'ready') {
    pc.rect(4, y0 - 3, 4, 1, hi);
    pc.rect(4, y0 - 1, 6, 1, hi);
    pc.rect(4, y0 + 1, 3, 1, hi);
  } else if (state === 'done') {
    // Marca de concluído (forma, não só cor).
    pc.px(5, y0, hi);
    pc.px(6, y0 + 1, hi);
    pc.px(7, y0, hi);
    pc.px(8, y0 - 1, hi);
    pc.px(9, y0 - 2, hi);
    pc.px(10, y0 - 3, hi);
  } else {
    pc.rect(5, y0 - 1, 6, 1, '#53606e');
  }
  pc.rect(2, y0 + 4, 12, 2, PAL.steelDark);
  pc.px(12, y0 + 4, state === 'offline' ? '#7a4a2a' : PAL.emberHi);
}

function crateArt(pc: PixelCanvas, w: number, h: number, oh: number) {
  pc.rect(1, 1, w - 2, h - 2 + oh, PAL.crate);
  pc.rect(1, 1, w - 2, oh, PAL.crateHi);
  pc.rect(1, oh, w - 2, 1, PAL.crateDark);
  pc.rect(1, h + oh - 3, w - 2, 2, PAL.crateDark);
  pc.rect(1, 1, 2, h + oh - 2, PAL.crateDark);
  pc.rect(w - 3, 1, 2, h + oh - 2, PAL.crateDark);
  // Travas metálicas
  for (let x = 6; x < w - 4; x += 10) {
    pc.rect(x, oh + 3, 3, h - 7, PAL.steel);
    pc.px(x + 1, oh + 4, PAL.steelHi);
  }
}

function generatorArt(pc: PixelCanvas, w: number, h: number, oh: number) {
  pc.rect(0, 2, w, h + oh - 3, PAL.steelDark);
  pc.rect(0, 2, w, 2, PAL.steel);
  pc.rect(0, 2, w, 1, PAL.steelHi);
  // Janelas do núcleo
  for (let x = 4; x < w - 6; x += 10) {
    pc.rect(x, oh + 2, 6, 10, PAL.outline);
    pc.rect(x + 1, oh + 3, 4, 8, PAL.ember);
    pc.rect(x + 2, oh + 4, 2, 4, PAL.emberHi);
  }
  // Ventilação
  for (let y = oh + 15; y < h + oh - 4; y += 3) pc.rect(2, y, w - 4, 1, PAL.outline);
  pc.rect(0, h + oh - 2, w, 1, PAL.wallBase);
}

/** Uma planta do canteiro; a espécie varia pela posição (determinístico). */
function plant(pc: PixelCanvas, x: number, base: number, kind: number, h: number) {
  switch (kind) {
    case 0: {
      // Folhosa em roseta.
      pc.rect(x - 2, base - 3, 5, 2, PAL.leafDark);
      pc.rect(x - 1, base - 5, 3, 2, PAL.leaf);
      pc.px(x - 2, base - 4, PAL.leaf);
      pc.px(x + 2, base - 4, PAL.leaf);
      pc.px(x, base - 5, PAL.leafHi);
      pc.px(x - 1, base - 3, PAL.leafHi);
      break;
    }
    case 1: {
      // Haste alta com fruto âmbar.
      pc.rect(x, base - 4 - h, 1, 4 + h, PAL.leafDark);
      pc.px(x - 1, base - 3 - Math.floor(h / 2), PAL.leaf);
      pc.px(x + 1, base - 2 - h, PAL.leaf);
      pc.rect(x, base - 6 - h, 2, 2, PAL.ember);
      pc.px(x, base - 6 - h, PAL.emberHi);
      break;
    }
    default: {
      // Broto em leque.
      pc.px(x, base - 2, PAL.leafDark);
      pc.px(x - 1, base - 3, PAL.leaf);
      pc.px(x + 1, base - 3, PAL.leaf);
      pc.px(x - 2, base - 4 - (h % 2), PAL.leafHi);
      pc.px(x + 2, base - 4, PAL.leafHi);
      pc.px(x, base - 4, PAL.leaf);
      pc.px(x, base - 5, PAL.leafHi);
    }
  }
}

function planterArt(pc: PixelCanvas, w: number, h: number, oh: number) {
  // Canteiro hidropônico: caixa metálica com painéis, régua de luz, bico de irrigação e plantas variadas.
  const top = oh + 6;
  pc.rect(0, top, w, h - 7, PAL.steelDark);
  pc.rect(0, top, w, 2, PAL.steel);
  pc.rect(0, top, w, 1, PAL.steelHi);
  for (let x = 0; x < w; x += 12) {
    pc.rect(x + 2, top + 4, 9, h - 14, '#353a41');
    pc.px(x + 3, top + 5, PAL.rivet);
    pc.px(x + 9, top + 5, PAL.rivet);
  }
  // Régua de luz de cultivo, com pontos acesos.
  pc.rect(2, top + h - 12, w - 4, 1, PAL.screenDone);
  for (let x = 4; x < w - 4; x += 6) pc.px(x, top + h - 12, PAL.growLight);
  // Bico de irrigação na lateral.
  pc.rect(w - 4, top + 2, 2, 3, PAL.steelHi);
  pc.px(w - 3, top + 5, PAL.liquid);
  pc.rect(0, h + oh - 2, w, 1, PAL.wallBase);
  // Terra com borda úmida.
  pc.rect(2, oh + 4, w - 4, 3, PAL.soil);
  pc.rect(2, oh + 6, w - 4, 1, PAL.soilShadow);
  for (let x = 3; x < w - 3; x += 2) if ((x * 5) % 7 === 0) pc.px(x, oh + 5, PAL.soilDot);
  // Plantas a cada 5 px, alternando espécie e altura.
  for (let x = 4, i = 0; x < w - 3; x += 5, i++) {
    const kind = (i * 7 + Math.floor(w / 5)) % 3;
    plant(pc, x, oh + 5, kind, (i * 3) % 4);
  }
}

function pipeArt(pc: PixelCanvas, w: number, h: number, oh: number) {
  if (h >= w) {
    pc.rect(4, 0, 8, h + oh, PAL.steel);
    pc.rect(5, 0, 2, h + oh, PAL.steelHi);
    for (let y = 6; y < h + oh; y += 14) pc.rect(3, y, 10, 3, PAL.steelDark);
  } else {
    pc.rect(0, oh + 4, w, 8, PAL.steel);
    pc.rect(0, oh + 5, w, 2, PAL.steelHi);
    for (let x = 6; x < w; x += 14) pc.rect(x, oh + 3, 3, 10, PAL.steelDark);
    pc.rect(0, oh + 12, w, 2, 'rgba(0,0,0,0.3)');
  }
}

function tankArt(pc: PixelCanvas, w: number, h: number, oh: number) {
  pc.rect(2, 0, w - 4, 4, PAL.steel);
  pc.rect(2, 0, w - 4, 1, PAL.steelHi);
  pc.rect(3, 4, w - 6, h + oh - 9, PAL.glass);
  pc.rect(3, 12, w - 6, h + oh - 17, PAL.liquid);
  pc.rect(5, 6, 2, h + oh - 14, '#9cc7cf');
  for (let i = 0; i < 4; i++) pc.px(10 + ((i * 5) % 14), 16 + i * 6, '#8fe0cc');
  pc.rect(1, h + oh - 5, w - 2, 5, PAL.steelDark);
  pc.rect(1, h + oh - 5, w - 2, 1, PAL.steel);
}

function benchArt(pc: PixelCanvas, w: number, h: number, oh: number) {
  // Mesa de operações: tampo com borda, painel embutido e luzes de estado.
  const bottom = h + oh;
  pc.rect(1, bottom - 6, w - 2, 5, PAL.steelDark);
  for (let x = 3; x < w - 3; x += 8) pc.rect(x, bottom - 5, 2, 4, PAL.outline);
  pc.rect(0, 0, w, bottom - 6, PAL.steel);
  pc.rect(0, 0, w, 1, PAL.steelHi);
  pc.rect(0, bottom - 7, w, 1, '#3a4048');
  pc.rect(3, 3, w - 6, bottom - 12, '#2b3037');
  pc.rect(3, 3, w - 6, 1, PAL.outline);
  const cx = Math.floor(w / 2);
  if (w >= 48) {
    // Painel central e luzes.
    pc.rect(cx - 8, 6, 16, Math.max(4, bottom - 18), '#1d2a2b');
    pc.rect(cx - 6, 8, 12, 1, PAL.screenReady);
    pc.rect(cx - 6, 10, 7, 1, '#2f7c72');
    for (let x = 6; x < cx - 10; x += 5) pc.px(x, 6, x % 2 ? PAL.ember : PAL.screenDoneHi);
    for (let x = cx + 12; x < w - 5; x += 5) pc.px(x, 6, x % 2 ? PAL.screenDoneHi : PAL.ember);
  } else {
    for (let x = 6; x < w - 6; x += 12) pc.rect(x, 6, 6, 1, '#4e5661');
  }
}

function antennaArt(pc: PixelCanvas, w: number, h: number, oh: number) {
  const cx = Math.floor(w / 2);
  pc.rect(cx - 6, h + oh - 10, 12, 9, PAL.steelDark);
  pc.rect(cx - 6, h + oh - 10, 12, 1, PAL.steel);
  pc.rect(cx - 1, 10, 3, h + oh - 18, PAL.steel);
  // Prato
  pc.rect(cx - 10, 4, 20, 6, '#8b949e');
  pc.rect(cx - 8, 2, 16, 2, '#9aa3ad');
  pc.rect(cx - 8, 10, 16, 2, '#6a727c');
  pc.rect(cx, 0, 1, 4, PAL.steelHi);
  pc.px(cx, 0, PAL.ember);
}

/** Desenha um prop. A imagem tem a altura da área de colisão mais o PROP_OVERHANG. */
export function renderPropCanvas(kind: PropKind, wTiles: number, hTiles: number, state: ConsoleState = 'ready'): HTMLCanvasElement {
  const w = wTiles * T;
  const h = hTiles * T;
  const oh = PROP_OVERHANG[kind];
  const pc = createPixelCanvas(w, h + oh);
  switch (kind) {
    case 'console':
      consoleArt(pc, oh, state);
      break;
    case 'crate':
      crateArt(pc, w, h, oh);
      break;
    case 'generator':
      generatorArt(pc, w, h, oh);
      break;
    case 'planter':
      planterArt(pc, w, h, oh);
      break;
    case 'pipe':
      pipeArt(pc, w, h, oh);
      break;
    case 'tank':
      tankArt(pc, w, h, oh);
      break;
    case 'bench':
      benchArt(pc, w, h, oh);
      break;
    case 'antenna':
      antennaArt(pc, w, h, oh);
      break;
  }
  outlineRegion(pc, 0, 0, w, h + oh, PAL.outline);
  return pc.canvas;
}
