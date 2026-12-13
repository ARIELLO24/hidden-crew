import Phaser from 'phaser';
import {
  GAME_CONFIG,
  nearestInteractable,
  roomAt,
  stepMovement,
  type InputDir,
  type Interactable,
  type Vec2,
} from '@hidden-crew/shared';
import { CHAR_FEET_Y, CHAR_H, type CharDir } from '../art/characterArt';
import { PROP_OVERHANG } from '../art/propArt';
import { STATION, taskInfo } from '../content';
import { MAP_TEXTURE, MARKER_TEXTURE, charTextureKey, propTextureKey, walkAnimKey } from '../textures';
import type { GameBus } from '../../state/bus';
import { pixelZoomFor } from '../viewport';
import { getSettings, subscribeSettings } from '../../state/settings';

type Facing = 'up' | 'down' | 'left' | 'right';

interface Terminal {
  interactable: Interactable;
  image: Phaser.GameObjects.Image;
  marker: Phaser.GameObjects.Image;
  available: boolean;
  done: boolean;
}

export interface StationSceneOptions {
  bus: GameBus;
  colorId: string;
}

/** Treinamento local: um jogador, mapa completo, colisões, câmera e tarefas. */
export class StationScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private pos: Vec2 = { x: 0, y: 0 };
  private facing: Facing = 'down';
  private keys!: Record<'W' | 'A' | 'S' | 'D' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT', Phaser.Input.Keyboard.Key>;
  private accumulator = 0;
  private locked = false;
  private terminals = new Map<string, Terminal>();
  private currentRoom: string | null | undefined = undefined;
  private currentHint: string | null | undefined = undefined;
  private cleanups: (() => void)[] = [];

  constructor(private readonly opts: StationSceneOptions) {
    super('station');
  }

  create(): void {
    const { bus, colorId } = this.opts;
    const ts = STATION.tileSize;
    const worldW = STATION.width * ts;
    const worldH = STATION.height * ts;

    this.add.image(0, 0, MAP_TEXTURE).setOrigin(0, 0).setDepth(-10000);

    // Props com profundidade pela base (ordenação em Y junto dos personagens).
    for (const p of STATION.props) {
      const terminal = STATION.interactables.find(
        (i) => i.tile.x === p.rect.x && i.tile.y === p.rect.y && p.kind === 'console',
      );
      const available = terminal ? taskInfo(terminal.task).implemented : false;
      const state = p.kind === 'console' ? (available ? 'ready' : 'offline') : undefined;
      const bottom = (p.rect.y + p.rect.h) * ts;
      const img = this.add
        .image(p.rect.x * ts, bottom, propTextureKey(p.kind, p.rect.w, p.rect.h, state))
        .setOrigin(0, 1)
        .setDepth(bottom);
      if (terminal) {
        const marker = this.add
          .image(terminal.point.x, (p.rect.y * ts) - PROP_OVERHANG.console - 4, MARKER_TEXTURE)
          .setOrigin(0.5, 1)
          .setDepth(100000)
          .setVisible(available);
        this.terminals.set(terminal.id, { interactable: terminal, image: img, marker, available, done: false });
      }
    }

    const spawn = STATION.spawns[0] ?? { x: worldW / 2, y: worldH / 2 };
    this.pos = { ...spawn };
    this.player = this.add
      .sprite(spawn.x, spawn.y, charTextureKey(colorId), 'down-0')
      .setOrigin(0.5, CHAR_FEET_Y / CHAR_H);

    const kb = this.input.keyboard;
    if (!kb) throw new Error('Teclado indisponível');
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT') as typeof this.keys;

    const cam = this.cameras.main;
    cam.setBounds(0, 0, worldW, worldH);
    const onResize = (size: Phaser.Structs.Size) => cam.setZoom(pixelZoomFor(size.width, size.height));
    onResize(this.scale.gameSize);
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.cleanups.push(() => this.scale.off(Phaser.Scale.Events.RESIZE, onResize));
    this.applyMotionSettings();
    this.cleanups.push(subscribeSettings(() => this.applyMotionSettings()));

    // Interação pela tecla configurada (KeyboardEvent.code), lida da configuração a cada toque.
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || this.locked || e.code !== getSettings().interactKey) return;
      this.tryInteract();
    };
    window.addEventListener('keydown', onKey);
    this.cleanups.push(() => window.removeEventListener('keydown', onKey));

    this.cleanups.push(
      bus.on('ui:input-lock', ({ locked }) => this.setLocked(locked)),
      bus.on('ui:task-closed', ({ interactableId, completed }) => {
        if (completed) this.markDone(interactableId);
        this.setLocked(false);
      }),
    );

    const cleanup = () => this.cleanups.splice(0).forEach((c) => c());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    this.events.once(Phaser.Scenes.Events.DESTROY, cleanup);
    this.game.events.once(Phaser.Core.Events.DESTROY, cleanup);

    this.exposeTestHooks();
    bus.emit('world:ready', { mapName: STATION.name });
    this.syncWorldUi();
  }

  private applyMotionSettings(): void {
    const reduced = getSettings().reducedMotion;
    const cam = this.cameras.main;
    // Câmera travada no jogador com movimento reduzido; suave caso contrário.
    cam.startFollow(this.player, true, reduced ? 1 : 0.18, reduced ? 1 : 0.18);
    for (const t of this.terminals.values()) {
      this.tweens.killTweensOf(t.marker);
      t.marker.y = t.image.y - t.image.height - 4;
      if (!reduced)
        this.tweens.add({ targets: t.marker, y: t.marker.y - 3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
  }

  private setLocked(locked: boolean): void {
    this.locked = locked;
    const kb = this.input.keyboard;
    if (!kb) return;
    // Libera as teclas para o DOM enquanto um painel está aberto.
    if (locked) {
      kb.disableGlobalCapture();
      kb.resetKeys();
    } else kb.enableGlobalCapture();
    kb.enabled = !locked;
    if (locked) this.player.anims.stop();
  }

  private readDir(): InputDir {
    const k = this.keys;
    const x = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const y = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    return { x: x as InputDir['x'], y: y as InputDir['y'] };
  }

  override update(_time: number, deltaMs: number): void {
    const dir: InputDir = this.locked ? { x: 0, y: 0 } : this.readDir();
    // Passo fixo: o mesmo resultado em qualquer taxa de quadros.
    this.accumulator = Math.min(this.accumulator + deltaMs / 1000, GAME_CONFIG.maxStep);
    while (this.accumulator >= GAME_CONFIG.fixedStep) {
      this.pos = stepMovement(STATION, this.pos, dir, GAME_CONFIG.fixedStep);
      this.accumulator -= GAME_CONFIG.fixedStep;
    }
    this.player.setPosition(this.pos.x, this.pos.y).setDepth(this.pos.y);
    this.animate(dir);
    this.syncWorldUi();
  }

  private animate(dir: InputDir): void {
    const moving = dir.x !== 0 || dir.y !== 0;
    if (moving) {
      if (dir.x !== 0) this.facing = dir.x > 0 ? 'right' : 'left';
      else this.facing = dir.y > 0 ? 'down' : 'up';
    }
    const sheetDir: CharDir = this.facing === 'left' || this.facing === 'right' ? 'side' : this.facing;
    this.player.setFlipX(this.facing === 'left');
    const anim = walkAnimKey(this.opts.colorId, sheetDir);
    if (moving) this.player.anims.play(anim, true);
    else {
      this.player.anims.stop();
      this.player.setFrame(`${sheetDir}-0`);
    }
  }

  private syncWorldUi(): void {
    const { bus } = this.opts;
    const room = roomAt(STATION, this.pos)?.name ?? null;
    if (room !== this.currentRoom) {
      this.currentRoom = room;
      bus.emit('world:room', { roomName: room });
    }
    const near = this.locked ? null : this.nearestUsable();
    const hintId = near?.interactable.id ?? null;
    if (hintId !== this.currentHint) {
      this.currentHint = hintId;
      bus.emit(
        'world:hint',
        near ? { interactableId: hintId as string, title: taskInfo(near.interactable.task).title, available: near.available } : null,
      );
    }
  }

  private nearestUsable(): Terminal | null {
    const it = nearestInteractable(STATION, this.pos);
    if (!it) return null;
    const t = this.terminals.get(it.id);
    return t && !t.done ? t : null;
  }

  private tryInteract(): void {
    const t = this.nearestUsable();
    if (!t || !t.available) return;
    this.setLocked(true);
    this.syncWorldUi();
    this.opts.bus.emit('world:task-open', { interactableId: t.interactable.id, kind: t.interactable.task });
  }

  private markDone(id: string): void {
    const t = this.terminals.get(id);
    if (!t || t.done) return;
    t.done = true;
    const p = STATION.props.find((pr) => pr.kind === 'console' && pr.rect.x === t.interactable.tile.x && pr.rect.y === t.interactable.tile.y);
    if (p) t.image.setTexture(propTextureKey('console', p.rect.w, p.rect.h, 'done'));
    this.tweens.killTweensOf(t.marker);
    t.marker.setVisible(false);
    this.currentHint = undefined;
  }

  /** Ganchos de teste apenas em desenvolvimento (Playwright). Não existem no build de produção. */
  private exposeTestHooks(): void {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    const hooks = {
      getPlayer: () => ({ ...this.pos }),
      teleport: (x: number, y: number) => {
        this.pos = { x, y };
      },
      interactables: () =>
        [...this.terminals.values()].map((t) => ({
          id: t.interactable.id,
          point: t.interactable.point,
          available: t.available,
          done: t.done,
        })),
      fps: () => this.game.loop.actualFps,
    };
    w.__hiddenCrew = hooks;
    // Só remove se ainda for o gancho desta cena (outra instância pode já ter assumido).
    this.cleanups.push(() => {
      if (w.__hiddenCrew === hooks) delete w.__hiddenCrew;
    });
  }
}
