import { describe, expect, it } from 'vitest';
import { DEAD_ZONE, joystickDir } from '../src/ui/touch/joystick';
import { pixelZoomFor } from '../src/game/viewport';
import { TUTORIAL_STEPS } from '../src/ui/tutorial';

describe('joystickDir', () => {
  const R = 50;

  it('não anda dentro da zona morta', () => {
    expect(joystickDir(0, 0, R).dir).toEqual({ x: 0, y: 0 });
    expect(joystickDir(R * DEAD_ZONE - 1, 0, R).dir).toEqual({ x: 0, y: 0 });
  });

  it('mapeia 8 setores como o teclado (y cresce para baixo)', () => {
    const cases: [number, number, { x: number; y: number }][] = [
      [40, 0, { x: 1, y: 0 }],
      [-40, 0, { x: -1, y: 0 }],
      [0, 40, { x: 0, y: 1 }],
      [0, -40, { x: 0, y: -1 }],
      [30, 30, { x: 1, y: 1 }],
      [-30, 30, { x: -1, y: 1 }],
      [-30, -30, { x: -1, y: -1 }],
      [30, -30, { x: 1, y: -1 }],
      // 20° acima do eixo x ainda é "direita"; 30° já é diagonal.
      [40 * Math.cos(Math.PI / 9), -40 * Math.sin(Math.PI / 9), { x: 1, y: 0 }],
      [40 * Math.cos(Math.PI / 6), -40 * Math.sin(Math.PI / 6), { x: 1, y: -1 }],
    ];
    for (const [dx, dy, dir] of cases) expect(joystickDir(dx, dy, R).dir, `${dx},${dy}`).toEqual(dir);
  });

  it('limita o botão central ao raio', () => {
    const { knob } = joystickDir(300, 400, R);
    expect(Math.hypot(knob.x, knob.y)).toBeCloseTo(R);
    expect(joystickDir(10, 0, R).knob).toEqual({ x: 10, y: 0 });
  });

  it('ignora valores inválidos', () => {
    expect(joystickDir(Number.NaN, 5, R).dir).toEqual({ x: 0, y: 0 });
    expect(joystickDir(40, 0, 0).dir).toEqual({ x: 0, y: 0 });
  });
});

describe('pixelZoomFor', () => {
  it('celular deitado mostra menos mundo (zoom 2 em ~360 px de altura)', () => {
    expect(pixelZoomFor(863, 360)).toBe(2);
    expect(pixelZoomFor(740, 360)).toBe(2);
  });
  it('desktop continua igual (~270 px de mundo na altura)', () => {
    expect(pixelZoomFor(1280, 720)).toBe(3);
    expect(pixelZoomFor(1920, 1080)).toBe(4);
    expect(pixelZoomFor(1280, 800)).toBe(3);
  });
  it('largura estreita limita o zoom', () => {
    expect(pixelZoomFor(400, 500)).toBe(1);
  });
});

describe('tutorial com toque', () => {
  it('passos que citam teclas têm versão para toque sem teclas', () => {
    for (const s of TUTORIAL_STEPS) {
      if (/WASD|\{key\}|Esc\b/.test(s.body)) {
        expect(s.touchBody, s.id).toBeTruthy();
        expect(s.touchBody, s.id).not.toMatch(/WASD|\{key\}|Esc\b/);
      }
    }
  });
});
