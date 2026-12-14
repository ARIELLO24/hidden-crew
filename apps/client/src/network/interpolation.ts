import type { ServerPayload, Vec2 } from '@hidden-crew/shared';

export type RemotePlayer = ServerPayload<'game:snapshot'>['visible'][number];

interface Frame {
  t: number;
  players: Map<string, RemotePlayer>;
}

/** Atraso de renderização dos remotos: 2 snapshots a 20 Hz, cobre jitter moderado. */
export const INTERP_DELAY_MS = 100;
const KEEP_MS = 1000;

/**
 * Interpolação de jogadores remotos entre snapshots, no tempo do servidor.
 * O deslocamento relógio local → servidor usa o menor atraso visto (filtro de mínimo com
 * deriva lenta), para não acompanhar picos de latência.
 */
export class RemoteInterpolator {
  private frames: Frame[] = [];
  private offset: number | null = null;

  push(serverTime: number, visible: RemotePlayer[], localNow: number): void {
    const o = localNow - serverTime;
    this.offset = this.offset === null ? o : Math.min(o, this.offset + 0.5);
    const last = this.frames[this.frames.length - 1];
    if (last && serverTime <= last.t) return; // fora de ordem ou repetido
    this.frames.push({ t: serverTime, players: new Map(visible.map((p) => [p.id, p])) });
    const cutoff = serverTime - KEEP_MS;
    while (this.frames.length > 2 && (this.frames[0] as Frame).t < cutoff) this.frames.shift();
  }

  /** Estado dos remotos no instante de renderização. Sem extrapolação: segura o último quadro. */
  sample(localNow: number): RemotePlayer[] {
    if (!this.frames.length || this.offset === null) return [];
    const rt = localNow - this.offset - INTERP_DELAY_MS;
    const frames = this.frames;
    let i = frames.length - 1;
    while (i > 0 && (frames[i] as Frame).t > rt) i--;
    const a = frames[i] as Frame;
    const b = frames[i + 1];
    // Quem está no quadro mais novo define a lista (entradas e saídas aparecem sem atraso extra).
    const newest = frames[frames.length - 1] as Frame;
    const out: RemotePlayer[] = [];
    for (const [id, latest] of newest.players) {
      const pa = a.players.get(id);
      const pb = b?.players.get(id);
      if (!pa) {
        out.push(latest);
        continue;
      }
      if (!b || !pb || rt <= a.t) {
        out.push({ ...latest, pos: { ...pa.pos }, facing: pa.facing, moving: pa.moving });
        continue;
      }
      const k = Math.min(1, Math.max(0, (rt - a.t) / (b.t - a.t)));
      out.push({ ...latest, pos: lerp(pa.pos, pb.pos, k), facing: pb.facing, moving: pb.moving });
    }
    return out;
  }

  clear(): void {
    this.frames = [];
    this.offset = null;
  }
}

const lerp = (a: Vec2, b: Vec2, k: number): Vec2 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
