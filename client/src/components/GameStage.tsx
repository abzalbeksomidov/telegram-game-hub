import React, { useEffect, useRef, useState } from 'react';
import {
  EMOJI_CHAT_LIST,
  GAME_MAP,
  type BotDifficulty,
  type GameId,
  type GameMode,
  type GameModule,
  type PlayerInfo,
} from '@gamehub/shared';
import { loadGameModule } from '../games/registry';
import { soundManager } from '../audio/soundManager';
import { haptic, setBackButton, shareInvite } from '../telegram/webapp';
import { mpClient } from '../net/colyseusClient';
import { PhaserBoardRenderer } from '../renderers/PhaserBoardRenderer';
import { PhaserCardRenderer } from '../renderers/PhaserCardRenderer';
import { Physics2DRenderer } from '../renderers/Physics2DRenderer';
import { Physics3DRenderer } from '../renderers/Physics3DRenderer';

interface Props {
  gameId: GameId;
  mode: GameMode;
  difficulty: BotDifficulty;
  roomCode?: string;
  initData: string;
  userId: string;
  userName: string;
  onExit: () => void;
}

export const GameStage: React.FC<Props> = ({ gameId, mode, difficulty, roomCode, initData, userId, userName, onExit }) => {
  const meta = GAME_MAP[gameId];
  const [mod, setMod] = useState<GameModule<any, any, any> | null>(null);
  const [localState, setLocalState] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  const [muted, setMuted] = useState(soundManager.isMuted());
  const [toast, setToast] = useState<string | null>(null);
  const [showArt, setShowArt] = useState(false);
  const [activeRoomCode, setActiveRoomCode] = useState<string>(roomCode || '');
  const [connMsg, setConnMsg] = useState<string>(mode === 'bot' ? '' : 'Serverga ulanmoqda...');
  const workerRef = useRef<Worker | null>(null);
  const stateRef = useRef<any>(null);
  const lastTapRef = useRef(0);
  stateRef.current = localState;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  };

  useEffect(() => {
    const cleanup = setBackButton(true, onExit);
    return cleanup;
  }, [onExit]);

  // Lazy-load game module & init Bot OR Multiplayer session
  useEffect(() => {
    let alive = true;
    loadGameModule(gameId).then(async (loaded) => {
      if (!alive) return;
      setMod(loaded);

      if (mode === 'bot') {
        const players: [PlayerInfo, PlayerInfo] = [
          { id: userId, name: userName, seat: 0, isBot: false, avatarColor: '#3b82f6' },
          { id: 'bot_ai', name: `Bot (${difficulty})`, seat: 1, isBot: true, avatarColor: '#ef4444' },
        ];
        const init = loaded.init({ players, timeControlSec: meta.turnTimeSec || 600 });
        setLocalState(init);
        setView(loaded.getView(init, userId));
        setConnMsg('');
        const worker = new Worker(new URL('../workers/botWorker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (ev) => {
          const { move } = ev.data;
          if (!move || !stateRef.current) return;
          const res = loaded.applyMove(stateRef.current, move, 'bot_ai');
          if (res.ok) {
            setLocalState(res.state);
            setView(loaded.getView(res.state, userId));
            soundManager.play(res.soundEvent);
            haptic(res.haptic);
          }
        };
        workerRef.current = worker;
        return;
      }

      // Online Colyseus mode
      try {
        const room = await mpClient.joinOrCreate({
          gameId,
          mode: mode === 'quick' ? 'quick' : roomCode ? 'private_join' : 'private_create',
          roomCode,
          initData,
          guestName: userName,
        });
        room.onMessage('joined', (d: any) => {
          setActiveRoomCode(d.roomCode);
          setConnMsg(`Xona: ${d.roomCode} — raqib kutilmoqda...`);
        });
        room.onMessage('state', (d: any) => {
          setConnMsg('');
          setView(d.view);
          soundManager.play(d.soundEvent);
        });
        room.onMessage('move_error', (d: any) => showToast(d.error || 'Notoʻgʻri yurish'));
        room.onMessage('emoji', (d: any) => showToast(`Raqib: ${d.emoji}`));
        room.onMessage('player_status', (d: any) => showToast(d.connected ? 'Raqib qaytdi!' : 'Raqib uzildi (60s kutiladi)...'));
        room.onMessage('forced_over', (d: any) => showToast(`Oʻyin tugadi (${d.reason})`));
      } catch (err) {
        setConnMsg(`Server ulanmadi — bot rejimiga oʻting (${err instanceof Error ? err.message : 'network'})`);
      }
    });

    return () => {
      alive = false;
      workerRef.current?.terminate();
      workerRef.current = null;
      if (mode !== 'bot') mpClient.leave();
    };
  }, [gameId, mode, difficulty, roomCode, initData, userId, userName, meta.turnTimeSec]);

  // Fixed tick loop for local Air Hockey vs Bot
  useEffect(() => {
    if (mode !== 'bot' || gameId !== 'airhockey' || !mod) return;
    const id = setInterval(() => {
      const s = stateRef.current;
      if (!s || mod.isOver(s).over) return;
      const bm = mod.botMove(s, difficulty, 'bot_ai');
      const s1 = bm ? mod.applyMove(s, bm, 'bot_ai').state : s;
      const tickRes = mod.applyMove(s1, { type: 'tick', dt: 1 / 30 }, 'server');
      setLocalState(tickRes.state);
      setView(mod.getView(tickRes.state, userId));
      if (tickRes.soundEvent) soundManager.play(tickRes.soundEvent);
    }, 33);
    return () => clearInterval(id);
  }, [mode, gameId, mod, difficulty, userId]);

  const dispatchMove = (move: any) => {
    if (!mod) return;
    // Double-tap guard for non-realtime games
    if (!meta.realtime && Date.now() - lastTapRef.current < 100) return;
    lastTapRef.current = Date.now();

    if (mode !== 'bot') {
      mpClient.sendMove(move);
      return;
    }
    const res = mod.applyMove(stateRef.current, move, userId);
    if (!res.ok) {
      if (res.error) showToast(res.error);
      return;
    }
    setLocalState(res.state);
    setView(mod.getView(res.state, userId));
    soundManager.play(res.soundEvent);
    haptic(res.haptic);

    if (gameId !== 'airhockey' && !mod.isOver(res.state).over) {
      workerRef.current?.postMessage({ reqId: Date.now(), gameId, state: res.state, difficulty, botId: 'bot_ai' });
    }
  };

  const handleRestart = () => {
    if (mode !== 'bot') {
      mpClient.sendRematch();
      showToast('Revansh soʻraldi!');
      return;
    }
    if (!mod) return;
    const init = mod.init({
      players: [
        { id: userId, name: userName, seat: 0, isBot: false, avatarColor: '#3b82f6' },
        { id: 'bot_ai', name: `Bot (${difficulty})`, seat: 1, isBot: true, avatarColor: '#ef4444' },
      ],
      timeControlSec: meta.turnTimeSec || 600,
    });
    setLocalState(init);
    setView(mod.getView(init, userId));
  };

  const status = view?.status;
  const scoreTxt = view?.scores ? (Array.isArray(view.scores) ? `${view.scores[0]} : ${view.scores[1]}` : null) : null;

  return (
    <div className="stage-wrap">
      {toast && <div className="toast-float">{toast}</div>}
      <div className="hud-bar">
        <button className="icon-btn" onClick={onExit} aria-label="Orqaga">←</button>
        <div style={{ flex: 1, textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{meta.icon} {meta.titleUz}</div>
          <div className="muted">
            {scoreTxt ? `Hisob ${scoreTxt}` : mode === 'bot' ? `Bot: ${difficulty}` : activeRoomCode ? `Xona: ${activeRoomCode}` : 'Onlayn'}
          </div>
        </div>
        <button className="icon-btn" onClick={() => setShowArt((x) => !x)} aria-label="Info">🎨</button>
        <button className="icon-btn" onClick={() => setMuted(soundManager.toggleMute())} aria-label="Ovoz">
          {muted ? '🔇' : '🔊'}
        </button>
      </div>

      {showArt && (
        <div className="history-box" style={{ color: '#e5e7eb' }}>
          <b>Vizual uslub:</b> {meta.artDirectionUz}
          {meta.houseRulesNoteUz && <div style={{ color: '#fde68a', marginTop: 4 }}>📜 {meta.houseRulesNoteUz}</div>}
        </div>
      )}

      {connMsg && (
        <div className="history-box" style={{ textAlign: 'center', color: '#fde68a' }}>
          {connMsg}
          {activeRoomCode && mode !== 'bot' && (
            <div style={{ marginTop: 6 }}>
              <button className="btn btn-primary" onClick={() => shareInvite(activeRoomCode, meta.titleUz)}>
                📤 Doʻstni taklif qilish (t.me)
              </button>
            </div>
          )}
        </div>
      )}

      {!view ? (
        <div className="history-box" style={{ textAlign: 'center', padding: 24 }}>Yuklanmoqda...</div>
      ) : meta.renderer === 'phaser-card' ? (
        <PhaserCardRenderer gameId={gameId} view={view} onMove={dispatchMove} />
      ) : meta.renderer === 'phaser-physics2d' ? (
        <Physics2DRenderer gameId={gameId} view={view} onMove={dispatchMove} />
      ) : meta.renderer === 'three-physics3d' ? (
        <Physics3DRenderer gameId={gameId} view={view} onMove={dispatchMove} />
      ) : (
        <PhaserBoardRenderer gameId={gameId} view={view} onMove={dispatchMove} />
      )}

      {Array.isArray(view?.history) && view.history.length > 0 && (
        <div className="history-box">
          Tarix: {view.history.slice(-14).map((h: any) => (typeof h === 'string' ? h : h.label || h.result || '')).join(' · ')}
        </div>
      )}

      <div className="emoji-bar">
        {EMOJI_CHAT_LIST.map((em) => (
          <button
            key={em}
            className="emoji-btn"
            onClick={() => {
              if (mode === 'bot') showToast(`Siz: ${em}`);
              else mpClient.sendEmoji(em);
              haptic('light');
            }}
          >
            {em}
          </button>
        ))}
      </div>

      {status?.over && (
        <div className="modal-backdrop">
          <div className="modal-sheet" style={{ textAlign: 'center' }}>
            <h2 style={{ margin: 0 }}>
              {status.isDraw ? '🤝 Durang!' : status.winnerId === userId ? '🏆 Gʻalaba!' : '😔 Magʻlubiyat'}
            </h2>
            <p className="muted" style={{ margin: 0 }}>Sabab: {status.reason || 'tugadi'}</p>
            <div className="btn-row">
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={handleRestart}>🔄 Qayta oʻynash</button>
              <button className="btn" style={{ flex: 1 }} onClick={onExit}>🏠 Menyu</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
