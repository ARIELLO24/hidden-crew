import Phaser from 'phaser';
import {
  GAME_CONFIG,
  MATCH_CONFIG,
  allowsMovement,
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
import {
  ALERT_MARKER_TEXTURE,
  DARK_EDGE,
  DARK_TEXTURE,
  MAP_TEXTURE,
  MARKER_TEXTURE,
  beaconTextureKey,
  charTextureKey,
  propTextureKey,
  walkAnimKey,
} from '../textures';
import type { GameBus, GameEvents } from '../../state/bus';
import { pixelZoomFor } from '../viewport';
import { play } from '../../audio/sfx';
import { getSettings, subscribeSettings } from '../../state/settings';
import { Predictor } from '../../network/prediction';
import { RemoteInterpolator, type RemotePlayer } from '../../network/interpolation';
import { consoleFixes, consoleTitle } from '../../ui/labels';

type Facing = 'up' | 'down' | 'left' | 'right';
type Snapshot = ServerPayload<'game:snapshot'>;
type Hint = NonNullable<GameEvents['world:hint']>;

/** Terminal de tarefa ou console de ação, com seu marcador flutuante. */
interface Spot {
  it: Interactable;
  /** Imagem do console (null quando o interativo está sobre outro prop, como a mesa do Átrio). */
  image: Phaser.GameObjects.Image | null;
  marker: Phaser.GameObjects.Image;
  baseMarkerY: number;
  done: boolean;
}

interface RemoteSprite {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  color: PlayerColorId;
}

/** O que a cena precisa da rede. Mantém a cena desacoplada do Socket.IO. */
export interface WorldNet {
  onSnapshot(cb: (s: Snapshot) => void): () => void;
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
/** Acima disso a visão é ilimitada (lobby, reunião, espectador): sem escuridão. */
const NO_LIMIT = 4000;
export const DEACTIVATE_KEY = 'KeyQ';
const LABEL_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'Cascadia Mono, Consolas, monospace',
  fontSize: '7px',
  color: '#ebe6da',
  stroke: '#0b0c0f',
  strokeThickness: 2,
};
const ALLY_COLOR = '#ffc070';

/** A estação: render, câmera e jogador local. No modo online, previsão, remotos interpolados, visão e sinalizadores. */
export class StationScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private pos: Vec2 = { x: 0, y: 0 };
  private facing: Facing = 'down';
  private colorId: PlayerColorId;
  private keys!: Record<'W' | 'A' | 'S' | 'D' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT', Phaser.Input.Keyboard.Key>;
  private accumulator = 0;
  private stepClock = 0;
  private locked = false;
  private spots = new Map<string, Spot>();
  private currentRoom: string | null | undefined = undefined;
  private hintKey: string | null | undefined = undefined;
  private hint: Hint | null = null;
  private targetKey: string | null | undefined = undefined;
  private target: { id: string; name: string } | null = null;
  private cleanups: (() => void)[] = [];

  // Modo online
  private predictor: Predictor | null = null;
  private interp = new RemoteInterpolator();
  private remotes = new Map<string, RemoteSprite>();
  private lastRemote: RemotePlayer[] = [];
  private tickDir: InputDir = ZERO;
  /** Direção do joystick virtual (controles de toque). */
  private touchDir: InputDir = ZERO;
  private insetRight = 0;
  private snap: Snapshot | null = null;
  private beacons = new Map<string, Phaser.GameObjects.Image>();
  private dark: { image: Phaser.GameObjects.Image; rects: Phaser.GameObjects.Rectangle[] } | null = null;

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
    const consoleImages = new Map<string, Phaser.GameObjects.Image>();
    for (const p of STATION.props) {
      const isTask = STATION.interactables.some((i) => i.kind === 'task' && i.tile.x === p.rect.x && i.tile.y === p.rect.y);
      // No treinamento, consoles de ação (reunião/reparos) aparecem desligados.
      const state = p.kind === 'console' ? (isTask || net ? 'ready' : 'offline') : undefined;
      const bottom = (p.rect.y + p.rect.h) * ts;
      const img = this.add
        .image(p.rect.x * ts, bottom, propTextureKey(p.kind, p.rect.w, p.rect.h, state))
        .setOrigin(0, 1)
        .setDepth(bottom);
      consoleImages.set(`${p.rect.x},${p.rect.y}`, img);
    }
    for (const it of STATION.interactables) {
      const prop = STATION.props.find(
        (p) => it.tile.x >= p.rect.x && it.tile.x < p.rect.x + p.rect.w && it.tile.y >= p.rect.y && it.tile.y < p.rect.y + p.rect.h,
      );
      const top = prop ? prop.rect.y * ts - PROP_OVERHANG[prop.kind] : it.point.y - ts;
      const baseMarkerY = top - 4;
      const marker = this.add
        .image(it.point.x, baseMarkerY, it.kind === 'task' ? MARKER_TEXTURE : ALERT_MARKER_TEXTURE)
        .setOrigin(0.5, 1)
        .setDepth(100000)
        .setVisible(!net && it.kind === 'task');
      const image = prop?.kind === 'console' ? (consoleImages.get(`${it.tile.x},${it.tile.y}`) ?? null) : null;
      this.spots.set(it.id, { it, image, marker, baseMarkerY, done: false });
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

    // Interação pela tecla configurada (KeyboardEvent.code); Q desativa (infiltrados, online).
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || this.locked) return;
      if (e.code === getSettings().interactKey) this.tryInteract();
      else if (e.code === DEACTIVATE_KEY && this.target) bus.emit('world:deactivate', { targetId: this.target.id });
    };
    window.addEventListener('keydown', onKey);
    this.cleanups.push(() => window.removeEventListener('keydown', onKey));

    this.cleanups.push(
      bus.on('ui:input-lock', ({ locked }) => this.setLocked(locked)),
      bus.on('ui:touch-dir', (dir) => (this.touchDir = dir)),
      bus.on('ui:interact', () => {
        if (!this.locked) this.tryInteract();
      }),
      bus.on('ui:inset', ({ right }) => {
        this.insetRight = right;
        onResize(this.scale.gameSize);
      }),
      bus.on('ui:task-closed', ({ interactableId, completed }) => {
        if (completed && !net) this.markDone(interactableId);
        this.setLocked(false);
      }),
    );

    if (net) {
      this.predictor = new Predictor(STATION, spawn);
      this.cleanups.push(
        net.onSnapshot((snap) => {
          this.snap = snap;
          this.predictor?.reconcile(snap.self.pos, snap.self.ackSeq);
          this.interp.push(snap.serverTime, snap.visible, performance.now());
        }),
      );
      const image = this.add.image(0, 0, DARK_TEXTURE).setDepth(95000).setVisible(false);
      const rects = [0, 1, 2, 3].map(() =>
        this.add.rectangle(0, 0, 1, 1, 0x05070a, 0.93).setOrigin(0, 0).setDepth(95000).setVisible(false),
      );
      this.dark = { image, rects };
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
    for (const s of this.spots.values()) {
      this.tweens.killTweensOf(s.marker);
      s.marker.y = s.baseMarkerY;
      if (!reduced)
        this.tweens.add({ targets: s.marker, y: s.baseMarkerY - 3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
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
    // Online, o servidor só aceita movimento em algumas fases: não prever o que ele vai recusar.
    if (this.snap && !allowsMovement(this.snap.phase)) return ZERO;
    const k = this.keys;
    const x = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const y = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    // Teclado tem prioridade; sem tecla, vale o joystick de toque.
    if (x === 0 && y === 0) return this.touchDir;
    return { x: x as InputDir['x'], y: y as InputDir['y'] };
  }

  override update(_time: number, deltaMs: number): void {
    // Passo fixo: o mesmo resultado em qualquer taxa de quadros.
    this.accumulator = Math.min(this.accumulator + deltaMs / 1000, GAME_CONFIG.maxStep);
    const dir = this.predictor ? this.stepOnline() : this.stepLocal();
    this.player.setPosition(this.pos.x, this.pos.y).setDepth(this.pos.y);
    this.animateSprite(this.player, this.colorId, dir, this.facing, (f) => (this.facing = f));
    this.footsteps(dir, deltaMs);
    if (this.predictor) {
      this.updateRemotes();
      this.updateMatchVisuals();
    }
    this.syncWorldUi();
  }

  /** Um passo a cada 320 ms enquanto o jogador anda. */
  private footsteps(dir: InputDir, delta: number): void {
    if (dir.x === 0 && dir.y === 0) {
      this.stepClock = 0;
      return;
    }
    this.stepClock -= delta;
    if (this.stepClock <= 0) {
      play('step');
      this.stepClock = 320;
    }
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
    const allies = new Set(this.snap?.self.allies ?? []);
    const ghosts = new Set(this.snap?.visible.filter((v) => v.ghost).map((v) => v.id) ?? []);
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
      // Aliados (só infiltrados recebem a lista) ganham losango e cor no nome: forma além da cor.
      const ally = allies.has(r.id);
      const text = ally ? `◆ ${r.name}` : r.name;
      if (rs.label.text !== text) rs.label.setText(text).setColor(ally ? ALLY_COLOR : '#ebe6da');
      const alpha = ghosts.has(r.id) ? 0.45 : 1;
      rs.sprite.setPosition(r.pos.x, r.pos.y).setDepth(r.pos.y).setAlpha(alpha);
      rs.label.setPosition(Math.round(r.pos.x), Math.round(r.pos.y - 23)).setDepth(100001).setAlpha(alpha);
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

  /** Marcadores, sinalizadores, escuridão e aparência de espectador a partir do último snapshot. */
  private updateMatchVisuals(): void {
    const snap = this.snap;
    const self = snap?.self;
    const playing = snap?.phase === 'PLAYING';
    const active = self?.active ?? true;
    this.player.setAlpha(active ? 1 : 0.45);

    const mine = new Map((self?.tasks ?? []).map((t) => [t.id, t]));
    for (const s of this.spots.values()) {
      let show = false;
      if (playing && active && self?.team) {
        if (s.it.kind === 'task') show = self.team === 'crew' && mine.get(s.it.id)?.done === false;
        else show = !!snap?.sabotage && consoleFixes(s.it.action, snap.sabotage.kind);
      }
      if (s.marker.visible !== show) s.marker.setVisible(show);
    }

    const seen = new Set<string>();
    for (const b of playing ? (snap?.beacons ?? []) : []) {
      seen.add(b.id);
      let img = this.beacons.get(b.id);
      if (!img) {
        img = this.add.image(b.pos.x, b.pos.y + 2, beaconTextureKey(b.color)).setOrigin(0.5, 1);
        this.beacons.set(b.id, img);
      }
      img.setPosition(b.pos.x, b.pos.y + 2).setDepth(b.pos.y);
    }
    for (const [id, img] of this.beacons) {
      if (seen.has(id)) continue;
      img.destroy();
      this.beacons.delete(id);
    }

    const dark = this.dark;
    if (!dark) return;
    const vision = self?.vision ?? NO_LIMIT;
    const on = playing && active && vision < NO_LIMIT;
    dark.image.setVisible(on);
    dark.rects.forEach((r) => r.setVisible(on));
    if (!on) return;
    // A escuridão fica total exatamente no raio em que o servidor deixa de enviar jogadores.
    const scale = vision / DARK_EDGE;
    const half = (dark.image.width * scale) / 2;
    const { x, y } = this.pos;
    dark.image.setPosition(x, y).setScale(scale);
    const big = 2000;
    const [l, r, t, b] = dark.rects as [
      Phaser.GameObjects.Rectangle,
      Phaser.GameObjects.Rectangle,
      Phaser.GameObjects.Rectangle,
      Phaser.GameObjects.Rectangle,
    ];
    l.setPosition(x - half - big, y - half - big).setSize(big, half * 2 + big * 2);
    r.setPosition(x + half, y - half - big).setSize(big, half * 2 + big * 2);
    t.setPosition(x - half, y - half - big).setSize(half * 2, big);
    b.setPosition(x - half, y + half).setSize(half * 2, big);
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
    this.hint = this.locked ? null : this.predictor ? this.onlineHint() : this.localHint();
    const key = this.hint ? `${this.hint.interactableId}|${this.hint.title}|${this.hint.available}|${this.hint.note ?? ''}` : null;
    if (key !== this.hintKey) {
      this.hintKey = key;
      bus.emit('world:hint', this.hint);
    }
    this.target = this.locked || !this.predictor ? null : this.deactivateTarget();
    const tKey = this.target?.id ?? null;
    if (tKey !== this.targetKey) {
      this.targetKey = tKey;
      bus.emit('world:target', this.target);
    }
  }

  /** Treinamento: tarefas jogáveis localmente; consoles só funcionam online. */
  private localHint(): Hint | null {
    const it = nearestInteractable(STATION, this.pos, GAME_CONFIG.interactRange, (i) => !(this.spots.get(i.id)?.done ?? false));
    if (!it) return null;
    if (it.kind === 'task') return { interactableId: it.id, title: taskInfo(it.task).title, available: true };
    return { interactableId: it.id, title: consoleTitle(it.action), available: false, note: 'só no modo online' };
  }

  private onlineHint(): Hint | null {
    const snap = this.snap;
    if (!snap || snap.phase !== 'PLAYING' || !snap.self.active || !snap.self.team) return null;
    const self = snap.self;
    // Sinalizador próximo tem prioridade.
    for (const b of snap.beacons) {
      if (Math.hypot(b.pos.x - this.pos.x, b.pos.y - this.pos.y) <= MATCH_CONFIG.reportRange)
        return { interactableId: b.id, title: 'Relatar sinalizador', available: true };
    }
    const mine = new Map((self.tasks ?? []).map((t) => [t.id, t]));
    const sab = snap.sabotage;
    const it = nearestInteractable(STATION, this.pos, GAME_CONFIG.interactRange, (i) => {
      if (i.kind === 'task') return self.team === 'crew' && mine.get(i.id)?.done === false;
      if (i.action === 'meeting') return true;
      return !!sab && consoleFixes(i.action, sab.kind);
    });
    if (!it) return null;
    if (it.kind === 'task') return { interactableId: it.id, title: taskInfo(it.task).title, available: true };
    const title = consoleTitle(it.action);
    if (it.action === 'meeting') {
      if (sab?.kind === 'restore') return { interactableId: it.id, title, available: false, note: 'restaure a estação primeiro' };
      if (self.emergencyLeft <= 0) return { interactableId: it.id, title, available: false, note: 'você já usou a sua' };
    }
    if (it.action === 'restore' && sab?.held.includes(it.id))
      return { interactableId: it.id, title: 'Soltar console de restauração', available: true };
    return { interactableId: it.id, title, available: true };
  }

  private deactivateTarget(): { id: string; name: string } | null {
    const snap = this.snap;
    const self = snap?.self;
    if (!snap || !self || snap.phase !== 'PLAYING' || self.team !== 'infiltrator' || !self.active) return null;
    const allies = new Set(self.allies);
    const ghosts = new Set(snap.visible.filter((v) => v.ghost).map((v) => v.id));
    let best: { id: string; name: string } | null = null;
    let bestD: number = MATCH_CONFIG.deactivateRange;
    for (const r of this.lastRemote) {
      if (allies.has(r.id) || ghosts.has(r.id)) continue;
      const d = Math.hypot(r.pos.x - this.pos.x, r.pos.y - this.pos.y);
      if (d <= bestD) {
        best = { id: r.id, name: r.name };
        bestD = d;
      }
    }
    return best;
  }

  private tryInteract(): void {
    const h = this.hint;
    if (!h || !h.available) return;
    if (this.predictor) {
      this.opts.bus.emit('world:interact', { targetId: h.interactableId });
      return;
    }
    const s = this.spots.get(h.interactableId);
    if (s?.it.kind !== 'task') return;
    this.setLocked(true);
    this.syncWorldUi();
    this.opts.bus.emit('world:task-open', { interactableId: s.it.id, kind: s.it.task });
  }

  /** Treinamento: tarefa concluída fica marcada no terminal. */
  private markDone(id: string): void {
    const s = this.spots.get(id);
    if (!s || s.done) return;
    s.done = true;
    if (s.image) s.image.setTexture(propTextureKey('console', 1, 1, 'done'));
    this.tweens.killTweensOf(s.marker);
    s.marker.setVisible(false);
    this.hintKey = undefined;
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
        [...this.spots.values()].map((s) => ({
          id: s.it.id,
          point: s.it.point,
          available: s.it.kind === 'task' || !!this.opts.net,
          done: s.done,
        })),
      hint: () => this.hint,
      match: () =>
        this.snap
          ? { phase: this.snap.phase, team: this.snap.self.team, active: this.snap.self.active, tasks: this.snap.self.tasks }
          : null,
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
