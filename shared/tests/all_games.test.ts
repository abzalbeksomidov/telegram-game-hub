import { describe, it, expect } from 'vitest';
import {
  GAMES,
  ALL_GAME_IDS,
  GAME_CATALOG,
  checkersGame,
  chessGame,
  durakGame,
  twentyOneGame,
  dominoGame,
  battleshipGame,
  xoGame,
  computeBowlingScore,
  scoreDart,
  getCheckersLegalMoves,
  type PlayerInfo,
} from '../src/index.js';

const P0: PlayerInfo = { id: 'p0', name: 'Ali', seat: 0, isBot: false, avatarColor: '#3b82f6' };
const P1: PlayerInfo = { id: 'p1', name: 'Bot', seat: 1, isBot: true, avatarColor: '#ef4444' };

describe('Game Hub Platform Contract (20 games)', () => {
  it('contains exactly 20 ordered games implementing the full interface', () => {
    expect(ALL_GAME_IDS).toHaveLength(20);
    expect(GAME_CATALOG).toHaveLength(20);
    for (const id of ALL_GAME_IDS) {
      const mod = GAMES[id];
      expect(typeof mod.init).toBe('function');
      expect(typeof mod.applyMove).toBe('function');
      expect(typeof mod.getView).toBe('function');
      expect(typeof mod.isOver).toBe('function');
      expect(typeof mod.botMove).toBe('function');
      expect(typeof mod.destroy).toBe('function');
      const s = mod.init({ players: [P0, P1], seed: 42 });
      expect(mod.isOver(s).over).toBe(false);
      expect(mod.getView(s, P0.id)).toBeDefined();
    }
  });
});

describe('Chess rules (chess.js)', () => {
  it('handles Scholar checkmate and blocks wrong turn', () => {
    let s = chessGame.init({ players: [P0, P1] });
    expect(chessGame.applyMove(s, { from: 'e7', to: 'e5' }, P1.id).ok).toBe(false);
    s = chessGame.applyMove(s, { from: 'e2', to: 'e4' }, P0.id).state;
    s = chessGame.applyMove(s, { from: 'e7', to: 'e5' }, P1.id).state;
    s = chessGame.applyMove(s, { from: 'd1', to: 'h5' }, P0.id).state;
    s = chessGame.applyMove(s, { from: 'b8', to: 'c6' }, P1.id).state;
    s = chessGame.applyMove(s, { from: 'f1', to: 'c4' }, P0.id).state;
    s = chessGame.applyMove(s, { from: 'g8', to: 'f6' }, P1.id).state;
    s = chessGame.applyMove(s, { from: 'h5', to: 'f7' }, P0.id).state;
    const end = chessGame.isOver(s);
    expect(end.over).toBe(true);
    expect(end.winnerId).toBe(P0.id);
    expect(end.reason).toBe('checkmate');
  });
});

describe('Russian Draughts rules', () => {
  it('enforces mandatory capture and backward man capture', () => {
    const s = checkersGame.init({ players: [P0, P1] });
    // Clear board and create backward capture situation for white man at (3,2) over black man at (4,3)
    s.board = Array.from({ length: 8 }, () => Array(8).fill(0));
    s.board[3][2] = 1;
    s.board[4][3] = -1;
    const legal = getCheckersLegalMoves(s);
    expect(legal.length).toBe(1);
    expect(legal[0].captured).toEqual({ r: 4, c: 3 });
    expect(legal[0].to).toEqual({ r: 5, c: 4 });
  });

  it('supports flying king sliding captures', () => {
    const s = checkersGame.init({ players: [P0, P1] });
    s.board = Array.from({ length: 8 }, () => Array(8).fill(0));
    s.board[7][0] = 2; // white king
    s.board[4][3] = -1; // enemy
    const legal = getCheckersLegalMoves(s);
    expect(legal.some((m) => m.to.r === 1 && m.to.c === 6)).toBe(true);
  });
});

describe('Hidden information security', () => {
  it('Durak hides opponent cards and deck order from client view', () => {
    const s = durakGame.init({ players: [P0, P1], seed: 123 });
    const v0 = durakGame.getView(s, P0.id);
    expect(v0.myHand).toHaveLength(6);
    expect(v0.opponentCardCount).toBe(6);
    expect((v0 as any).deck).toBeUndefined();
    expect((v0 as any).hands).toBeUndefined();
  });

  it('21 hides opponent hand until finished', () => {
    const s = twentyOneGame.init({ players: [P0, P1], seed: 7 });
    const v0 = twentyOneGame.getView(s, P0.id);
    expect(v0.opponentRevealedHand).toBeNull();
    expect(v0.opponentScore).toBeNull();
  });

  it('Domino hides opponent tiles and boneyard', () => {
    const s = dominoGame.init({ players: [P0, P1], seed: 99 });
    const v0 = dominoGame.getView(s, P0.id);
    expect((v0 as any).boneyard).toBeUndefined();
    expect(v0.boneyardCount).toBe(14);
  });

  it('Battleship hides enemy ships board', () => {
    const s = battleshipGame.init({ players: [P0, P1], seed: 55 });
    const v0 = battleshipGame.getView(s, P0.id);
    expect((v0 as any).boards).toBeUndefined();
    expect(v0.enemyShipsRemaining).toBe(10);
  });
});

describe('Scoring & AI invariants', () => {
  it('computes perfect bowling game as 300', () => {
    expect(computeBowlingScore(Array(12).fill(10))).toBe(300);
  });

  it('scores darts bullseye and triple 20 accurately', () => {
    expect(scoreDart(0, 0).score).toBe(50);
    expect(scoreDart(0, -0.58).score).toBe(60);
    expect(scoreDart(1.5, 0).score).toBe(0);
  });

  it('XO hard bot blocks immediate win', () => {
    const s = xoGame.init({ players: [P0, P1] });
    s.board = [1, 1, 0, 2, 0, 0, 0, 0, 0];
    s.turn = 1;
    expect(xoGame.botMove(s, 'hard', P1.id)).toEqual({ idx: 2 });
  });
});
