import type { GameId, GameModule } from '@gamehub/shared';

const LOADERS: Record<GameId, () => Promise<GameModule<any, any, any>>> = {
  chess: () => import('@gamehub/shared/games/chess').then((m) => m.chessGame),
  checkers: () => import('@gamehub/shared/games/checkers').then((m) => m.checkersGame),
  reversi: () => import('@gamehub/shared/games/reversi').then((m) => m.reversiGame),
  gomoku: () => import('@gamehub/shared/games/gomoku').then((m) => m.gomokuGame),
  connect4: () => import('@gamehub/shared/games/connect4').then((m) => m.connect4Game),
  backgammon: () => import('@gamehub/shared/games/backgammon').then((m) => m.backgammonGame),
  domino: () => import('@gamehub/shared/games/domino').then((m) => m.dominoGame),
  durak: () => import('@gamehub/shared/games/durak').then((m) => m.durakGame),
  twentyone: () => import('@gamehub/shared/games/twentyone').then((m) => m.twentyOneGame),
  penalty: () => import('@gamehub/shared/games/penalty').then((m) => m.penaltyGame),
  airhockey: () => import('@gamehub/shared/games/airhockey').then((m) => m.airHockeyGame),
  pingpong: () => import('@gamehub/shared/games/pingpong').then((m) => m.pingPongGame),
  billiards: () => import('@gamehub/shared/games/billiards').then((m) => m.billiardsGame),
  minigolf: () => import('@gamehub/shared/games/minigolf').then((m) => m.miniGolfGame),
  bowling: () => import('@gamehub/shared/games/bowling').then((m) => m.bowlingGame),
  basketball: () => import('@gamehub/shared/games/basketball').then((m) => m.basketballGame),
  darts: () => import('@gamehub/shared/games/darts').then((m) => m.dartsGame),
  battleship: () => import('@gamehub/shared/games/battleship').then((m) => m.battleshipGame),
  dotsboxes: () => import('@gamehub/shared/games/dotsboxes').then((m) => m.dotsBoxesGame),
  xo: () => import('@gamehub/shared/games/xo').then((m) => m.xoGame),
};

const cache = new Map<GameId, GameModule<any, any, any>>();

export async function loadGameModule(id: GameId): Promise<GameModule<any, any, any>> {
  const existing = cache.get(id);
  if (existing) return existing;
  const mod = await LOADERS[id]();
  cache.set(id, mod);
  return mod;
}
