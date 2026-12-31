import React, { useEffect, useRef, useState } from 'react';
import type { GameId } from '@gamehub/shared';

interface Props {
  gameId: GameId;
  view: any;
  onMove: (move: any) => void;
}

const BALL_COLORS: Record<number, string> = {
  0: '#ffffff', 1: '#facc15', 2: '#2563eb', 3: '#dc2626', 4: '#7e22ce',
  5: '#ea580c', 6: '#16a34a', 7: '#991b1b', 8: '#111827',
  9: '#fde047', 10: '#60a5fa', 11: '#f87171', 12: '#c084fc',
  13: '#fb923c', 14: '#4ade80', 15: '#ef4444',
};

export const Physics2DRenderer: React.FC<Props> = ({ gameId, view, onMove }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef<{ x: number; y: number } | null>(null);
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !view) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);

    if (gameId === 'airhockey') {
      // Ice table with neon lines & goal pockets
      ctx.fillStyle = '#0c2233';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(56,189,248,0.4)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(W / 2, H / 2, 46, 0, Math.PI * 2); ctx.stroke();
      // Goals
      ctx.fillStyle = '#ef4444'; ctx.fillRect(W * 0.32, 0, W * 0.36, 8);
      ctx.fillStyle = '#3b82f6'; ctx.fillRect(W * 0.32, H - 8, W * 0.36, 8);
      const sx = W / 100, sy = H / 180;
      // Puck shadow + puck
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.arc(view.puck.x * sx + 3, view.puck.y * sy + 4, view.puck.r * sx, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(view.puck.x * sx, view.puck.y * sy, view.puck.r * sx, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Mallets
      view.mallets.forEach((m: any, i: number) => {
        ctx.fillStyle = i === 0 ? '#3b82f6' : '#ef4444';
        ctx.beginPath(); ctx.arc(m.x * sx, m.y * sy, m.r * sx, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(m.x * sx, m.y * sy, m.r * sx * 0.42, 0, Math.PI * 2); ctx.fill();
      });
      return;
    }

    // Billiards felt table
    ctx.fillStyle = '#0f6a52';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#5c3821';
    ctx.lineWidth = 14;
    ctx.strokeRect(0, 0, W, H);
    const sx = W / 100, sy = H / 190;
    const pockets = [[2,2],[98,2],[1,95],[99,95],[2,188],[98,188]];
    ctx.fillStyle = '#05080c';
    for (const [px, py] of pockets) {
      ctx.beginPath(); ctx.arc(px * sx, py * sy, 14, 0, Math.PI * 2); ctx.fill();
    }
    const cue = view.balls?.find((b: any) => b.id === 0);
    if (cue && aim) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cue.x * sx, cue.y * sy); ctx.lineTo(aim.x, aim.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const b of view.balls || []) {
      if (b.pocketed) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.arc(b.x * sx + 2, b.y * sy + 3, 3.2 * sx, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = BALL_COLORS[b.id] || '#fff';
      ctx.beginPath(); ctx.arc(b.x * sx, b.y * sy, 3.2 * sx, 0, Math.PI * 2); ctx.fill();
      if (b.id > 8) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(b.x * sx, b.y * sy, 2.2 * sx, 0, Math.PI * 2); ctx.stroke();
      }
      if (b.id > 0) {
        ctx.fillStyle = b.id === 8 ? '#fff' : '#111';
        ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(b.id), b.x * sx, b.y * sy);
      }
    }
  }, [gameId, view, aim]);

  const toCanvas = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  };

  return (
    <div className="canvas-box" style={{ flexDirection: 'column', gap: 6, padding: 8, background: '#0b1117' }}>
      <canvas
        ref={canvasRef}
        width={320}
        height={gameId === 'airhockey' ? 460 : 480}
        style={{ width: '100%', maxWidth: 340, borderRadius: 12, touchAction: 'none' }}
        onPointerDown={(e) => {
          const p = toCanvas(e);
          if (gameId === 'airhockey') {
            onMove({ type: 'target', x: (p.x / 320) * 100, y: (p.y / 460) * 180 });
          } else {
            draggingRef.current = p;
            setAim(p);
          }
        }}
        onPointerMove={(e) => {
          const p = toCanvas(e);
          if (gameId === 'airhockey' && e.buttons > 0) {
            onMove({ type: 'target', x: (p.x / 320) * 100, y: (p.y / 460) * 180 });
          } else if (gameId === 'billiards' && draggingRef.current) {
            setAim(p);
          }
        }}
        onPointerUp={(e) => {
          if (gameId === 'billiards' && draggingRef.current && view) {
            const p = toCanvas(e);
            const cue = view.balls?.find((b: any) => b.id === 0);
            if (cue) {
              const cx = (cue.x / 100) * 320, cy = (cue.y / 190) * 480;
              const angle = Math.atan2(p.y - cy, p.x - cx);
              const power = Math.min(1, Math.max(0.25, Math.hypot(p.x - cx, p.y - cy) / 220));
              onMove({ type: 'shot', angle, power });
            }
            draggingRef.current = null; setAim(null);
          }
        }}
      />
      <div className="muted">
        {gameId === 'airhockey' ? 'Barmogʻingiz bilan bitani pastki yarimda suring!' : 'Oq sharchadan yoʻnalishni tortib qoʻyib yuboring!'}
      </div>
    </div>
  );
};
