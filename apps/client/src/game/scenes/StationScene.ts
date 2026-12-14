import Phaser from 'phaser';
import {
  GAME_CONFIG,
  nearestInteractable,
  roomAt,
  stepMovement,
  type InputDir,
  type Interactable,
  type PlayerColorId,
  type ServerPayload,
  type Vec2,
} from '@hidden-crew/shared';
import { CHAR_FEET_Y, CHAR_H, type CharDir } from '../art/characterArt';
import { PROP_OVERHANG } from '../art/propArt';
import { STATION, taskInfo } from '../content';
import { MAP_TEXTURE, MARKER_TEXTURE, charTextureKey, propTextureKey, walkAnimKey } from '../textures';
import type { GameBus } from '../../state/bus';
import { pixelZoomFor } from '../viewport';
import { getSettings, subscribeSettings } from '../../state/settings';
import { Predictor } from '../../network/prediction';
import { RemoteInterpolator, type RemotePlayer } from '../../network/interpolation';

type Facing = 'up' | 'down' | 'left' | 'right';

interface Terminal {
  interactable: Interactable;
  image: Phaser.GameObjects.Image;
  marker: Phaser.GameObjects.Image;
  available: boolean;
  done: boolean;
}

interface RemoteSprite {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  color: PlayerColorId;
}

/** O que a cena precisa da rede. Mantém a cena desacoplada do Socket.IO. */
export interface WorldNet {
  onSnapshot(cb: (s: ServerPayload<'game:snapshot'>) => void): () => void;
  sendInput(seq: number, dir: InputDir): void;
  /** Cor atual do jogador local segundo o lobby. */
  selfColor(): PlayerColorId | null;
  /** Falso enquanto a conexão está caída ou reconectando. */
  isLive(): boolean;
}

export interface StationSceneOptions {
  bus: GameBus;
  colorId: PlayerColorId;
  /** Presente no modo online; ausente no treinamento local. */
  net?: WorldNet;
}

const ZERO: InputDir = { x: 0, y: 0 };
const LABEL_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'Cascadia Mono, Consolas, monospace',
  fontSize: '7px',
  color: '#ebe6da',
  stroke: '#0b0c0f',
  strokeThickness: 2,
};

