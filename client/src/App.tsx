import React, { useMemo, useState } from 'react';
import { GAME_CATALOG, type BotDifficulty, type GameCategory, type GameId, type GameMode, type GameMeta } from '@gamehub/shared';
import { initTelegramApp, shareInvite } from './telegram/webapp';
import { soundManager } from './audio/soundManager';
import { LICENSED_ASSETS } from './graphics/assetsAndTextures';
import { GameStage } from './components/GameStage';

const CATEGORIES: Array<{ id: 'all' | GameCategory; label: string }> = [
  { id: 'all', label: 'Hammasi (20)' },
  { id: 'board', label: 'Stol' },
  { id: 'card', label: 'Karta' },
  { id: 'sports3d', label: 'Sport 3D' },
  { id: 'arcade2d', label: 'Fizika 2D' },
  { id: 'logic', label: 'Mantiq' },
];

export const App: React.FC = () => {
  const tgInit = useMemo(() => initTelegramApp(), []);
  const [cat, setCat] = useState<'all' | GameCategory>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<GameMeta | null>(() => {
    if (!tgInit.gameParam) return null;
    return GAME_CATALOG.find((g) => g.id === tgInit.gameParam) ?? null;
  });
  const [difficulty, setDifficulty] = useState<BotDifficulty>('medium');
  const [joinCode, setJoinCode] = useState(tgInit.startParam || '');
  const [showLicenses, setShowLicenses] = useState(false);
  const [muted, setMuted] = useState(soundManager.isMuted());

  const [session, setSession] = useState<{
    gameId: GameId;
    mode: GameMode;
    difficulty: BotDifficulty;
    roomCode?: string;
  } | null>(null);

  const filtered = GAME_CATALOG.filter(
    (g) =>
      (cat === 'all' || g.category === cat) &&
      (g.titleUz.toLowerCase().includes(search.toLowerCase()) || g.titleEn.toLowerCase().includes(search.toLowerCase())),
  );

  if (session) {
    return (
      <div className="app-shell">
        <GameStage
          gameId={session.gameId}
          mode={session.mode}
          difficulty={session.difficulty}
          roomCode={session.roomCode}
          initData={tgInit.initData}
          userId={tgInit.userId}
          userName={tgInit.userName}
          onExit={() => setSession(null)}
        />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="brand">
          <div className="brand-badge">🎮</div>
          <div>
            <h1>GameHub</h1>
            <p>Salom, {tgInit.userName}! 20 ta oʻyin</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="icon-btn" onClick={() => setShowLicenses(true)} aria-label="Litsenziyalar">📜</button>
          <button className="icon-btn" onClick={() => setMuted(soundManager.toggleMute())} aria-label="Ovoz">
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      <input
        className="input-text"
        placeholder="Oʻyin qidirish (masalan: Shaxmat, Durak)..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="chips">
        {CATEGORIES.map((c) => (
          <button key={c.id} className={`chip ${cat === c.id ? 'active' : ''}`} onClick={() => setCat(c.id)}>
            {c.label}
          </button>
        ))}
      </div>

      <div className="games-grid">
        {filtered.map((g) => (
          <button key={g.id} className="game-card" onClick={() => setSelected(g)}>
            <div className="game-card-top">
              <div className="game-icon" style={{ borderColor: g.accentColor }}>{g.icon}</div>
              <span className="order-pill">#{g.order}</span>
            </div>
            <div>
              <div className="game-title">{g.titleUz}</div>
              <div className="game-sub">{g.realtime ? 'Real-vaqt' : 'Navbatma-navbat'} · 2 kishi / Bot</div>
            </div>
          </button>
        ))}
      </div>

      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>{selected.icon} {selected.titleUz}</h2>
              <button className="icon-btn" onClick={() => setSelected(null)}>✕</button>
            </div>
            <p className="muted" style={{ margin: 0 }}>{selected.descriptionUz}</p>
            <p className="muted" style={{ margin: 0, color: '#cbd5e1' }}>🎨 {selected.artDirectionUz}</p>
            {selected.houseRulesNoteUz && (
              <div className="history-box" style={{ color: '#fde68a' }}>📜 {selected.houseRulesNoteUz}</div>
            )}

            <div className="btn-row">
              {(['easy', 'medium', 'hard'] as BotDifficulty[]).map((d) => (
                <button
                  key={d}
                  className={`btn ${difficulty === d ? 'btn-primary' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setDifficulty(d)}
                >
                  {d === 'easy' ? 'Oson' : d === 'medium' ? 'Oʻrta' : 'Qiyin'}
                </button>
              ))}
            </div>

            <button
              className="btn btn-primary"
              onClick={() => {
                setSession({ gameId: selected.id, mode: 'bot', difficulty });
                setSelected(null);
              }}
            >
              🤖 Kompyuterga qarshi oʻynash
            </button>

            <div className="btn-row">
              <button
                className="btn"
                style={{ flex: 1 }}
                onClick={() => {
                  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
                  shareInvite(code, selected.titleUz);
                  setSession({ gameId: selected.id, mode: 'friend', difficulty, roomCode: code });
                  setSelected(null);
                }}
              >
                🔗 Doʻstga xona ochish
              </button>
              <button
                className="btn"
                style={{ flex: 1 }}
                onClick={() => {
                  setSession({ gameId: selected.id, mode: 'quick', difficulty });
                  setSelected(null);
                }}
              >
                ⚡ Tezkor match
              </button>
            </div>

            <div className="btn-row">
              <input
                className="input-text"
                style={{ flex: 1 }}
                placeholder="Xona kodi (startapp)"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <button
                className="btn"
                disabled={!joinCode.trim()}
                onClick={() => {
                  setSession({ gameId: selected.id, mode: 'friend', difficulty, roomCode: joinCode.trim() });
                  setSelected(null);
                }}
              >
                Kirish
              </button>
            </div>
          </div>
        </div>
      )}

      {showLicenses && (
        <div className="modal-backdrop" onClick={() => setShowLicenses(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>Litsenziyalar va bepul resurslar</h3>
            <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {LICENSED_ASSETS.map((a) => (
                <div key={a.name} className="history-box">
                  <b style={{ color: '#fff' }}>{a.name}</b> — {a.source}<br />
                  Litsenziya: {a.license}<br />
                  Maqsad: {a.usage}
                </div>
              ))}
            </div>
            <button className="btn btn-primary" onClick={() => setShowLicenses(false)}>Yopish</button>
          </div>
        </div>
      )}
    </div>
  );
};
