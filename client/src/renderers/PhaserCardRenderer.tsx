import React from 'react';
import type { GameId } from '@gamehub/shared';

interface Props {
  gameId: GameId;
  view: any;
  onMove: (move: any) => void;
}

const RANK_LABELS: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const fmtCard = (c: { rank: number; suit: string }) => `${RANK_LABELS[c.rank] ?? c.rank}${c.suit}`;
const isRed = (suit: string) => suit === '♥' || suit === '♦';

export const PhaserCardRenderer: React.FC<Props> = ({ gameId, view, onMove }) => {
  if (!view) return null;

  if (gameId === 'twentyone') {
    const myTurn = view.mySeat === view.turn && !view.status?.over;
    return (
      <div
        className="canvas-box"
        style={{
          flexDirection: 'column',
          padding: 16,
          gap: 14,
          background: 'radial-gradient(circle, #197053 0%, #0d3e2e 100%)',
          border: '6px solid #4a2d1b',
        }}
      >
        <div className="muted" style={{ color: '#e2e8f0' }}>
          Raqib kartalari ({view.opponentCardCount}) {view.opponentScore !== null ? `— Ochko: ${view.opponentScore}` : ''}
        </div>
        <div className="card-hand" style={{ justifyContent: 'center' }}>
          {view.opponentRevealedHand
            ? view.opponentRevealedHand.map((c: any) => (
                <div key={c.id} className={`play-card ${isRed(c.suit) ? 'red' : ''}`}>
                  <span>{fmtCard(c)}</span>
                  <span style={{ alignSelf: 'flex-end' }}>{c.suit}</span>
                </div>
              ))
            : Array.from({ length: view.opponentCardCount || 0 }).map((_, i) => <div key={i} className="play-card back" />)}
        </div>

        <div style={{ fontSize: 13, color: '#fde68a' }}>
          Koloda: {view.deckCount} karta | Rejim: {view.variant === 'ochko36' ? '36 Ochko' : '52 Blackjack'} (pulsiz)
        </div>

        <div className="muted" style={{ color: '#fff', fontWeight: 700 }}>Sizning ochkongiz: {view.myScore}</div>
        <div className="card-hand" style={{ justifyContent: 'center' }}>
          {(view.myHand || []).map((c: any) => (
            <div key={c.id} className={`play-card ${isRed(c.suit) ? 'red' : ''}`}>
              <span>{fmtCard(c)}</span>
              <span style={{ alignSelf: 'flex-end' }}>{c.suit}</span>
            </div>
          ))}
        </div>

        {myTurn && (
          <div className="btn-row" style={{ width: '100%' }}>
            <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => onMove({ type: 'hit' })}>+ Karta olish</button>
            <button className="btn" style={{ flex: 1 }} onClick={() => onMove({ type: 'stand' })}>✋ Stop</button>
          </div>
        )}
      </div>
    );
  }

  // DURAK
  const legal: any[] = view.legalMoves || [];
  const canBito = legal.some((m) => m.type === 'bito');
  const canTake = legal.some((m) => m.type === 'take');

  return (
    <div
      className="canvas-box"
      style={{
        flexDirection: 'column',
        padding: 12,
        gap: 10,
        background: 'radial-gradient(circle, #197053 0%, #0d3e2e 100%)',
        border: '6px solid #4a2d1b',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 12 }}>
        <span>Raqib: {view.opponentCardCount} karta</span>
        <span>Koʻzir: <b style={{ color: isRed(view.trumpSuit) ? '#fca5a5' : '#fff' }}>{view.trumpSuit} {view.trumpCard ? fmtCard(view.trumpCard) : ''}</b></span>
        <span>Koloda: {view.deckCount}</span>
      </div>

      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center', minHeight: 36 }}>
        {Array.from({ length: view.opponentCardCount || 0 }).map((_, i) => (
          <div key={i} className="play-card back" style={{ minWidth: 28, minHeight: 42 }} />
        ))}
      </div>

      {/* Table pairs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', minHeight: 90, alignItems: 'center' }}>
        {(view.table || []).map((p: any, i: number) => (
          <div key={i} style={{ display: 'flex', gap: 2, alignItems: 'center', background: 'rgba(0,0,0,0.2)', padding: 4, borderRadius: 10 }}>
            <div className={`play-card ${isRed(p.attack.suit) ? 'red' : ''}`} style={{ minWidth: 46, minHeight: 68 }}>
              <span>{fmtCard(p.attack)}</span>
            </div>
            {p.defense && (
              <div className={`play-card ${isRed(p.defense.suit) ? 'red' : ''}`} style={{ minWidth: 46, minHeight: 68, marginLeft: -16, transform: 'rotate(8deg)' }}>
                <span>{fmtCard(p.defense)}</span>
              </div>
            )}
          </div>
        ))}
        {(!view.table || view.table.length === 0) && <span className="muted" style={{ color: '#bbf7d0' }}>Stol boʻsh — yurish qiling</span>}
      </div>

      <div className="btn-row" style={{ width: '100%', justifyContent: 'center' }}>
        {canBito && <button className="btn btn-primary" onClick={() => onMove({ type: 'bito' })}>✅ Bito</button>}
        {canTake && <button className="btn" style={{ background: '#7f1d1d' }} onClick={() => onMove({ type: 'take' })}>📥 Olish (Take)</button>}
      </div>

      <div className="card-hand" style={{ width: '100%', justifyContent: 'flex-start' }}>
        {(view.myHand || []).map((c: any) => {
          const mv = legal.find((m) => m.cardId === c.id);
          return (
            <button
              key={c.id}
              className={`play-card ${isRed(c.suit) ? 'red' : ''} ${mv ? 'legal' : ''}`}
              disabled={!mv}
              onClick={() => mv && onMove(mv)}
            >
              <span>{fmtCard(c)}</span>
              <span style={{ alignSelf: 'flex-end', fontSize: 16 }}>{c.suit}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
