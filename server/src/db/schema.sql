-- GameHub PostgreSQL Schema (20-game Telegram Mini App platform)

CREATE TABLE IF NOT EXISTS users (
  telegram_id     BIGINT PRIMARY KEY,
  username        TEXT,
  first_name      TEXT NOT NULL,
  avatar_color    TEXT NOT NULL DEFAULT '#3b82f6',
  xp              INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rooms (
  id              TEXT PRIMARY KEY,
  game_id         TEXT NOT NULL,
  host_id         BIGINT REFERENCES users(telegram_id) ON DELETE SET NULL,
  is_private      BOOLEAN NOT NULL DEFAULT TRUE,
  status          TEXT NOT NULL DEFAULT 'waiting', -- waiting | playing | finished
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
  id              BIGSERIAL PRIMARY KEY,
  room_id         TEXT NOT NULL,
  game_id         TEXT NOT NULL,
  player0_id      BIGINT,
  player1_id      BIGINT,
  winner_id       BIGINT,
  is_draw         BOOLEAN NOT NULL DEFAULT FALSE,
  reason          TEXT,
  duration_sec    INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS match_moves (
  id              BIGSERIAL PRIMARY KEY,
  match_id        BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq             INTEGER NOT NULL,
  player_id       TEXT NOT NULL,
  payload         JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ratings (
  telegram_id     BIGINT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
  game_id         TEXT NOT NULL,
  elo             INTEGER NOT NULL DEFAULT 1200,
  wins            INTEGER NOT NULL DEFAULT 0,
  losses          INTEGER NOT NULL DEFAULT 0,
  draws           INTEGER NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (telegram_id, game_id)
);

CREATE INDEX IF NOT EXISTS idx_matches_game ON matches(game_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ratings_game_elo ON ratings(game_id, elo DESC);
CREATE INDEX IF NOT EXISTS idx_rooms_status ON rooms(game_id, status, is_private);
