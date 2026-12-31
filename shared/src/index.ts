export * from './types.js';
export * from './catalog.js';
export * from './utils/rng.js';
export { getCheckersLegalMoves } from './games/checkers.js';
export { computeBowlingScore } from './games/bowling.js';
export { scoreDart } from './games/darts.js';

import type { GameId, GameModule } from './types.js';
import { chessGame } from './games/chess.js';
import { checkersGame } from './games/checkers.js';
import { reversiGame } from './games/reversi.js';
import { gomokuGame } from './games/gomoku.js';
import { connect4Game } from './games/connect4.js';
import { backgammonGame } from './games/backgammon.js';
import { dominoGame } from './games/domino.js';
import { durakGame } from './games/durak.js';
import { twentyOneGame } from './games/twentyone.js';
import { penaltyGame } from './games/penalty.js';
import { airHockeyGame } from './games/airhockey.js';
import { pingPongGame } from './games/pingpong.js';
import { billiardsGame } from './games/billiards.js';
import { miniGolfGame } from './games/minigolf.js';
import { bowlingGame } from './games/bowling.js';
import { basketballGame } from './games/basketball.js';
import { dartsGame } from './games/darts.js';
import { battleshipGame } from './games/battleship.js';
import { dotsBoxesGame } from './games/dotsboxes.js';
import { xoGame } from './games/xo.js';

export const GAMES: Record<GameId, GameModule<any, any, any>> = {
  chess: chessGame,
  checkers: checkersGame,
  reversi: reversiGame,
  gomoku: gomokuGame,
  connect4: connect4Game,
  backgammon: backgammonGame,
  domino: dominoGame,
  durak: durakGame,
  twentyone: twentyOneGame,
  penalty: penaltyGame,
  airhockey: airHockeyGame,
  pingpong: pingPongGame,
  billiards: billiardsGame,
  minigolf: miniGolfGame,
  bowling: bowlingGame,
  basketball: basketballGame,
  darts: dartsGame,
  battleship: battleshipGame,
  dotsboxes: dotsBoxesGame,
  xo: xoGame,
};

export const ALL_GAME_IDS: GameId[] = Object.keys(GAMES) as GameId[];

export {
  chessGame,
  checkersGame,
  reversiGame,
  gomokuGame,
  connect4Game,
  backgammonGame,
  dominoGame,
  durakGame,
  twentyOneGame,
  penaltyGame,
  airHockeyGame,
  pingPongGame,
  billiardsGame,
  miniGolfGame,
  bowlingGame,
  basketballGame,
  dartsGame,
  battleshipGame,
  dotsBoxesGame,
  xoGame,
};
