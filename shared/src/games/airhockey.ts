import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';

export interface AirHockeyMove {
  type: 'target' | 'tick';
  x?: number; // 0..100
  y?: number; // 0..180
  dt?: number;
}
export interface Vec2 { x: number; y: number; }
export interface AirHockeyState {
  players: [PlayerInfo, PlayerInfo];
  puck: { x: number; y: number; vx: number; vy: number; r: number };
  mallets: [{ x: number; y: number; vx: number; vy: number; r: number }, { x: number; y: number; vx: number; vy: number; r: number }];
  scores: [number, number];
  goalLimit: number;
  winnerId: string | null;
  lastEvent?: 'goal' | 'hit' | 'bounce';
}
export type AirHockeyView = AirHockeyState & { mySeat: 0 | 1 | null; status: GameOverResult };

const W = 100, H = 180, GOAL_HALF = 18;

function resetPuck(state: AirHockeyState, serveTo: 0 | 1): void {
  state.puck = { x: W / 2, y: serveTo === 0 ? H * 0.65 : H * 0.35, vx: 0, vy: 0, r: 4.5 };
}

function stepPhysics(state: AirHockeyState, dt: number): AirHockeyState {
  const s: AirHockeyState = {
    ...state,
    puck: { ...state.puck },
    mallets: [{ ...state.mallets[0] }, { ...state.mallets[1] }],
    scores: [...state.scores],
    lastEvent: undefined,
  };
  // CCD sub-stepping prevents puck tunneling
  const substeps = 4;
  const subDt = Math.min(dt, 0.05) / substeps;

  for (let k = 0; k < substeps; k++) {
    s.puck.x += s.puck.vx * subDt;
    s.puck.y += s.puck.vy * subDt;
    // Slight air-table drag
    const drag = Math.pow(0.92, subDt);
    s.puck.vx *= drag;
    s.puck.vy *= drag;

    // Side walls
    if (s.puck.x - s.puck.r < 0) { s.puck.x = s.puck.r; s.puck.vx = Math.abs(s.puck.vx) * 0.94; s.lastEvent = 'bounce'; }
    if (s.puck.x + s.puck.r > W) { s.puck.x = W - s.puck.r; s.puck.vx = -Math.abs(s.puck.vx) * 0.94; s.lastEvent = 'bounce'; }

    // Top / Bottom walls or Goal
    const inGoalX = Math.abs(s.puck.x - W / 2) <= GOAL_HALF;
    if (s.puck.y - s.puck.r < 0) {
      if (inGoalX) {
        s.scores[0]++; s.lastEvent = 'goal';
        if (s.scores[0] >= s.goalLimit) s.winnerId = s.players[0].id;
        resetPuck(s, 1);
        return s;
      }
      s.puck.y = s.puck.r; s.puck.vy = Math.abs(s.puck.vy) * 0.94; s.lastEvent = 'bounce';
    }
    if (s.puck.y + s.puck.r > H) {
      if (inGoalX) {
        s.scores[1]++; s.lastEvent = 'goal';
        if (s.scores[1] >= s.goalLimit) s.winnerId = s.players[1].id;
        resetPuck(s, 0);
        return s;
      }
      s.puck.y = H - s.puck.r; s.puck.vy = -Math.abs(s.puck.vy) * 0.94; s.lastEvent = 'bounce';
    }

    // Mallet collisions
    for (const m of s.mallets) {
      const dx = s.puck.x - m.x;
      const dy = s.puck.y - m.y;
      const dist = Math.hypot(dx, dy);
      const minD = s.puck.r + m.r;
      if (dist > 0 && dist < minD) {
        const nx = dx / dist, ny = dy / dist;
        s.puck.x = m.x + nx * minD;
        s.puck.y = m.y + ny * minD;
        const relVx = s.puck.vx - m.vx;
        const relVy = s.puck.vy - m.vy;
        const vn = relVx * nx + relVy * ny;
        if (vn < 0) {
          const impulse = -1.85 * vn;
          s.puck.vx += nx * impulse + m.vx * 0.45;
          s.puck.vy += ny * impulse + m.vy * 0.45;
          const speed = Math.hypot(s.puck.vx, s.puck.vy);
          const maxSpeed = 195;
          if (speed > maxSpeed) { s.puck.vx *= maxSpeed / speed; s.puck.vy *= maxSpeed / speed; }
          s.lastEvent = 'hit';
        }
      }
    }
  }
  return s;
}

