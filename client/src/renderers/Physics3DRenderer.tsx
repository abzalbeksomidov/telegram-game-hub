import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { GameId } from '@gamehub/shared';
import { makeProceduralTexture } from '../graphics/assetsAndTextures';

interface Props {
  gameId: GameId;
  view: any;
  onMove: (move: any) => void;
}

export const Physics3DRenderer: React.FC<Props> = ({ gameId, view, onMove }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{ x0: number; y0: number; t0: number; xm: number } | null>(null);
  const animBallRef = useRef<THREE.Mesh | null>(null);
  const trajRef = useRef<Array<{ x: number; y: number; z: number }>>([]);
  const trajIdxRef = useRef(0);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const width = 340, height = 380;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(gameId === 'penalty' || gameId === 'minigolf' ? '#0f2d22' : '#121821');

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    camera.position.set(0, 3.6, 8.2);
    camera.lookAt(0, 1.0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);

    const amb = new THREE.AmbientLight(0xffffff, 0.65);
    scene.add(amb);
    const sun = new THREE.DirectionalLight(0xfff5dc, 1.25);
    sun.position.set(6, 12, 7);
    sun.castShadow = true;
    scene.add(sun);

    const groundTex = new THREE.CanvasTexture(
      makeProceduralTexture(gameId === 'bowling' ? 'wood' : gameId === 'pingpong' ? 'felt' : 'turf', 256, 256),
    );
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 24),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.72 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Game-specific 3D stage props
    let ballGeo: THREE.BufferGeometry = new THREE.SphereGeometry(0.28, 24, 24);
    let ballColor = 0xffffff;
    if (gameId === 'penalty') {
      const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 0.16), postMat);
      crossbar.position.set(0, 2.4, -2.5);
      const lp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 0.16), postMat); lp.position.set(-3.4, 1.2, -2.5);
      const rp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 0.16), postMat); rp.position.set(3.4, 1.2, -2.5);
      const net = new THREE.Mesh(new THREE.PlaneGeometry(6.7, 2.4), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.3 }));
      net.position.set(0, 1.2, -3.1);
      scene.add(crossbar, lp, rp, net);
    } else if (gameId === 'basketball') {
      ballColor = 0xea580c; ballGeo = new THREE.SphereGeometry(0.32, 24, 24);
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 0.1), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.8 }));
      board.position.set(0, 3.2, -2.8);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 12, 24), new THREE.MeshStandardMaterial({ color: 0xf97316 }));
      rim.rotation.x = Math.PI / 2; rim.position.set(0, 2.75, -2.2);
      scene.add(board, rim);
    } else if (gameId === 'bowling') {
      ballColor = 0x1e293b; ballGeo = new THREE.SphereGeometry(0.34, 24, 24);
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col <= row; col++) {
          const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.85, 12), new THREE.MeshStandardMaterial({ color: 0xfefce8 }));
          pin.position.set((col - row / 2) * 0.55, 0.42, -3.2 - row * 0.48);
          pin.castShadow = true;
          scene.add(pin);
        }
      }
    } else if (gameId === 'darts') {
      const dartboard = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.15, 36), new THREE.MeshStandardMaterial({ color: 0x1c1917 }));
      dartboard.rotation.x = Math.PI / 2; dartboard.position.set(0, 2.2, -2.0);
      const redRing = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 10, 36), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
      redRing.position.set(0, 2.2, -1.9);
      const bull = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 24), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
      bull.rotation.x = Math.PI / 2; bull.position.set(0, 2.2, -1.9);
      scene.add(dartboard, redRing, bull);
      ballGeo = new THREE.ConeGeometry(0.12, 0.6, 8);
      ballColor = 0xfacc15;
    } else if (gameId === 'pingpong') {
      const table = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 5.2), new THREE.MeshStandardMaterial({ color: 0x1d4ed8 }));
      table.position.set(0, 0.7, -0.5); table.receiveShadow = true;
      const net = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.28, 0.04), new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.75 }));
      net.position.set(0, 0.92, -0.5);
      scene.add(table, net);
      ballGeo = new THREE.SphereGeometry(0.14, 16, 16);
      ballColor = 0xf8fafc;
    } else {
      // Mini golf
      const flag = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.0), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      flag.position.set(0, 1.0, -3.5);
      const cup = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), new THREE.MeshBasicMaterial({ color: 0x05080c }));
      cup.rotation.x = -Math.PI / 2; cup.position.set(0, 0.02, -3.5);
      scene.add(flag, cup);
      ballGeo = new THREE.SphereGeometry(0.18, 16, 16);
    }

    const ball = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ color: ballColor, roughness: 0.35 }));
    ball.position.set(0, gameId === 'pingpong' ? 1.0 : 0.35, 3.6);
    ball.castShadow = true;
    scene.add(ball);
    animBallRef.current = ball;

    // Soft contact shadow blob
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.35, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }),
    );
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03;
    scene.add(shadow);

    let raf = 0;
    let paused = false;
    const onVis = () => { paused = document.hidden; };
    document.addEventListener('visibilitychange', onVis);

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (paused) return;
      const tr = trajRef.current;
      if (tr.length > 0 && trajIdxRef.current < tr.length) {
        const pt = tr[trajIdxRef.current++];
        ball.position.set(pt.x * 0.75, Math.max(0.25, pt.y), pt.z * 0.35 - 1.5);
      } else {
        ball.rotation.y += 0.015;
      }
      shadow.position.set(ball.position.x, 0.03, ball.position.z);
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      renderer.dispose();
      ballGeo.dispose();
      groundTex.dispose();
      if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement);
    };
  }, [gameId]);

  // Play trajectory when new shot lands in state
  useEffect(() => {
    const tr = view?.lastShot?.traj || view?.lastShot?.trajectory;
    if (Array.isArray(tr) && tr.length > 0) {
      trajRef.current = tr;
      trajIdxRef.current = 0;
    }
  }, [view]);

  const handleRelease = (dx: number, dy: number, curve: number, dtMs: number) => {
    const power = Math.max(0.45, Math.min(1, Math.hypot(dx, dy) / Math.max(90, dtMs * 0.55)));
    const aimX = Math.max(-1, Math.min(1, dx / 130));
    const spin = Math.max(-1, Math.min(1, curve / 90));

    if (gameId === 'penalty') {
      if (viewRef.current?.awaitingKeeper) onMove({ type: 'dive', diveX: aimX, diveY: 0.55 });
      else onMove({ type: 'kick', aimX, aimY: Math.max(0.1, Math.min(0.95, -dy / 220)), power, spin });
    } else if (gameId === 'pingpong') {
      onMove({ type: 'strike', aimX, power, spin });
    } else if (gameId === 'minigolf') {
      onMove({ type: 'putt', angle: Math.atan2(dy, dx), power });
    } else if (gameId === 'bowling') {
      onMove({ type: 'bowl', laneX: aimX * 0.4, aimX, spin, power });
    } else if (gameId === 'basketball') {
      onMove({ type: 'shoot', aimX, power, arc: Math.max(0.4, Math.min(0.95, -dy / 200)) });
    } else if (gameId === 'darts') {
      onMove({ type: 'throw', x: Math.max(-0.98, Math.min(0.98, aimX * 0.85)), y: Math.max(-0.98, Math.min(0.98, -0.5 + (dy + 120) / 220)) });
    }
  };

  return (
    <div className="canvas-box" style={{ flexDirection: 'column', gap: 6, padding: 8, background: '#0b1117' }}>
      <div
        ref={mountRef}
        style={{ width: 340, height: 380, borderRadius: 12, overflow: 'hidden', touchAction: 'none' }}
        onPointerDown={(e) => { swipeRef.current = { x0: e.clientX, y0: e.clientY, xm: e.clientX, t0: performance.now() }; }}
        onPointerMove={(e) => { if (swipeRef.current) swipeRef.current.xm = e.clientX; }}
        onPointerUp={(e) => {
          if (!swipeRef.current) return;
          const s = swipeRef.current; swipeRef.current = null;
          const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
          const curve = s.xm - (s.x0 + e.clientX) / 2;
          handleRelease(dx, dy, curve, performance.now() - s.t0);
        }}
      />
      <div className="muted">
        {gameId === 'penalty' && view?.awaitingKeeper
          ? '🧤 Darvozabon: yonboshga svayp qilib sakrang!'
          : '☝️ Yuqoriga tez/egri svayp qilib zarba bering (kuch + aylanish)'}
      </div>
    </div>
  );
};
