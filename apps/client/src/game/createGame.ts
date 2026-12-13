import Phaser from 'phaser';
import type { GameBus } from '../state/bus';
import { BootScene } from './scenes/BootScene';
import { StationScene } from './scenes/StationScene';

export function createGame(parent: HTMLElement, bus: GameBus, colorId: string): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#05070a',
    pixelArt: true,
    banner: false,
    audio: { noAudio: true },
    input: { gamepad: false },
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene: [new BootScene(), new StationScene({ bus, colorId })],
  });
}
