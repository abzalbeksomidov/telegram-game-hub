import { GAMES, getBotDelayMs, type BotDifficulty, type GameId } from '@gamehub/shared';

interface WorkerReq {
  reqId: number;
  gameId: GameId;
  state: unknown;
  difficulty: BotDifficulty;
  botId: string;
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerReq>) => void) | null;
  postMessage: (msg: unknown) => void;
};

workerScope.onmessage = (ev: MessageEvent<WorkerReq>) => {
  const { reqId, gameId, state, difficulty, botId } = ev.data;
  const mod = GAMES[gameId];
  const delay = getBotDelayMs(difficulty);

  // Off-thread AI with human-like delay.
  // Optional Stockfish WASM (GPL-3.0) hook: place stockfish.js/wasm in /client/public/stockfish/
  // and dispatch UCI commands for gameId === 'chess' when available.
  const move = mod ? mod.botMove(state as any, difficulty, botId) : null;
  setTimeout(() => {
    workerScope.postMessage({ reqId, move });
  }, delay);
};
