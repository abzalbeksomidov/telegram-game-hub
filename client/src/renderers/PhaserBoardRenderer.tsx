import React, { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { Chess } from 'chess.js';
import type { GameId } from '@gamehub/shared';
import { makeProceduralTexture } from '../graphics/assetsAndTextures';

interface Props {
  gameId: GameId;
  view: any;
  onMove: (move: any) => void;
}

interface BoardScene {
  draw(): void;
}

const CHESS_GLYPHS: Record<string, string> = {
  wp: '♙', wn: '♘', wb: '♗', wr: '♖', wq: '♕', wk: '♔',
  bp: '♟', bn: '♞', bb: '♝', br: '♜', bq: '♛', bk: '♚',
};

export const PhaserBoardRenderer: React.FC<Props> = ({ gameId, view, onMove }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const viewRef = useRef(view);
  const moveRef = useRef(onMove);
  const [selected, setSelected] = useState<string | null>(null);

  viewRef.current = view;
  moveRef.current = onMove;

  useEffect(() => {
    const parent = mountRef.current;
    if (!parent) return;

    class BoardSceneImpl extends Phaser.Scene {
      selectedSq: string | null = null;
      selectedPos: { r: number; c: number } | null = null;
      selectedPoint: number | null = null;
      gfx!: Phaser.GameObjects.Graphics;
      labelPool: Phaser.GameObjects.Text[] = [];
      size = 360;

      constructor() { super('BoardScene'); }

      preload() {
        const wood = makeProceduralTexture('wood', 256, 256);
        const felt = makeProceduralTexture('felt', 256, 256);
        if (!this.textures.exists('wood_tex')) this.textures.addCanvas('wood_tex', wood);
        if (!this.textures.exists('felt_tex')) this.textures.addCanvas('felt_tex', felt);
      }

      create() {
        this.size = Math.min(this.scale.width, this.scale.height);
        this.gfx = this.add.graphics();
        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.handleTap(p.x, p.y));
        this.draw();
      }

      clearTexts() {
        for (const t of this.labelPool) t.destroy();
        this.labelPool = [];
      }

      putText(x: number, y: number, txt: string, fontSize: number, color = '#fff', bold = true) {
        const t = this.add.text(x, y, txt, {
          fontSize: `${fontSize}px`,
          color,
          fontStyle: bold ? 'bold' : 'normal',
          fontFamily: 'system-ui, sans-serif',
        }).setOrigin(0.5);
        this.labelPool.push(t);
        return t;
      }

      burst(x: number, y: number, color: number) {
        for (let i = 0; i < 8; i++) {
          const ang = (Math.PI * 2 * i) / 8;
          const dot = this.add.circle(x, y, 3, color, 0.9);
          this.tweens.add({
            targets: dot,
            x: x + Math.cos(ang) * 26,
            y: y + Math.sin(ang) * 26,
            alpha: 0,
            duration: 300,
            onComplete: () => dot.destroy(),
          });
        }
      }

      draw() {
        const v = viewRef.current;
        if (!v || !this.gfx) return;
        this.gfx.clear();
        this.clearTexts();
        const S = this.scale.width;
        const H = this.scale.height;
        const g = this.gfx;

        if (gameId === 'chess') {
          const cell = S / 8;
          const chess = new Chess(v.fen);
          const board = chess.board();
          for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
              const light = (r + c) % 2 === 0;
              g.fillStyle(light ? 0xe8d0a9 : 0x8b5a2b, 1);
              g.fillRect(c * cell, r * cell, cell, cell);
              const sq = `${String.fromCharCode(97 + c)}${8 - r}`;
              if (v.lastMove && (v.lastMove.from === sq || v.lastMove.to === sq)) {
                g.fillStyle(0xf59e0b, 0.35);
                g.fillRect(c * cell, r * cell, cell, cell);
              }
              if (this.selectedSq === sq) {
                g.fillStyle(0x22c55e, 0.45);
                g.fillRect(c * cell, r * cell, cell, cell);
              }
              if (this.selectedSq && v.legalMoves?.some((m: any) => m.from === this.selectedSq && m.to === sq)) {
                g.fillStyle(0xfbbf24, 0.85);
                g.fillCircle(c * cell + cell / 2, r * cell + cell / 2, cell * 0.16);
              }
              const piece = board[r][c];
              if (piece) {
                const glyph = CHESS_GLYPHS[`${piece.color}${piece.type}`];
                this.putText(c * cell + cell / 2, r * cell + cell / 2 + 1, glyph, Math.round(cell * 0.68), piece.color === 'w' ? '#fff8eb' : '#111827');
              }
            }
          }
          return;
        }

        if (gameId === 'checkers') {
          const cell = S / 8;
          for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
              g.fillStyle((r + c) % 2 === 0 ? 0xdec099 : 0x5c3821, 1);
              g.fillRect(c * cell, r * cell, cell, cell);
              if (this.selectedPos && this.selectedPos.r === r && this.selectedPos.c === c) {
                g.fillStyle(0x22c55e, 0.45);
                g.fillRect(c * cell, r * cell, cell, cell);
              }
              const targets = (v.legalMoves || []).filter((m: any) => this.selectedPos && m.from.r === this.selectedPos.r && m.from.c === this.selectedPos.c);
              if (targets.some((m: any) => m.to.r === r && m.to.c === c)) {
                g.fillStyle(0xf59e0b, 0.85);
                g.fillCircle(c * cell + cell / 2, r * cell + cell / 2, cell * 0.16);
              }
              const val = v.board[r][c];
              if (val !== 0) {
                g.fillStyle(0x000000, 0.35);
                g.fillCircle(c * cell + cell / 2 + 2, r * cell + cell / 2 + 3, cell * 0.38);
                g.fillStyle(val > 0 ? 0xf8f0dc : 0x1e293b, 1);
                g.fillCircle(c * cell + cell / 2, r * cell + cell / 2, cell * 0.38);
                g.lineStyle(2, val > 0 ? 0x92400e : 0x64748b);
                g.strokeCircle(c * cell + cell / 2, r * cell + cell / 2, cell * 0.3);
                if (Math.abs(val) === 2) {
                  this.putText(c * cell + cell / 2, r * cell + cell / 2, '♛', Math.round(cell * 0.4), '#d4a656');
                }
              }
            }
          }
          return;
        }

        if (gameId === 'reversi') {
          const cell = S / 8;
          g.fillStyle(0x145a43, 1);
          g.fillRect(0, 0, S, S);
          g.lineStyle(1, 0x0b3a2a);
          for (let i = 0; i <= 8; i++) {
            g.moveTo(i * cell, 0); g.lineTo(i * cell, S);
            g.moveTo(0, i * cell); g.lineTo(S, i * cell);
          }
          g.strokePath();
          for (const m of v.legalMoves || []) {
            g.fillStyle(0xfbbf24, 0.45);
            g.fillCircle(m.c * cell + cell / 2, m.r * cell + cell / 2, cell * 0.14);
          }
          for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
              const val = v.board[r][c];
              if (!val) continue;
              g.fillStyle(0x000000, 0.35);
              g.fillCircle(c * cell + cell / 2 + 2, r * cell + cell / 2 + 2, cell * 0.39);
              g.fillStyle(val === 1 ? 0x111827 : 0xf8fafc, 1);
              g.fillCircle(c * cell + cell / 2, r * cell + cell / 2, cell * 0.39);
            }
          }
          return;
        }

        if (gameId === 'gomoku') {
          const n = v.size || 15;
          const pad = 16;
          const step = (S - pad * 2) / (n - 1);
          g.fillStyle(0xdca963, 1);
          g.fillRect(0, 0, S, S);
          g.lineStyle(1, 0x5c3d1a);
          for (let i = 0; i < n; i++) {
            g.moveTo(pad + i * step, pad); g.lineTo(pad + i * step, S - pad);
            g.moveTo(pad, pad + i * step); g.lineTo(S - pad, pad + i * step);
          }
          g.strokePath();
          for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
              const val = v.board[r][c];
              if (!val) continue;
              g.fillStyle(val === 1 ? 0x111827 : 0xf8fafc, 1);
              g.fillCircle(pad + c * step, pad + r * step, step * 0.42);
              if (v.lastMove && v.lastMove.r === r && v.lastMove.c === c) {
                g.fillStyle(0xef4444, 1);
                g.fillCircle(pad + c * step, pad + r * step, 3.5);
              }
            }
          }
          return;
        }

        if (gameId === 'connect4') {
          const cw = S / 7, ch = H / 6;
          g.fillStyle(0x1e40af, 1);
          g.fillRoundedRect(0, 0, S, H, 12);
          for (let r = 0; r < 6; r++) {
            for (let c = 0; c < 7; c++) {
              const val = v.board[r][c];
              g.fillStyle(val === 0 ? 0x0b1117 : val === 1 ? 0xef4444 : 0xfacc15, 1);
              g.fillCircle(c * cw + cw / 2, r * ch + ch / 2, Math.min(cw, ch) * 0.4);
            }
          }
          return;
        }

        if (gameId === 'backgammon') {
          g.fillStyle(0x5a351c, 1);
          g.fillRect(0, 0, S, H);
          const pw = S / 12;
          for (let i = 0; i < 12; i++) {
            // top row: points 12..23
            g.fillStyle(i % 2 === 0 ? 0xd9c2a3 : 0x3b2314, 1);
            g.fillTriangle(i * pw, 0, (i + 1) * pw, 0, i * pw + pw / 2, H * 0.42);
            // bottom row: points 11..0
            g.fillStyle(i % 2 === 0 ? 0x3b2314 : 0xd9c2a3, 1);
            g.fillTriangle(i * pw, H, (i + 1) * pw, H, i * pw + pw / 2, H * 0.58);
          }
          // Draw checkers
          const drawStack = (idx: number, count: number, color: number) => {
            if (count <= 0) return;
            const isTop = idx >= 12;
            const col = isTop ? idx - 12 : 11 - idx;
            const x = col * pw + pw / 2;
            const shown = Math.min(count, 5);
            for (let k = 0; k < shown; k++) {
              const y = isTop ? 18 + k * 20 : H - 18 - k * 20;
              g.fillStyle(color, 1);
              g.fillCircle(x, y, pw * 0.42);
              g.lineStyle(2, this.selectedPoint === idx ? 0x22c55e : 0x111);
              g.strokeCircle(x, y, pw * 0.42);
            }
            if (count > 5) this.putText(x, isTop ? 18 : H - 18, `${count}`, 11, color === 0xffffff ? '#111' : '#fff');
          };
          for (let i = 0; i < 24; i++) {
            const p = v.points[i];
            if (p > 0) drawStack(i, p, 0xf8f0dc);
            else if (p < 0) drawStack(i, -p, 0x1f2937);
          }
          const diceStr = v.remainingDice?.length ? `Zar: ${v.remainingDice.join(' , ')}` : 'ZAR TASHLASH';
          g.fillStyle(0x0b1117, 0.85);
          g.fillRoundedRect(S / 2 - 70, H / 2 - 18, 140, 36, 10);
          this.putText(S / 2, H / 2, diceStr, 13, '#facc15');
          return;
        }

        if (gameId === 'battleship') {
          const cell = S / 10;
          g.fillStyle(0x0c4a6e, 1);
          g.fillRect(0, 0, S, S);
          g.lineStyle(1, 0x38bdf8, 0.35);
          for (let i = 0; i <= 10; i++) {
            g.moveTo(i * cell, 0); g.lineTo(i * cell, S);
            g.moveTo(0, i * cell); g.lineTo(S, i * cell);
          }
          g.strokePath();
          for (let r = 0; r < 10; r++) {
            for (let c = 0; c < 10; c++) {
              const mark = v.myShotsGrid[r][c];
              if (mark === 'miss') { g.fillStyle(0xe2e8f0, 0.7); g.fillCircle(c * cell + cell / 2, r * cell + cell / 2, cell * 0.16); }
              else if (mark === 'hit') { g.fillStyle(0xf97316, 1); g.fillCircle(c * cell + cell / 2, r * cell + cell / 2, cell * 0.3); }
              else if (mark === 'sunk') { g.fillStyle(0xef4444, 1); g.fillRect(c * cell + 3, r * cell + 3, cell - 6, cell - 6); }
            }
          }
          return;
        }

        if (gameId === 'dotsboxes') {
          const n = v.size;
          const pad = 28;
          const step = (S - pad * 2) / n;
          g.fillStyle(0xfefce8, 1);
          g.fillRect(0, 0, S, S);
          // Boxes
          for (let br = 0; br < n; br++) {
            for (let bc = 0; bc < n; bc++) {
              const owner = v.boxes[br][bc];
              if (owner !== -1) {
                g.fillStyle(owner === 0 ? 0x3b82f6 : 0xef4444, 0.35);
                g.fillRect(pad + bc * step + 2, pad + br * step + 2, step - 4, step - 4);
              }
            }
          }
          // Edges
          for (let r = 0; r <= n; r++) {
            for (let c = 0; c < n; c++) {
              const owner = v.hEdges[r][c];
              g.lineStyle(owner === -1 ? 2 : 7, owner === -1 ? 0xd6d3d1 : owner === 0 ? 0x2563eb : 0xdc2626);
              g.lineBetween(pad + c * step, pad + r * step, pad + (c + 1) * step, pad + r * step);
            }
          }
          for (let r = 0; r < n; r++) {
            for (let c = 0; c <= n; c++) {
              const owner = v.vEdges[r][c];
              g.lineStyle(owner === -1 ? 2 : 7, owner === -1 ? 0xd6d3d1 : owner === 0 ? 0x2563eb : 0xdc2626);
              g.lineBetween(pad + c * step, pad + r * step, pad + c * step, pad + (r + 1) * step);
            }
          }
          // Dots
          for (let r = 0; r <= n; r++) {
            for (let c = 0; c <= n; c++) {
              g.fillStyle(0x78350f, 1);
              g.fillCircle(pad + c * step, pad + r * step, 6);
            }
          }
          return;
        }

        if (gameId === 'xo') {
          const cell = S / 3;
          g.fillStyle(0x18181b, 1);
          g.fillRect(0, 0, S, S);
          g.lineStyle(5, 0x52525b);
          for (let i = 1; i < 3; i++) {
            g.lineBetween(i * cell, 16, i * cell, S - 16);
            g.lineBetween(16, i * cell, S - 16, i * cell);
          }
          for (let i = 0; i < 9; i++) {
            const val = v.board[i];
            if (!val) continue;
            const r = Math.floor(i / 3), c = i % 3;
            const cx = c * cell + cell / 2, cy = r * cell + cell / 2;
            const inWin = v.winLine?.includes(i);
            this.putText(cx, cy, val === 1 ? 'X' : 'O', Math.round(cell * 0.56), inWin ? '#facc15' : val === 1 ? '#38bdf8' : '#f472b6');
          }
          return;
        }

        // Domino fallback graphical table inside Phaser
        if (gameId === 'domino') {
          g.fillStyle(0x145a43, 1);
          g.fillRect(0, 0, S, H);
          const chain = v.chain || [];
          this.putText(S / 2, 26, `Bozor: ${v.boneyardCount} | Raqib: ${v.opponentHandCount} tosh`, 13, '#e2e8f0');
          const shown = chain.slice(-10);
          shown.forEach((t: any, idx: number) => {
            const x = 36 + (idx % 5) * 64;
            const y = 76 + Math.floor(idx / 5) * 58;
            g.fillStyle(0xfef3c7, 1);
            g.fillRoundedRect(x - 24, y - 16, 48, 32, 6);
            g.lineStyle(2, 0x78350f);
            g.strokeRoundedRect(x - 24, y - 16, 48, 32, 6);
            this.putText(x, y, `${t.a}|${t.b}`, 15, '#111827');
          });
        }
      }

      handleTap(x: number, y: number) {
        const v = viewRef.current;
        if (!v || v.status?.over) return;
        const S = this.scale.width;
        const H = this.scale.height;

        if (gameId === 'chess') {
          const cell = S / 8;
          const c = Math.floor(x / cell), r = Math.floor(y / cell);
          if (r < 0 || r > 7 || c < 0 || c > 7) return;
          const sq = `${String.fromCharCode(97 + c)}${8 - r}`;
          if (this.selectedSq) {
            const legal = (v.legalMoves || []).find((m: any) => m.from === this.selectedSq && m.to === sq);
            if (legal) {
              moveRef.current({ from: legal.from, to: legal.to, promotion: legal.promotion ? 'q' : undefined });
              this.selectedSq = null; setSelected(null);
              this.burst(x, y, 0xfacc15);
              return;
            }
          }
          const hasStart = (v.legalMoves || []).some((m: any) => m.from === sq);
          this.selectedSq = hasStart ? sq : null;
          setSelected(this.selectedSq);
          this.draw();
          return;
        }

        if (gameId === 'checkers') {
          const cell = S / 8;
          const c = Math.floor(x / cell), r = Math.floor(y / cell);
          if (this.selectedPos) {
            const m = (v.legalMoves || []).find(
              (mv: any) => mv.from.r === this.selectedPos!.r && mv.from.c === this.selectedPos!.c && mv.to.r === r && mv.to.c === c,
            );
            if (m) {
              moveRef.current(m);
              this.selectedPos = null;
              this.burst(x, y, 0xf59e0b);
              return;
            }
          }
          const canStart = (v.legalMoves || []).some((mv: any) => mv.from.r === r && mv.from.c === c);
          this.selectedPos = canStart ? { r, c } : null;
          this.draw();
          return;
        }

        if (gameId === 'reversi') {
          const cell = S / 8;
          moveRef.current({ r: Math.floor(y / cell), c: Math.floor(x / cell) });
          this.burst(x, y, 0x22c55e);
          return;
        }

        if (gameId === 'gomoku') {
          const n = v.size || 15, pad = 16, step = (S - pad * 2) / (n - 1);
          const c = Math.round((x - pad) / step), r = Math.round((y - pad) / step);
          if (r >= 0 && r < n && c >= 0 && c < n) moveRef.current({ r, c });
          return;
        }

        if (gameId === 'connect4') {
          moveRef.current({ col: Math.floor(x / (S / 7)) });
          return;
        }

        if (gameId === 'backgammon') {
          if (!v.remainingDice?.length) {
            moveRef.current({ type: 'roll' });
            return;
          }
          const pw = S / 12;
          const col = Math.floor(x / pw);
          const isTop = y < H / 2;
          const pt = isTop ? col + 12 : 11 - col;
          if (this.selectedPoint !== null) {
            const mv = (v.legalMoves || []).find((m: any) => m.from === this.selectedPoint && m.to === pt);
            if (mv) { moveRef.current(mv); this.selectedPoint = null; return; }
          }
          const barMv = (v.legalMoves || []).find((m: any) => m.from === -1 && m.to === pt);
          if (barMv) { moveRef.current(barMv); return; }
          const offMv = (v.legalMoves || []).find((m: any) => m.from === pt && (m.to === -1 || m.to === 24));
          if (offMv) { moveRef.current(offMv); return; }
          this.selectedPoint = pt;
          this.draw();
          return;
        }

        if (gameId === 'battleship') {
          const cell = S / 10;
          moveRef.current({ r: Math.floor(y / cell), c: Math.floor(x / cell) });
          this.burst(x, y, 0xf97316);
          return;
        }

        if (gameId === 'dotsboxes') {
          const n = v.size, pad = 28, step = (S - pad * 2) / n;
          let best: any = null, bestDist = 28;
          for (let r = 0; r <= n; r++) {
            for (let c = 0; c < n; c++) {
              if (v.hEdges[r][c] !== -1) continue;
              const mx = pad + (c + 0.5) * step, my = pad + r * step;
              const d = Math.hypot(x - mx, y - my);
              if (d < bestDist) { bestDist = d; best = { kind: 'h', r, c }; }
            }
          }
          for (let r = 0; r < n; r++) {
            for (let c = 0; c <= n; c++) {
              if (v.vEdges[r][c] !== -1) continue;
              const mx = pad + c * step, my = pad + (r + 0.5) * step;
              const d = Math.hypot(x - mx, y - my);
              if (d < bestDist) { bestDist = d; best = { kind: 'v', r, c }; }
            }
          }
          if (best) moveRef.current(best);
          return;
        }

        if (gameId === 'xo') {
          const cell = S / 3;
          const idx = Math.floor(y / cell) * 3 + Math.floor(x / cell);
          moveRef.current({ idx });
        }
      }
    }

    const h = gameId === 'connect4' ? 300 : gameId === 'domino' ? 220 : gameId === 'backgammon' ? 300 : 352;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      width: 352,
      height: h,
      parent,
      backgroundColor: '#145a43',
      scene: BoardSceneImpl,
      render: { antialias: true },
    });
    game.events.once('ready', () => {
      sceneRef.current = game.scene.getScene('BoardScene') as unknown as BoardScene;
    });

    const onVis = () => {
      if (document.hidden) game.scene.pause('BoardScene');
      else game.scene.resume('BoardScene');
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      sceneRef.current = null;
      game.destroy(true);
    };
  }, [gameId]);

  useEffect(() => {
    sceneRef.current?.draw();
  }, [view]);

  return (
    <div style={{ width: '100%' }}>
      <div className="canvas-box" ref={mountRef} />
      {gameId === 'domino' && view && (
        <div className="card-hand" style={{ marginTop: 8 }}>
          {(view.myHand || []).map((t: any, i: number) => {
            const leftOk = (view.legalMoves || []).some((m: any) => m.type === 'play' && m.side === 'left' && m.tile.a === t.a && m.tile.b === t.b);
            const rightOk = (view.legalMoves || []).some((m: any) => m.type === 'play' && m.side === 'right' && m.tile.a === t.a && m.tile.b === t.b);
            return (
              <button
                key={i}
                className={`play-card ${leftOk || rightOk ? 'legal' : ''}`}
                style={{ minWidth: 52, minHeight: 68, justifyContent: 'center', alignItems: 'center' }}
                onClick={() => {
                  if (leftOk) onMove({ type: 'play', tile: t, side: 'left' });
                  else if (rightOk) onMove({ type: 'play', tile: t, side: 'right' });
                }}
              >
                {t.a} | {t.b}
              </button>
            );
          })}
          {(view.legalMoves || []).some((m: any) => m.type === 'draw') && (
            <button className="btn btn-primary" onClick={() => onMove({ type: 'draw' })}>+ Tortish</button>
          )}
          {(view.legalMoves || []).some((m: any) => m.type === 'pass') && (
            <button className="btn" onClick={() => onMove({ type: 'pass' })}>Pas</button>
          )}
        </div>
      )}
      {selected && <div className="muted" style={{ textAlign: 'center', marginTop: 4 }}>Tanlangan: {selected}</div>}
    </div>
  );
};
