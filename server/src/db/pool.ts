import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool | null {
  if (!process.env.DATABASE_URL) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
    });
  }
  return pool;
}

export async function initDatabase(): Promise<void> {
  const db = getPool();
  if (!db) {
    console.warn('[DB] DATABASE_URL not set — running with in-memory stats fallback');
    return;
  }
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const schemaPath = path.join(__dirname, 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    const sql = fs.readFileSync(schemaPath, 'utf-8');
    await db.query(sql);
    console.log('[DB] PostgreSQL schema verified');
  }
}

export async function upsertUser(tgId: number, firstName: string, username?: string): Promise<void> {
  const db = getPool();
  if (!db) return;
  await db.query(
    `INSERT INTO users (telegram_id, first_name, username, last_seen_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (telegram_id)
     DO UPDATE SET first_name = EXCLUDED.first_name, username = EXCLUDED.username, last_seen_at = NOW()`,
    [tgId, firstName, username ?? null],
  );
}

export async function recordMatchResult(params: {
  roomId: string;
  gameId: string;
  player0Id: string;
  player1Id: string;
  winnerId: string | null;
  isDraw: boolean;
  reason?: string;
  durationSec: number;
}): Promise<void> {
  const db = getPool();
  if (!db) return;
  const toNum = (id: string) => (/^\d+$/.test(id) ? Number(id) : null);
  const p0 = toNum(params.player0Id);
  const p1 = toNum(params.player1Id);
  const w = params.winnerId ? toNum(params.winnerId) : null;

  await db.query(
    `INSERT INTO matches (room_id, game_id, player0_id, player1_id, winner_id, is_draw, reason, duration_sec)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [params.roomId, params.gameId, p0, p1, w, params.isDraw, params.reason ?? null, params.durationSec],
  );

  for (const pid of [p0, p1]) {
    if (!pid) continue;
    const isWin = w === pid;
    const isLoss = !params.isDraw && w !== null && w !== pid;
    const delta = isWin ? 20 : isLoss ? -12 : 4;
    await db.query(
      `INSERT INTO ratings (telegram_id, game_id, elo, wins, losses, draws, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (telegram_id, game_id) DO UPDATE SET
         elo = GREATEST(100, ratings.elo + $7),
         wins = ratings.wins + $4,
         losses = ratings.losses + $5,
         draws = ratings.draws + $6,
         updated_at = NOW()`,
      [pid, params.gameId, 1200 + delta, isWin ? 1 : 0, isLoss ? 1 : 0, params.isDraw ? 1 : 0, delta],
    );
    await db.query(`UPDATE users SET xp = xp + $2 WHERE telegram_id = $1`, [pid, isWin ? 50 : params.isDraw ? 20 : 10]);
  }
}

export async function getLeaderboard(gameId?: string, limit = 20) {
  const db = getPool();
  if (!db) return [];
  if (gameId) {
    const res = await db.query(
      `SELECT u.telegram_id, u.first_name, u.username, r.elo, r.wins, r.losses, r.draws
       FROM ratings r JOIN users u ON u.telegram_id = r.telegram_id
       WHERE r.game_id = $1 ORDER BY r.elo DESC LIMIT $2`,
      [gameId, limit],
    );
    return res.rows;
  }
  const res = await db.query(
    `SELECT telegram_id, first_name, username, xp FROM users ORDER BY xp DESC LIMIT $1`,
    [limit],
  );
  return res.rows;
}
