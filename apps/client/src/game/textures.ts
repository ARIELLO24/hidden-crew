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

export const charTextureKey = (colorId: string) => `char-${colorId}`;
export const walkAnimKey = (colorId: string, dir: string) => `walk-${colorId}-${dir}`;
export const propTextureKey = (kind: PropKind, w: number, h: number, state?: ConsoleState) =>
  `prop-${kind}-${w}x${h}${state ? `-${state}` : ''}`;

function markerCanvas(): HTMLCanvasElement {
  // Losango com seta para baixo: indicador de interação (forma, não só cor).
  const pc = createPixelCanvas(9, 11);
  const c = PAL.screenReadyHi;
  for (let y = 0; y < 5; y++) {
    const half = y < 3 ? y : 4 - y;
    pc.rect(4 - half, 1 + y, half * 2 + 1, 1, y === 2 ? PAL.screenReady : c);
  }
  pc.rect(4, 7, 1, 2, c);
  pc.rect(3, 8, 3, 1, c);
  outlineRegion(pc, 0, 0, 9, 11, PAL.outline);
  return pc.canvas;
}

/** Gera todas as texturas procedurais. Chamado uma vez no BootScene. */
export function buildTextures(scene: Phaser.Scene): void {
  const tex = scene.textures;
  if (!tex.exists(MAP_TEXTURE)) tex.addCanvas(MAP_TEXTURE, renderMapCanvas(STATION));
  if (!tex.exists(MARKER_TEXTURE)) tex.addCanvas(MARKER_TEXTURE, markerCanvas());

  for (const p of STATION.props) {
    const states: (ConsoleState | undefined)[] = p.kind === 'console' ? ['ready', 'done', 'offline'] : [undefined];
    for (const s of states) {
      const key = propTextureKey(p.kind, p.rect.w, p.rect.h, s);
      if (!tex.exists(key)) tex.addCanvas(key, renderPropCanvas(p.kind, p.rect.w, p.rect.h, s));
    }
  }

  for (const color of PLAYER_COLORS) {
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
