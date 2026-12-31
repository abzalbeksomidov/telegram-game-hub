import type { BotDifficulty, GameInitOptions, GameModule, GameOverResult, MoveResult, PlayerInfo } from '../types.js';
import { GAME_MAP } from '../catalog.js';
import { getRng, createCryptoRng } from '../utils/rng.js';

export interface BattleshipMove { r: number; c: number; }
export interface Ship { cells: Array<{ r: number; c: number }>; hits: number; }
export type ShotMark = 'empty' | 'miss' | 'hit' | 'sunk';
export interface BattleshipState {
  players: [PlayerInfo, PlayerInfo];
  ships: [Ship[], Ship[]];
  boards: [boolean[][], boolean[][]]; // true if ship present
  shots: [ShotMark[][], ShotMark[][]]; // shots[attacker][r][c]
  turn: 0 | 1;
  winnerId: string | null;
}
export interface BattleshipView {
  players: [PlayerInfo, PlayerInfo];
  myShipsGrid: boolean[][];
  myShotsGrid: ShotMark[][];
  enemyShotsOnMe: ShotMark[][];
  enemyShipsRemaining: number;
  turn: 0 | 1;
  mySeat: 0 | 1 | null;
  status: GameOverResult;
}

const FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];

function placeFleet(seed?: number): { board: boolean[][]; ships: Ship[] } {
  const rng = getRng(seed);
  const board = Array.from({ length: 10 }, () => Array(10).fill(false));
  const ships: Ship[] = [];

  for (const len of FLEET) {
    let placed = false;
    for (let attempt = 0; attempt < 400 && !placed; attempt++) {
      const horiz = rng.int(0, 1) === 0;
      const r = rng.int(0, horiz ? 9 : 10 - len);
      const c = rng.int(0, horiz ? 10 - len : 9);
      const cells: Array<{ r: number; c: number }> = [];
      let ok = true;
      for (let i = 0; i < len; i++) {
        const cr = r + (horiz ? 0 : i), cc = c + (horiz ? i : 0);
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = cr + dr, nc = cc + dc;
            if (nr >= 0 && nr < 10 && nc >= 0 && nc < 10 && board[nr][nc]) ok = false;
          }
        }
        cells.push({ r: cr, c: cc });
      }
      if (ok) {
        for (const p of cells) board[p.r][p.c] = true;
        ships.push({ cells, hits: 0 });
        placed = true;
      }
    }
  }
  return { board, ships };
}

export const battleshipGame: GameModule<BattleshipState, BattleshipMove, BattleshipView> = {
  id: 'battleship',
  meta: GAME_MAP.battleship,

  init(options: GameInitOptions): BattleshipState {
    const f0 = placeFleet(options.seed !== undefined ? options.seed + 1 : undefined);
    const f1 = placeFleet(options.seed !== undefined ? options.seed + 997 : undefined);
    const blank = () => Array.from({ length: 10 }, () => Array<ShotMark>(10).fill('empty'));
    return {
      players: options.players,
      ships: [f0.ships, f1.ships],
      boards: [f0.board, f1.board],
      shots: [blank(), blank()],
      turn: 0,
      winnerId: null,
    };
  },

  applyMove(state: BattleshipState, move: BattleshipMove, playerId: string): MoveResult<BattleshipState> {
    if (state.winnerId) return { ok: false, state, error: 'Game over' };
    if (state.players[state.turn].id !== playerId) return { ok: false, state, error: 'Not your turn' };
    if (move.r < 0 || move.r > 9 || move.c < 0 || move.c > 9) return { ok: false, state, error: 'Out of bounds' };

    const seat = state.turn;
    const opp: 0 | 1 = seat === 0 ? 1 : 0;
    if (state.shots[seat][move.r][move.c] !== 'empty') return { ok: false, state, error: 'Already shot here' };

    const shots: BattleshipState['shots'] = [
      state.shots[0].map((r) => [...r]),
      state.shots[1].map((r) => [...r]),
    ];
    const ships: BattleshipState['ships'] = [
      state.ships[0].map((s) => ({ ...s })),
      state.ships[1].map((s) => ({ ...s })),
    ];

    const isHit = state.boards[opp][move.r][move.c];
    let sunk = false;
    if (isHit) {
      shots[seat][move.r][move.c] = 'hit';
      const targetShip = ships[opp].find((s) => s.cells.some((p) => p.r === move.r && p.c === move.c));
      if (targetShip) {
        targetShip.hits++;
        if (targetShip.hits >= targetShip.cells.length) {
          sunk = true;
          for (const p of targetShip.cells) shots[seat][p.r][p.c] = 'sunk';
        }
      }
    } else {
      shots[seat][move.r][move.c] = 'miss';
    }

    const won = ships[opp].every((s) => s.hits >= s.cells.length);
    return {
      ok: true,
      state: { ...state, shots, ships, turn: isHit || won ? seat : opp, winnerId: won ? playerId : null },
      soundEvent: won ? 'win' : sunk ? 'sink' : isHit ? 'hit' : 'bounce',
      haptic: sunk ? 'heavy' : isHit ? 'medium' : 'light',
    };
  },

  // SECURITY: never leak enemy ship board!
  getView(state: BattleshipState, playerId: string): BattleshipView {
    const idx = state.players.findIndex((p) => p.id === playerId);
    const mySeat = idx === 0 || idx === 1 ? (idx as 0 | 1) : null;
    const seat: 0 | 1 = mySeat ?? 0;
    const opp: 0 | 1 = seat === 0 ? 1 : 0;
    return {
      players: state.players,
      myShipsGrid: mySeat !== null ? state.boards[mySeat] : Array.from({ length: 10 }, () => Array(10).fill(false)),
      myShotsGrid: state.shots[seat],
      enemyShotsOnMe: state.shots[opp],
      enemyShipsRemaining: state.ships[opp].filter((s) => s.hits < s.cells.length).length,
      turn: state.turn,
      mySeat,
      status: battleshipGame.isOver(state),
    };
  },

  isOver(state: BattleshipState): GameOverResult {
    if (!state.winnerId) return { over: false, winnerId: null };
    return { over: true, winnerId: state.winnerId, reason: 'fleet_destroyed' };
  },

  botMove(state: BattleshipState, difficulty: BotDifficulty, botId: string): BattleshipMove | null {
    if (state.players[state.turn].id !== botId) return null;
    const seat = state.turn;
    // Bot only uses its OWN shots grid (never peeks opponent board!)
    const grid = state.shots[seat];
    const rng = createCryptoRng();

    if (difficulty !== 'easy') {
      // Hunt-and-target around any unsunk 'hit'
      const adj: BattleshipMove[] = [];
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 10; c++) {
          if (grid[r][c] !== 'hit') continue;
          for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < 10 && nc >= 0 && nc < 10 && grid[nr][nc] === 'empty') adj.push({ r: nr, c: nc });
          }
        }
      }
      if (adj.length > 0) return adj[rng.int(0, adj.length - 1)];
    }

    const empties: BattleshipMove[] = [];
    for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) if (grid[r][c] === 'empty') empties.push({ r, c });
    if (difficulty === 'hard') {
      const parity = empties.filter((p) => (p.r + p.c) % 2 === 0);
      if (parity.length > 0) return parity[rng.int(0, parity.length - 1)];
    }
    return empties.length ? empties[rng.int(0, empties.length - 1)] : null;
  },

  destroy() {},
};
