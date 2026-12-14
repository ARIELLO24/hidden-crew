import { Cell, cellAt, type CompiledMap, type FloorKind } from '@hidden-crew/shared';
import { createPixelCanvas, hash2, type PixelCanvas } from './canvas';
import { PAL } from './palette';

const T = 16;

const isOpen = (c: Cell) => c === Cell.Floor || c === Cell.Prop;

function drawSpace(pc: PixelCanvas, ox: number, oy: number, tx: number, ty: number) {
  pc.rect(ox, oy, T, T, PAL.space);
  const h = hash2(tx, ty, 11);
  if (h < 0.18) {
    const sx = Math.floor(hash2(tx, ty, 12) * T);
    const sy = Math.floor(hash2(tx, ty, 13) * T);
    pc.px(ox + sx, oy + sy, h < 0.03 ? PAL.starBright : PAL.star);
  }
}

function drawPlate(pc: PixelCanvas, ox: number, oy: number, tx: number, ty: number, base: string = PAL.plate) {
  pc.rect(ox, oy, T, T, base);
  pc.rect(ox, oy, T, 1, PAL.plateHi);
  pc.rect(ox, oy, 1, T, PAL.plateHi);
  pc.rect(ox, oy + T - 1, T, 1, PAL.plateSeam);
  pc.rect(ox + T - 1, oy, 1, T, PAL.plateSeam);
  for (const [rx, ry] of [
    [2, 2],
    [13, 2],
    [2, 13],
    [13, 13],
  ] as const) {
    pc.px(ox + rx, oy + ry, PAL.rivet);
    pc.px(ox + rx, oy + ry + 1, PAL.plateSeam);
  }
  const h = hash2(tx, ty, 1);
  if (h < 0.16) {
    const rx = 4 + Math.floor(hash2(tx, ty, 2) * 7);
    const ry = 4 + Math.floor(hash2(tx, ty, 3) * 7);
    pc.rect(ox + rx, oy + ry, 2, 1, PAL.rust);
    pc.px(ox + rx + 1, oy + ry + 1, PAL.rustDark);
    if (h < 0.06) pc.px(ox + rx - 1, oy + ry + 1, PAL.rust);
  } else if (h < 0.3) {
    const sx = 3 + Math.floor(hash2(tx, ty, 4) * 9);
    pc.rect(ox + sx, oy + 7, 3, 1, PAL.plateSeam);
  }
}

function drawGrate(pc: PixelCanvas, ox: number, oy: number) {
  pc.rect(ox, oy, T, T, PAL.grate);
  for (let y = 1; y < T; y += 3) {
    pc.rect(ox + 1, oy + y, T - 2, 1, PAL.grateBar);
    pc.rect(ox + 1, oy + y + 1, T - 2, 1, PAL.grateHole);
  }
  pc.rect(ox, oy, 1, T, PAL.grateBarHi);
  pc.rect(ox + T - 1, oy, 1, T, PAL.plateSeam);
}

function drawGarden(pc: PixelCanvas, ox: number, oy: number, tx: number, ty: number) {
  // Terra escura com grãos, musgo em tufos, pedras de passagem e flores raras.
  pc.rect(ox, oy, T, T, PAL.soil);
  for (let i = 0; i < 6; i++) {
    const x = Math.floor(hash2(tx * 7 + i, ty, 21) * T);
    const y = Math.floor(hash2(tx, ty * 7 + i, 22) * T);
    pc.px(ox + x, oy + y, PAL.soilDot);
  }
  const m = hash2(tx, ty, 23);
  if (m < 0.07) {
    // Pedra de passagem achatada, com borda clara no topo e sombra embaixo.
    const x = 2 + Math.floor(hash2(tx, ty, 27) * 5);
    const y = 4 + Math.floor(hash2(tx, ty, 28) * 5);
    pc.rect(ox + x, oy + y + 1, 8, 4, PAL.stone);
    pc.rect(ox + x + 1, oy + y, 6, 1, PAL.stoneHi);
    pc.rect(ox + x + 1, oy + y + 5, 6, 1, PAL.soilShadow);
    pc.px(ox + x + 2, oy + y + 2, PAL.stoneHi);
  } else if (m < 0.62) {
    // Tufo de musgo irregular.
    const x = 1 + Math.floor(hash2(tx, ty, 24) * 10);
    const y = 2 + Math.floor(hash2(tx, ty, 25) * 10);
    pc.rect(ox + x, oy + y + 1, 5, 2, PAL.moss);
    pc.rect(ox + x + 1, oy + y, 3, 1, PAL.moss);
    pc.px(ox + x + 1, oy + y + 1, PAL.mossHi);
    pc.px(ox + x + 3, oy + y, PAL.mossHi);
    pc.rect(ox + x, oy + y + 3, 5, 1, PAL.soilShadow);
  }
  if (m > 0.93) {
    // Flor pequena: haste e corola em ocre ou ciano claro.
    const x = 3 + Math.floor(hash2(tx, ty, 26) * 9);
    const petal = hash2(tx, ty, 29) < 0.5 ? PAL.emberHi : PAL.screenReadyHi;
    pc.rect(ox + x, oy + 8, 1, 3, PAL.leaf);
    pc.px(ox + x - 1, oy + 7, petal);
    pc.px(ox + x + 1, oy + 7, petal);
    pc.px(ox + x, oy + 6, petal);
    pc.px(ox + x, oy + 7, PAL.ember);
  }
}