/** A estação: render, câmera e jogador local. No modo online, previsão + jogadores remotos interpolados. */
export class StationScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private pos: Vec2 = { x: 0, y: 0 };
  private facing: Facing = 'down';
  private colorId: PlayerColorId;
  private keys!: Record<'W' | 'A' | 'S' | 'D' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT', Phaser.Input.Keyboard.Key>;
  private accumulator = 0;
  private locked = false;
  private terminals = new Map<string, Terminal>();
  private currentRoom: string | null | undefined = undefined;
  private currentHint: string | null | undefined = undefined;
  private cleanups: (() => void)[] = [];

  // Modo online
  private predictor: Predictor | null = null;
  private interp = new RemoteInterpolator();
  private remotes = new Map<string, RemoteSprite>();
  private lastRemote: RemotePlayer[] = [];
  private tickDir: InputDir = ZERO;
  private insetRight = 0;

  constructor(private readonly opts: StationSceneOptions) {
    super('station');
    this.colorId = opts.colorId;
  }

  create(): void {
    const { bus, net } = this.opts;
    const ts = STATION.tileSize;
    const worldW = STATION.width * ts;
    const worldH = STATION.height * ts;

    this.add.image(0, 0, MAP_TEXTURE).setOrigin(0, 0).setDepth(-10000);

    // Props com profundidade pela base (ordenação em Y junto dos personagens).
    for (const p of STATION.props) {
      const terminal = STATION.interactables.find(
        (i) => i.tile.x === p.rect.x && i.tile.y === p.rect.y && p.kind === 'console',
      );
      // Online, tarefas ainda não são autoritativas (etapa 4): terminais ficam offline.
      const available = terminal ? taskInfo(terminal.task).implemented && !net : false;
      const state = p.kind === 'console' ? (available ? 'ready' : 'offline') : undefined;
      const bottom = (p.rect.y + p.rect.h) * ts;
      const img = this.add
        .image(p.rect.x * ts, bottom, propTextureKey(p.kind, p.rect.w, p.rect.h, state))
        .setOrigin(0, 1)
        .setDepth(bottom);
      if (terminal) {
        const marker = this.add
          .image(terminal.point.x, p.rect.y * ts - PROP_OVERHANG.console - 4, MARKER_TEXTURE)
          .setOrigin(0.5, 1)
          .setDepth(100000)
          .setVisible(available);
        this.terminals.set(terminal.id, { interactable: terminal, image: img, marker, available, done: false });
      }
    }

    const spawn = STATION.spawns[0] ?? { x: worldW / 2, y: worldH / 2 };
    this.pos = { ...spawn };
    this.player = this.add
      .sprite(spawn.x, spawn.y, charTextureKey(this.colorId), 'down-0')
      .setOrigin(0.5, CHAR_FEET_Y / CHAR_H);

    const kb = this.input.keyboard;
    if (!kb) throw new Error('Teclado indisponível');
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT') as typeof this.keys;

    const cam = this.cameras.main;
    cam.setBounds(0, 0, worldW, worldH);
    const onResize = (size: Phaser.Structs.Size) => {
      cam.setZoom(pixelZoomFor(size.width, size.height));
      // Desloca o centro da câmera para a área não coberta pelo painel.
      cam.setFollowOffset(-this.insetRight / (2 * cam.zoom), 0);
      for (const r of this.remotes.values()) r.label.setResolution(cam.zoom);
    };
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
      bus.on('ui:inset', ({ right }) => {
        this.insetRight = right;
        onResize(this.scale.gameSize);
      }),
      bus.on('ui:task-closed', ({ interactableId, completed }) => {
        if (completed) this.markDone(interactableId);
        this.setLocked(false);
      }),
    );

    if (net) {
      this.predictor = new Predictor(STATION, spawn);
      this.cleanups.push(
        net.onSnapshot((snap) => {
          this.predictor?.reconcile(snap.self.pos, snap.self.ackSeq);
          this.interp.push(snap.serverTime, snap.visible, performance.now());
        }),
      );
    }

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
    if (this.locked) return ZERO;
    const k = this.keys;
    const x = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const y = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    return { x: x as InputDir['x'], y: y as InputDir['y'] };
  }

  override update(_time: number, deltaMs: number): void {
    // Passo fixo: o mesmo resultado em qualquer taxa de quadros.
    this.accumulator = Math.min(this.accumulator + deltaMs / 1000, GAME_CONFIG.maxStep);
    const dir = this.predictor ? this.stepOnline() : this.stepLocal();
    this.player.setPosition(this.pos.x, this.pos.y).setDepth(this.pos.y);
    this.animateSprite(this.player, this.colorId, dir, this.facing, (f) => (this.facing = f));
    if (this.predictor) this.updateRemotes();
    this.syncWorldUi();
  }

  private stepLocal(): InputDir {
    const dir = this.readDir();
    while (this.accumulator >= GAME_CONFIG.fixedStep) {
      this.pos = stepMovement(STATION, this.pos, dir, GAME_CONFIG.fixedStep);
      this.accumulator -= GAME_CONFIG.fixedStep;
    }
    return dir;
  }

  private stepOnline(): InputDir {
    const net = this.opts.net as WorldNet;
    const pr = this.predictor as Predictor;
    if (!net.isLive()) {
      // Sem conexão: congela e espera o próximo snapshot para ressincronizar.
      if (pr.isSynced) pr.desync();
      this.accumulator = 0;
      return ZERO;
    }
    while (this.accumulator >= GAME_CONFIG.fixedStep) {
      const sent = pr.substep(() => this.readDir());
      if (sent) {
        net.sendInput(sent.seq, sent.dir);
        this.tickDir = sent.dir;
      }
      this.accumulator -= GAME_CONFIG.fixedStep;
    }
    this.pos = pr.pos;
    const color = net.selfColor();
    if (color && color !== this.colorId) {
      this.colorId = color;
      this.player.setTexture(charTextureKey(color), this.player.frame.name);
    }
    // Direção do tick em andamento (anima também nos subpassos sem envio).
    return pr.isSynced ? this.tickDir : ZERO;
  }

  private updateRemotes(): void {
    const list = this.interp.sample(performance.now());
    this.lastRemote = list;
    const seen = new Set<string>();
    for (const r of list) {
      seen.add(r.id);
      let rs = this.remotes.get(r.id);
      if (!rs) {
        const sprite = this.add.sprite(r.pos.x, r.pos.y, charTextureKey(r.color), 'down-0').setOrigin(0.5, CHAR_FEET_Y / CHAR_H);
        const label = this.add
          .text(r.pos.x, r.pos.y - 24, r.name, LABEL_STYLE)
          .setOrigin(0.5, 1)
          .setResolution(this.cameras.main.zoom);
        rs = { sprite, label, color: r.color };
        this.remotes.set(r.id, rs);
      }
      if (rs.color !== r.color) {
        rs.color = r.color;
        rs.sprite.setTexture(charTextureKey(r.color), rs.sprite.frame.name);
      }
      rs.sprite.setPosition(r.pos.x, r.pos.y).setDepth(r.pos.y);
      rs.label.setPosition(Math.round(r.pos.x), Math.round(r.pos.y - 23)).setDepth(100001);
      const dir: InputDir = r.moving ? facingToDir(r.facing) : ZERO;
      this.animateSprite(rs.sprite, r.color, dir, r.facing, () => undefined);
    }
    for (const [id, rs] of this.remotes) {
      if (seen.has(id)) continue;
      rs.sprite.destroy();
      rs.label.destroy();
      this.remotes.delete(id);
    }
  }

  private animateSprite(
    sprite: Phaser.GameObjects.Sprite,
    color: PlayerColorId,
    dir: InputDir,
    current: Facing,
    setFacing: (f: Facing) => void,
  ): void {
    const moving = dir.x !== 0 || dir.y !== 0;
    let facing = current;
    if (moving) {
      facing = dir.x !== 0 ? (dir.x > 0 ? 'right' : 'left') : dir.y > 0 ? 'down' : 'up';
      setFacing(facing);
    }
    const sheetDir: CharDir = facing === 'left' || facing === 'right' ? 'side' : facing;
    sprite.setFlipX(facing === 'left');
    if (moving) sprite.anims.play(walkAnimKey(color, sheetDir), true);
    else {
      sprite.anims.stop();
      sprite.setFrame(`${sheetDir}-0`);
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
    const p = STATION.props.find(
      (pr) => pr.kind === 'console' && pr.rect.x === t.interactable.tile.x && pr.rect.y === t.interactable.tile.y,
    );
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
      online: !!this.opts.net,
      getPlayer: () => ({ ...this.pos }),
      teleport: (x: number, y: number) => {
        // Online a posição é do servidor: teleporte de teste só no treinamento.
        if (!this.predictor) this.pos = { x, y };
      },
      remotes: () => this.lastRemote.map((r) => ({ id: r.id, name: r.name, color: r.color, pos: { ...r.pos } })),
      maxCorrection: () => this.predictor?.maxCorrection ?? 0,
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

function facingToDir(f: Facing): InputDir {
  switch (f) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}
