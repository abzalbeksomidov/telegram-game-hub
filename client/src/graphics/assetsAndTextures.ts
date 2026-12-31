export interface LicensedAsset {
  name: string;
  source: 'Kenney.nl' | 'Poly Haven' | 'ambientCG' | 'Stockfish WASM' | 'chess.js';
  license: string;
  url: string;
  usage: string;
}

export const LICENSED_ASSETS: LicensedAsset[] = [
  { name: 'Boardgame & Casino Pack (SFX/Sprites)', source: 'Kenney.nl', license: 'CC0 1.0 Public Domain', url: 'https://kenney.nl/assets/boardgame-pack', usage: 'Karta va stol tovushlari/sprite' },
  { name: 'Impact & UI Audio', source: 'Kenney.nl', license: 'CC0 1.0 Public Domain', url: 'https://kenney.nl/assets/impact-sounds', usage: 'Zarba, toʻqnashuv, UI bosish' },
  { name: 'Walnut / Oak Wood PBR', source: 'ambientCG', license: 'CC0 1.0 Public Domain', url: 'https://ambientcg.com/list?category=Wood', usage: 'Shaxmat, shashka, nardi, bouling yogʻochi' },
  { name: 'Green Felt / Fabric PBR', source: 'Poly Haven', license: 'CC0 1.0 Public Domain', url: 'https://polyhaven.com/textures/fabric', usage: 'Bilyard, reversi, karta stoli movuti' },
  { name: 'Brown Stitched Leather', source: 'ambientCG', license: 'CC0 1.0 Public Domain', url: 'https://ambientcg.com/list?category=Leather', usage: 'Nardi va kazino bort charm hoshiyasi' },
  { name: 'Stockfish WASM Engine', source: 'Stockfish WASM', license: 'GPL-3.0 (alohida worker)', url: 'https://github.com/nmrugg/stockfish.js', usage: 'Shaxmat AI (ixtiyoriy /public/stockfish/)' },
  { name: 'chess.js Rule Engine', source: 'chess.js', license: 'BSD-2-Clause', url: 'https://github.com/jhlywa/chess.js', usage: 'Shaxmat yurish qoidalari' },
];

/** Generates realistic procedural wood/felt/leather canvas textures at runtime with zero CDN delay */
export function makeProceduralTexture(kind: 'wood' | 'felt' | 'leather' | 'turf', w = 256, h = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  if (kind === 'wood') {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#6e4728');
    grad.addColorStop(0.5, '#8a5a33');
    grad.addColorStop(1, '#5e3b1f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 65; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(35,18,6,0.16)' : 'rgba(220,170,110,0.08)';
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      const y = (i / 65) * h;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + Math.sin(i) * 8, w * 0.7, y - Math.cos(i) * 6, w, y);
      ctx.stroke();
    }
  } else if (kind === 'felt') {
    ctx.fillStyle = '#155e46';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4500; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (kind === 'leather') {
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,210,170,0.04)' : 'rgba(0,0,0,0.14)';
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#1d6b38';
    ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) {
      if (r % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(0, (r * h) / 8, w, h / 8);
      }
    }
  }
  return c;
}
