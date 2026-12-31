import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng } from '../utils/rng.js';

export interface GolfCourse {
  hole: number;
  par: number;
  start: { x: number; y: number };
  cup: { x: number; y: number; r: number };
  obstacles: Array<{ x: number; y: number; w: number; h: number }>;
  sandTraps: Array<{ x: number; y: number; w: number; h: number }>;
}
export interface MiniGolfMove { type: 'putt'; angle: number; power: number; }
export interface MiniGolfState {
  players: [PlayerInfo, PlayerInfo];
  holeIdx: number;
  turn: 0 | 1;
  positions: [{ x: number; y: number }, { x: number; y: number }];
  holeStrokes: [number, number];
  totalStrokes: [number, number];
  holed: [boolean, boolean];
  winnerId: string | null;
}
export type MiniGolfView = MiniGolfState & { course: GolfCourse; mySeat: 0 | 1 | null; status: GameOverResult };

export const GOLF_COURSES: GolfCourse[] = [
  { hole: 1, par: 2, start: { x: 50, y: 155 }, cup: { x: 50, y: 28, r: 6 }, obstacles: [], sandTraps: [] },
  { hole: 2, par: 3, start: { x: 28, y: 155 }, cup: { x: 74, y: 26, r: 6 }, obstacles: [{ x: 38, y: 78, w: 38, h: 12 }], sandTraps: [{ x: 10, y: 65, w: 22, h: 35 }] },
  { hole: 3, par: 3, start: { x: 50, y: 158 }, cup: { x: 50, y: 24, r: 5.5 }, obstacles: [{ x: 15, y: 98, w: 40, h: 10 }, { x: 45, y: 58, w: 40, h: 10 }], sandTraps: [] },
];

function simulatePutt(course: GolfCourse, x0: number, y0: number, angle: number, power: number) {
  let x = x0, y = y0;
  const speed = 15 + Math.max(0.15, Math.min(1, power)) * 125;
  let vx = Math.cos(angle) * speed, vy = Math.sin(angle) * speed;
  const dt = 1 / 60;
  let sank = false;

  for (let i = 0; i < 240; i++) {
    x += vx * dt; y += vy * dt;
    const inSand = course.sandTraps.some((s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h);
    const drag = inSand ? 0.14 : 0.42;
    vx *= Math.pow(drag, dt); vy *= Math.pow(drag, dt);
    if (x < 6) { x = 6; vx = Math.abs(vx) * 0.8; }
    if (x > 94) { x = 94; vx = -Math.abs(vx) * 0.8; }
    if (y < 6) { y = 6; vy = Math.abs(vy) * 0.8; }
    if (y > 174) { y = 174; vy = -Math.abs(vy) * 0.8; }
    for (const o of course.obstacles) {
      if (x > o.x - 3 && x < o.x + o.w + 3 && y > o.y - 3 && y < o.y + o.h + 3) {
        if (Math.min(Math.abs(x - o.x), Math.abs(x - (o.x + o.w))) < Math.min(Math.abs(y - o.y), Math.abs(y - (o.y + o.h)))) vx = -vx * 0.8;
        else vy = -vy * 0.8;
      }
    }
    if (Math.hypot(x - course.cup.x, y - course.cup.y) <= course.cup.r && Math.hypot(vx, vy) < 88) {
      x = course.cup.x; y = course.cup.y; sank = true; break;
    }
    if (Math.hypot(vx, vy) < 1.2) break;
  }
  return { x, y, sank };
}

export const miniGolfGame: GameModule<MiniGolfState, MiniGolfMove, MiniGolfView> = {
  id: 'minigolf',
  meta: GAME_MAP.minigolf,

  init(options: GameInitOptions): MiniGolfState {
    const start = GOLF_COURSES[0].start;
    return {
      players: options.players,
      holeIdx: 0,
      turn: 0,
      positions: [{ ...start }, { ...start }],
      holeStrokes: [0, 0],
      totalStrokes: [0, 0],
      holed: [false, false],
      winnerId: null,
    };
  },

  applyMove(state: MiniGolfState, move: MiniGolfMove, playerId: string): MoveResult<MiniGolfState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const course = GOLF_COURSES[state.holeIdx];
    const seat = state.turn;
    const res = simulatePutt(course, state.positions[seat].x, state.positions[seat].y, move.angle, move.power);
    const positions: MiniGolfState['positions'] = [{ ...state.positions[0] }, { ...state.positions[1] }];
    const holeStrokes: [number, number] = [...state.holeStrokes];
    const totalStrokes: [number, number] = [...state.totalStrokes];
    const holed: [boolean, boolean] = [...state.holed];

    positions[seat] = { x: res.x, y: res.y };
    holeStrokes[seat]++;
    totalStrokes[seat]++;
    if (res.sank || holeStrokes[seat] >= 7) holed[seat] = true;

    let holeIdx = state.holeIdx;
    let nextTurn: 0 | 1 = seat === 0 ? 1 : 0;
    let winnerId: string | null = null;
    if (holed[nextTurn]) nextTurn = seat;

    if (holed[0] && holed[1]) {
      if (holeIdx + 1 >= GOLF_COURSES.length) {
        winnerId = totalStrokes[0] === totalStrokes[1] ? null : totalStrokes[0] < totalStrokes[1] ? state.players[0].id : state.players[1].id;
        return {
          ok: true,
          state: { ...state, positions, holeStrokes, totalStrokes, holed, winnerId: winnerId ?? 'DRAW' },
          soundEvent: 'win',
          haptic: 'success',
        };
      }
      holeIdx++;
      const s = GOLF_COURSES[holeIdx].start;
      return {
        ok: true,
        state: { ...state, holeIdx, turn: 0, positions: [{ ...s }, { ...s }], holeStrokes: [0, 0], totalStrokes, holed: [false, false], winnerId: null },
        soundEvent: 'sink',
        haptic: 'success',
      };
    }

    return { ok: true, state: { ...state, turn: nextTurn, positions, holeStrokes, totalStrokes, holed }, soundEvent: res.sank ? 'sink' : 'hit', haptic: res.sank ? 'success' : 'light' };
  },

  getView(state: MiniGolfState, playerId: string): MiniGolfView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return { ...state, course: GOLF_COURSES[state.holeIdx], mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null, status: miniGolfGame.isOver(state) };
  },

  isOver(state: MiniGolfState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return {
      over: true,
      winnerId: state.winnerId === 'DRAW' ? null : state.winnerId,
      isDraw: state.winnerId === 'DRAW',
      reason: 'strokes',
      scores: { [state.players[0].id]: state.totalStrokes[0], [state.players[1].id]: state.totalStrokes[1] },
    };
  },

  botMove(state: MiniGolfState, difficulty: BotDifficulty, botId: string): MiniGolfMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const course = GOLF_COURSES[state.holeIdx];
    const p = state.positions[state.turn];
    const dx = course.cup.x - p.x, dy = course.cup.y - p.y;
    const dist = Math.hypot(dx, dy);
    const rng = createCryptoRng();
    const jitter = difficulty === 'hard' ? 0.05 : difficulty === 'medium' ? 0.14 : 0.28;
    return { type: 'putt', angle: Math.atan2(dy, dx) + (rng.next() * 2 - 1) * jitter, power: Math.min(1, Math.max(0.2, dist / 120)) };
  },

  destroy() {},
};
