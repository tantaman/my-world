import type { GameWorld } from '../sim/index.ts';
import {
  BIOME_PALETTES,
  WATER_LEVEL,
  sampleBiome,
  sampleTerrainHeight,
  sampleTrailFactor,
} from '../world/index.ts';
import type { OpenWorldManager } from '../world/index.ts';

const VIEW_RADIUS_M = 64; // 128m diameter shown on minimap
const TERRAIN_RES = 32; // 32x32 crisp biome terrain cells

/**
 * Lightweight 2D comic-outlined radar minimap rendering biome terrain tint,
 * swamp water pools, winding dirt trails, POI landmarks, nearby creatures by
 * disposition, and the player's facing arrow.
 */
export class MinimapRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly bgCanvas: HTMLCanvasElement;
  private readonly bgCtx: CanvasRenderingContext2D;
  private lastBgSeed = NaN;
  private lastBgX = NaN;
  private lastBgZ = NaN;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = TERRAIN_RES;
    this.bgCanvas.height = TERRAIN_RES;
    this.bgCtx = this.bgCanvas.getContext('2d')!;
  }

  render(world: GameWorld, manager: OpenWorldManager): void {
    const players = world.getPlayers();
    if (players.length === 0) return;
    const living = players.filter((p) => p.alive);
    const focus = living.length > 0 ? living : players;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    let px = 0;
    let pz = 0;
    for (const p of focus) { px += p.x; pz += p.z; }
    px /= focus.length;
    pz /= focus.length;

    // Re-bake low-res biome/trail backdrop only when player moves > 2m or seed changes
    if (
      this.lastBgSeed !== manager.seed ||
      !Number.isFinite(this.lastBgX) ||
      Math.hypot(px - this.lastBgX, pz - this.lastBgZ) > 2.0
    ) {
      this.lastBgSeed = manager.seed;
      this.lastBgX = px;
      this.lastBgZ = pz;
      this.bakeTerrainBackdrop(manager.seed, px, pz);
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.bgCanvas, 0, 0, w, h);

    // Subtle concentric distance ring
    ctx.strokeStyle = 'rgba(30, 36, 51, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.30, 0, Math.PI * 2);
    ctx.stroke();

    const scale = (w * 0.5) / VIEW_RADIUS_M;
    const toMap = (wx: number, wz: number): [number, number] | null => {
      const mx = cx + (wx - px) * scale;
      const my = cy + (wz - pz) * scale;
      if (mx < -4 || mx > w + 4 || my < -4 || my > h + 4) return null;
      return [mx, my];
    };

    // 1. Points of Interest (diamonds)
    for (const chunk of manager.loadedChunks.values()) {
      for (const poi of chunk.pois) {
        const pt = toMap(poi.x, poi.z);
        if (!pt) continue;
        const [mx, my] = pt;
        const r = poi.kind === 'monolith' ? 4.8 : 4.0;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle =
          poi.kind === 'monolith'
            ? '#c026d3'
            : poi.canHeal
              ? '#06b6d4'
              : '#fef3c7';
        ctx.strokeStyle = '#1e2433';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-r * 0.65, -r * 0.65, r * 1.3, r * 1.3);
        ctx.strokeRect(-r * 0.65, -r * 0.65, r * 1.3, r * 1.3);
        ctx.restore();
      }
    }

    // 2. Wild creatures & recruited party companions
    for (const ent of world.entities.values()) {
      if (world.isHumanPlayer(ent.id) || !ent.alive) continue;
      const pt = toMap(ent.x, ent.z);
      if (!pt) continue;
      const [mx, my] = pt;
      const isHostile = ent.faction === 'enemy' || (ent.faction === 'neutral' && ent.provoked);
      const col = ent.recruited
        ? '#22d3ee'
        : ent.disposition === 'friendly'
          ? '#22c55e'
          : isHostile
            ? '#ef4444'
            : '#f59e0b';
      const r = ent.tags.has('boss') ? 4.2 : ent.recruited ? 3.5 : 2.8;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = '#1e2433';
      ctx.stroke();
    }

    // 3. Player 1 & (optional) Player 2 facing arrows (+Z is down/South on north-up map)
    const drawArrow = (wx: number, wz: number, yaw: number, fill: string, stroke: string) => {
      const pt = toMap(wx, wz);
      if (!pt) return;
      ctx.save();
      ctx.translate(pt[0], pt[1]);
      // yaw=0 faces +Z (South = +Y on canvas), yaw=PI faces -Z (North = -Y)
      ctx.rotate(-yaw + Math.PI);
      ctx.beginPath();
      ctx.moveTo(0, -6.4);
      ctx.lineTo(4.5, 4.9);
      ctx.lineTo(0, 2.4);
      ctx.lineTo(-4.5, 4.9);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = stroke;
      ctx.stroke();
      ctx.restore();
    };
    const p2 = world.getPlayer(2);
    if (p2) {
      drawArrow(p2.x, p2.z, p2.yaw, p2.alive ? '#fb7185' : '#94a3b8', '#1e2433');
    }
    const p1 = world.getPlayer(1);
    if (p1) {
      drawArrow(p1.x, p1.z, p1.yaw, p1.alive ? (p2 ? '#4ade80' : '#ffffff') : '#94a3b8', '#1e2433');
    }

    // Subtle North indicator
    ctx.font = '900 9px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(cx - 7, 2, 14, 11);
    ctx.fillStyle = '#1e2433';
    ctx.fillText('N', cx, 3);
  }

  private bakeTerrainBackdrop(seed: number, px: number, pz: number): void {
    const bctx = this.bgCtx;
    const step = (VIEW_RADIUS_M * 2) / TERRAIN_RES;
    const x0 = px - VIEW_RADIUS_M;
    const z0 = pz - VIEW_RADIUS_M;
    for (let iz = 0; iz < TERRAIN_RES; iz++) {
      const wz = z0 + (iz + 0.5) * step;
      for (let ix = 0; ix < TERRAIN_RES; ix++) {
        const wx = x0 + (ix + 0.5) * step;
        const h = sampleTerrainHeight(seed, wx, wz);
        if (h < WATER_LEVEL - 0.02) {
          bctx.fillStyle = '#4fb8a8';
        } else if (sampleTrailFactor(seed, wx, wz) > 0.36) {
          bctx.fillStyle = '#ecd7b0';
        } else {
          const bid = sampleBiome(seed, wx, wz);
          bctx.fillStyle = BIOME_PALETTES[bid].mapHex;
        }
        bctx.fillRect(ix, iz, 1, 1);
      }
    }
  }
}
