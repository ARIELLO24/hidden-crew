import type Phaser from 'phaser';
import { PLAYER_COLORS, type PropKind } from '@hidden-crew/shared';
import { CHAR_DIRS, CHAR_H, CHAR_W, WALK_FRAMES, renderCharacterSheet } from './art/characterArt';
import { renderMapCanvas } from './art/mapArt';
import { renderPropCanvas, type ConsoleState } from './art/propArt';
import { createPixelCanvas, outlineRegion } from './art/canvas';
import { PAL } from './art/palette';
import { STATION } from './content';

export const MAP_TEXTURE = 'station-map';
export const MARKER_TEXTURE = 'marker';
export const ALERT_MARKER_TEXTURE = 'marker-alert';
export const DARK_TEXTURE = 'vision-dark';
/** Raio (px da textura) em que a escuridão fica total. */
export const DARK_EDGE = 120;
export const beaconTextureKey = (colorId: string) => `beacon-${colorId}`;

export const charTextureKey = (colorId: string) => `char-${colorId}`;
export const walkAnimKey = (colorId: string, dir: string) => `walk-${colorId}-${dir}`;
export const propTextureKey = (kind: PropKind, w: number, h: number, state?: ConsoleState) =>
  `prop-${kind}-${w}x${h}${state ? `-${state}` : ''}`;

function markerCanvas(c: string = PAL.screenReadyHi, mid: string = PAL.screenReady): HTMLCanvasElement {
  // Losango com seta para baixo: indicador de interação (forma, não só cor).
  const pc = createPixelCanvas(9, 11);
  for (let y = 0; y < 5; y++) {
    const half = y < 3 ? y : 4 - y;
    pc.rect(4 - half, 1 + y, half * 2 + 1, 1, y === 2 ? mid : c);
  }
  pc.rect(4, 7, 1, 2, c);
  pc.rect(3, 8, 3, 1, c);
  outlineRegion(pc, 0, 0, 9, 11, PAL.outline);
  return pc.canvas;
}

/**
 * Sinalizador de desativação: haste curta com uma lâmpada em losango na cor do jogador
 * e uma base listrada. Transição não gráfica: só um marcador de onde a pessoa estava.
 */
function beaconCanvas(color: string): HTMLCanvasElement {
  const pc = createPixelCanvas(11, 16);
  pc.rect(2, 13, 7, 2, PAL.hazardB);
  for (let x = 2; x < 9; x += 2) pc.rect(x, 13, 1, 2, PAL.hazardA);
  pc.rect(5, 6, 1, 7, PAL.steelHi);
  for (let y = 0; y < 5; y++) {
    const half = y < 3 ? y : 4 - y;
    pc.rect(5 - half, 1 + y, half * 2 + 1, 1, color);
  }
  pc.px(5, 2, '#ffffff');
  outlineRegion(pc, 0, 0, 11, 16, PAL.outline);
  return pc.canvas;
}

/** Escuridão radial: transparente no centro, opaca a partir de DARK_EDGE. Escalada pelo raio de visão. */
function darkCanvas(): HTMLCanvasElement {
  const size = DARK_EDGE * 2 + 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível');
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, DARK_EDGE * 0.72, c, c, DARK_EDGE);
  g.addColorStop(0, 'rgba(5,7,10,0)');
  g.addColorStop(1, 'rgba(5,7,10,0.93)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** Gera todas as texturas procedurais. Chamado uma vez no BootScene. */
export function buildTextures(scene: Phaser.Scene): void {
  const tex = scene.textures;
  if (!tex.exists(MAP_TEXTURE)) tex.addCanvas(MAP_TEXTURE, renderMapCanvas(STATION));
  if (!tex.exists(MARKER_TEXTURE)) tex.addCanvas(MARKER_TEXTURE, markerCanvas());
  if (!tex.exists(ALERT_MARKER_TEXTURE)) tex.addCanvas(ALERT_MARKER_TEXTURE, markerCanvas(PAL.emberHi, PAL.ember));
  if (!tex.exists(DARK_TEXTURE)) tex.addCanvas(DARK_TEXTURE, darkCanvas());

  for (const p of STATION.props) {
    const states: (ConsoleState | undefined)[] = p.kind === 'console' ? ['ready', 'done', 'offline'] : [undefined];
    for (const s of states) {
      const key = propTextureKey(p.kind, p.rect.w, p.rect.h, s);
      if (!tex.exists(key)) tex.addCanvas(key, renderPropCanvas(p.kind, p.rect.w, p.rect.h, s));
    }
  }

  for (const color of PLAYER_COLORS) {
    const bk = beaconTextureKey(color.id);
    if (!tex.exists(bk)) tex.addCanvas(bk, beaconCanvas(color.hex));
    const key = charTextureKey(color.id);
    if (tex.exists(key)) continue;
    const sheet = tex.addCanvas(key, renderCharacterSheet(color.hex, color.emblem));
    if (!sheet) continue;
    CHAR_DIRS.forEach((dir, row) => {
      for (let f = 0; f < WALK_FRAMES; f++) sheet.add(`${dir}-${f}`, 0, f * CHAR_W, row * CHAR_H, CHAR_W, CHAR_H);
    });
    for (const dir of CHAR_DIRS) {
      scene.anims.create({
        key: walkAnimKey(color.id, dir),
        frames: [1, 2, 3, 0].map((f) => ({ key, frame: `${dir}-${f}` })),
        frameRate: 9,
        repeat: -1,
      });
    }
  }
}