function drawLab(pc: PixelCanvas, ox: number, oy: number, tx: number, ty: number) {
  for (let qy = 0; qy < 2; qy++)
    for (let qx = 0; qx < 2; qx++) {
      const alt = (qx + qy) % 2 === 0;
      pc.rect(ox + qx * 8, oy + qy * 8, 8, 8, alt ? PAL.lab : PAL.labAlt);
      pc.rect(ox + qx * 8, oy + qy * 8, 8, 1, PAL.labHi);
      pc.rect(ox + qx * 8 + 7, oy + qy * 8, 1, 8, PAL.labSeam);
    }
  if (hash2(tx, ty, 31) < 0.1) pc.rect(ox + 9, oy + 3, 3, 1, PAL.labSeam);
}

function drawHazardEdge(pc: PixelCanvas, ox: number, oy: number, side: 'n' | 's' | 'e' | 'w') {
  // Faixa diagonal ocre/preta de 3px junto à parede.
  for (let i = 0; i < T; i++)
    for (let d = 0; d < 3; d++) {
      const stripe = Math.floor((i + d) / 3) % 2 === 0 ? PAL.hazardA : PAL.hazardB;
      if (side === 'n') pc.px(ox + i, oy + d + 1, stripe);
      if (side === 's') pc.px(ox + i, oy + T - 2 - d, stripe);
      if (side === 'w') pc.px(ox + d + 1, oy + i, stripe);
      if (side === 'e') pc.px(ox + T - 2 - d, oy + i, stripe);
    }
}

function drawFloor(pc: PixelCanvas, map: CompiledMap, kind: FloorKind, ox: number, oy: number, tx: number, ty: number) {
  switch (kind) {
    case 'plate':
      drawPlate(pc, ox, oy, tx, ty);
      break;
    case 'hazard': {
      drawPlate(pc, ox, oy, tx, ty, '#282b31');
      const wall = (dx: number, dy: number) => cellAt(map, tx + dx, ty + dy) === Cell.Wall;
      if (wall(0, -1)) drawHazardEdge(pc, ox, oy, 'n');
      if (wall(0, 1)) drawHazardEdge(pc, ox, oy, 's');
      if (wall(-1, 0)) drawHazardEdge(pc, ox, oy, 'w');
      if (wall(1, 0)) drawHazardEdge(pc, ox, oy, 'e');
      break;
    }
    case 'grate':
      drawGrate(pc, ox, oy);
      break;
    case 'garden':
      drawGarden(pc, ox, oy, tx, ty);
      break;
    case 'lab':
      drawLab(pc, ox, oy, tx, ty);
      break;
  }
}

function drawWall(pc: PixelCanvas, map: CompiledMap, ox: number, oy: number, tx: number, ty: number) {
  const below = cellAt(map, tx, ty + 1);
  if (isOpen(below)) {
    // Face frontal: tampa, painel, faixa de ferrugem e rodapé.
    pc.rect(ox, oy, T, T, PAL.wallFace);
    pc.rect(ox, oy, T, 3, PAL.wallCap);
    pc.rect(ox, oy, T, 1, PAL.wallCapHi);
    pc.rect(ox + ((tx % 2) * 8 + 7), oy + 3, 1, 10, PAL.wallSeam);
    pc.rect(ox, oy + 8, T, 2, PAL.wallBand);
    if (hash2(tx, ty, 41) < 0.25) pc.rect(ox + 3, oy + 10, 1, 2, PAL.rustDark);
    if (hash2(tx, ty, 42) < 0.12) {
      // Pequena luz de serviço.
      pc.rect(ox + 11, oy + 5, 2, 1, '#7d8a5a');
    }
    pc.rect(ox, oy + T - 2, T, 2, PAL.wallBase);
    return;
  }
  // Topo de parede.
  pc.rect(ox, oy, T, T, PAL.wallTop);
  const open = (dx: number, dy: number) => isOpen(cellAt(map, tx + dx, ty + dy));
  const voidAt = (dx: number, dy: number) => cellAt(map, tx + dx, ty + dy) === Cell.Void;
  if (open(-1, 0)) pc.rect(ox, oy, 1, T, PAL.wallTopEdge);
  if (open(1, 0)) pc.rect(ox + T - 1, oy, 1, T, PAL.wallTopEdge);
  if (open(0, -1)) pc.rect(ox, oy, T, 1, PAL.wallTopEdge);
  if (voidAt(-1, 0)) pc.rect(ox, oy, 1, T, PAL.outline);
  if (voidAt(1, 0)) pc.rect(ox + T - 1, oy, 1, T, PAL.outline);
  if (voidAt(0, -1)) pc.rect(ox, oy, T, 1, PAL.outline);
  if (voidAt(0, 1)) pc.rect(ox, oy + T - 1, T, 1, PAL.outline);
  if (hash2(tx, ty, 43) < 0.2) pc.rect(ox + 5, oy + 7, 6, 1, PAL.wallSeam);
}

/** Renderiza o mapa inteiro (piso, paredes, espaço) num único canvas. */
export function renderMapCanvas(map: CompiledMap): HTMLCanvasElement {
  const pc = createPixelCanvas(map.width * T, map.height * T);
  for (let ty = 0; ty < map.height; ty++)
    for (let tx = 0; tx < map.width; tx++) {
      const ox = tx * T;
      const oy = ty * T;
      const cell = cellAt(map, tx, ty);
      if (cell === Cell.Void) drawSpace(pc, ox, oy, tx, ty);
      else if (cell === Cell.Wall) drawWall(pc, map, ox, oy, tx, ty);
      else {
        const kind = map.floor[ty * map.width + tx] ?? 'plate';
        drawFloor(pc, map, kind, ox, oy, tx, ty);
        // Sombra projetada pela parede ao norte.
        if (cellAt(map, tx, ty - 1) === Cell.Wall) {
          pc.ctx.fillStyle = 'rgba(0,0,0,0.35)';
          pc.ctx.fillRect(ox, oy, T, 3);
        }
      }
    }
  return pc.canvas;
}
