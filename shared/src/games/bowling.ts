import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { createCryptoRng } from '../utils/rng.js';

export interface BowlingMove {
  type: 'bowl';
  laneX: number; // [-1, 1] release position
  aimX: number;  // [-1, 1] target direction
  spin: number;  // [-1, 1] hook curve
  power: number; // [0.5, 1.0]
}
export interface BowlingState {
  players: [PlayerInfo, PlayerInfo];
  rolls: [number[], number[]];
  pinsStanding: boolean[]; // 10 pins
  frame: number; // 1..10
  rollInFrame: 1 | 2 | 3;
  turn: 0 | 1;
  lastKnockdown: number;
  winnerId: string | null;
}
export interface BowlingView extends BowlingState {
  scores: [number, number];
  mySeat: 0 | 1 | null;
  status: GameOverResult;
}

export function computeBowlingScore(rolls: number[]): number {
  let score = 0, i = 0;
  for (let frame = 0; frame < 10; frame++) {
    if (i >= rolls.length) break;
    if (rolls[i] === 10) {
      score += 10 + (rolls[i + 1] ?? 0) + (rolls[i + 2] ?? 0);
      i += 1;
    } else if ((rolls[i] ?? 0) + (rolls[i + 1] ?? 0) === 10) {
      score += 10 + (rolls[i + 2] ?? 0);
      i += 2;
    } else {
      score += (rolls[i] ?? 0) + (rolls[i + 1] ?? 0);
      i += 2;
    }
  }
  return score;
}

function isPlayerFinished(rolls: number[]): boolean {
  let i = 0;
  for (let f = 0; f < 9; f++) {
    if (i >= rolls.length) return false;
    if (rolls[i] === 10) i += 1;
    else { if (i + 1 >= rolls.length) return false; i += 2; }
  }
  const rem = rolls.slice(i);
  if (rem.length < 2) return false;
  if (rem[0] === 10 || rem[0] + rem[1] === 10) return rem.length >= 3;
  return true;
}

function simulateRoll(pins: boolean[], move: BowlingMove): { knocked: number; nextPins: boolean[] } {
  const nextPins = [...pins];
  // Compute ball X at pin deck (with Magnus hook)
  const hitX = move.laneX * 0.45 + move.aimX * 0.55 + move.spin * 0.35;
  // Ideal pocket is ±0.12
  const pinXs = [0, -0.18, 0.18, -0.36, 0, 0.36, -0.54, -0.18, 0.18, 0.54];
  const radius = 0.28 + move.power * 0.18 + (Math.abs(Math.abs(hitX) - 0.12) < 0.1 ? 0.45 : 0);
  let knocked = 0;
  for (let i = 0; i < 10; i++) {
    if (!nextPins[i]) continue;
    if (Math.abs(hitX - pinXs[i]) <= radius || (Math.abs(hitX) < 0.22 && move.power > 0.78 && Math.abs(move.spin) < 0.6)) {
      nextPins[i] = false;
      knocked++;
    }
  }
  return { knocked, nextPins };
}

export const bowlingGame: GameModule<BowlingState, BowlingMove, BowlingView> = {
  id: 'bowling',
  meta: GAME_MAP.bowling,

  init(options: GameInitOptions): BowlingState {
    return {
      players: options.players,
      rolls: [[], []],
      pinsStanding: Array(10).fill(true),
      frame: 1,
      rollInFrame: 1,
      turn: 0,
      lastKnockdown: 0,
      winnerId: null,
    };
  },

  applyMove(state: BowlingState, move: BowlingMove, playerId: string): MoveResult<BowlingState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };

    const seat = state.turn;
    const rolls: [number[], number[]] = [[...state.rolls[0]], [...state.rolls[1]]];
    const sim = simulateRoll(state.pinsStanding, move);
    rolls[seat].push(sim.knocked);

    let pins = sim.nextPins;
    let frame = state.frame;
    let rollInFrame: 1 | 2 | 3 = state.rollInFrame;
    let turn: 0 | 1 = seat;

    const allDown = pins.every((p) => !p);
    if (frame < 10) {
      if (rollInFrame === 1 && !allDown) {
        rollInFrame = 2;
      } else {
        pins = Array(10).fill(true);
        rollInFrame = 1;
        turn = seat === 0 ? 1 : 0;
        if (seat === 1) frame++;
      }
    } else {
      if (allDown) pins = Array(10).fill(true);
      if (isPlayerFinished(rolls[seat])) {
        pins = Array(10).fill(true);
        rollInFrame = 1;
        turn = seat === 0 ? 1 : 0;
      } else {
        rollInFrame = (rollInFrame + 1) as 2 | 3;
      }
    }

    let winnerId: string | null = null;
    if (isPlayerFinished(rolls[0]) && isPlayerFinished(rolls[1])) {
      const s0 = computeBowlingScore(rolls[0]), s1 = computeBowlingScore(rolls[1]);
      winnerId = s0 === s1 ? 'DRAW' : s0 > s1 ? state.players[0].id : state.players[1].id;
    }

    return {
      ok: true,
      state: { ...state, rolls, pinsStanding: pins, frame, rollInFrame, turn, lastKnockdown: sim.knocked, winnerId },
      soundEvent: winnerId ? 'win' : sim.knocked === 10 ? 'strike' : 'hit',
      haptic: sim.knocked === 10 ? 'success' : 'medium',
    };
  },

  getView(state: BowlingState, playerId: string): BowlingView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    return {
      ...state,
      scores: [computeBowlingScore(state.rolls[0]), computeBowlingScore(state.rolls[1])],
      mySeat: idx === 0 || idx === 1 ? (idx as 0 | 1) : null,
      status: bowlingGame.isOver(state),
    };
  },

  isOver(state: BowlingState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return {
      over: true,
      winnerId: state.winnerId === 'DRAW' ? null : state.winnerId,
      isDraw: state.winnerId === 'DRAW',
      reason: '10_frames',
      scores: { [state.players[0].id]: computeBowlingScore(state.rolls[0]), [state.players[1].id]: computeBowlingScore(state.rolls[1]) },
    };
  },

  botMove(state: BowlingState, difficulty: BotDifficulty, botId: string): BowlingMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const rng = createCryptoRng();
    const spread = difficulty === 'hard' ? 0.12 : difficulty === 'medium' ? 0.28 : 0.55;
    return { type: 'bowl', laneX: (rng.next() * 2 - 1) * spread, aimX: (rng.next() * 2 - 1) * spread, spin: (rng.next() * 2 - 1) * 0.25, power: 0.72 + rng.next() * 0.24 };
  },

  destroy() {},
};