export const airHockeyGame: GameModule<AirHockeyState, AirHockeyMove, AirHockeyView> = {
  id: 'airhockey',
  meta: GAME_MAP.airhockey,

  init(options: GameInitOptions): AirHockeyState {
    return {
      players: options.players,
      puck: { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 4.5 },
      mallets: [
        { x: W / 2, y: H - 24, vx: 0, vy: 0, r: 7.5 }, // seat 0 bottom
        { x: W / 2, y: 24, vx: 0, vy: 0, r: 7.5 },     // seat 1 top
      ],
      scores: [0, 0],
      goalLimit: 7,
      winnerId: null,
    };
  },

  applyMove(state: AirHockeyState, move: AirHockeyMove, playerId: string): MoveResult<AirHockeyState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    if (move.type === 'tick') {
      const next = stepPhysics(state, move.dt ?? 1 / 60);
      return {
        ok: true,
        state: next,
        soundEvent: next.winnerId ? 'win' : next.lastEvent,
        haptic: next.lastEvent === 'goal' ? 'success' : next.lastEvent === 'hit' ? 'light' : undefined,
      };
    }

    const seat = state.players.findIndex((p) => p.id === playerId);
    if (seat !== 0 && seat !== 1) return { ok: false, state, error: 'Unknown player' };
    const mallets: AirHockeyState['mallets'] = [{ ...state.mallets[0] }, { ...state.mallets[1] }];
    const m = mallets[seat];
    const tx = Math.max(m.r, Math.min(W - m.r, move.x ?? m.x));
    const minY = seat === 0 ? H / 2 + m.r : m.r;
    const maxY = seat === 0 ? H - m.r : H / 2 - m.r;
    const ty = Math.max(minY, Math.min(maxY, move.y ?? m.y));
    m.vx = Math.max(-180, Math.min(180, (tx - m.x) * 35));
    m.vy = Math.max(-180, Math.min(180, (ty - m.y) * 35));
    m.x = tx;
    m.y = ty;
    return { ok: true, state: { ...state, mallets } };
  },

  getView(state: AirHockeyState, playerId: string): AirHockeyView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return { ...state, mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null, status: airHockeyGame.isOver(state) };
  },

  isOver(state: AirHockeyState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return { over: true, winnerId: state.winnerId, reason: 'goal_limit', scores: { [state.players[0].id]: state.scores[0], [state.players[1].id]: state.scores[1] } };
  },

  botMove(state: AirHockeyState, difficulty: BotDifficulty, botId: string): AirHockeyMove | null {
    const seat = state.players.findIndex((p) => p.id === botId);
    if (seat !== 0 && seat !== 1) return null;
    const m = state.mallets[seat];
    const speed = difficulty === 'hard' ? 4.8 : difficulty === 'medium' ? 3.2 : 1.9;
    const onMySide = seat === 1 ? state.puck.y < H / 2 : state.puck.y > H / 2;
    const homeY = seat === 1 ? 22 : H - 22;
    const targetX = state.puck.x;
    const targetY = onMySide ? state.puck.y + (seat === 1 ? -4 : 4) : homeY;
    const dx = targetX - m.x, dy = targetY - m.y;
    const d = Math.hypot(dx, dy);
    const step = Math.min(d, speed);
    return { type: 'target', x: d > 0 ? m.x + (dx / d) * step : m.x, y: d > 0 ? m.y + (dy / d) * step : m.y };
  },

  destroy() {},
};
