import Phaser from 'phaser';
import type { PlayerColorId } from '@hidden-crew/shared';
import type { GameBus } from '../state/bus';
import { BootScene } from './scenes/BootScene';
import { StationScene, type WorldNet } from './scenes/StationScene';

export function createGame(parent: HTMLElement, bus: GameBus, colorId: PlayerColorId, net?: WorldNet): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#05070a',
    pixelArt: true,
    banner: false,
    audio: { noAudio: true },
    input: { gamepad: false },
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene: [new BootScene(), new StationScene({ bus, colorId, net })],
  });
}
