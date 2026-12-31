# 🎮 GameHub — Telegram Mini App (20 ta oʻyin platformasi)

Toʻliq TypeScript + Vite + React + Phaser 3 + Three.js + Rapier3D + Matter.js + Colyseus + PostgreSQL + Python (`aiogram 3`) Telegram Mini App oʻyinlar markazi.

## 📁 Papka tuzilishi

```text
gamehub_project/
├── package.json              # Monorepo workspaces (shared, server, client)
├── render.yaml               # Render deploy konfiguratsiyasi (server + bot)
├── bot/
│   ├── main.py               # Python aiogram 3 Telegram bot + /health (UptimeRobot)
│   ├── requirements.txt
│   └── .env.example
├── shared/
│   ├── src/
│   │   ├── types.ts          # Yagona GameModule interfeysi (init, applyMove, getView, isOver, botMove, destroy)
│   │   ├── catalog.ts        # 20 ta oʻyin meta-maʼlumotlari va vizual uslub (art direction)
│   │   ├── utils/rng.ts      # CSPRNG & Fisher-Yates xavfsiz aralashtirish
│   │   ├── index.ts          # Barcha 20 ta oʻyin registri
│   │   └── games/            # Sof TypeScript qoidalari (20 ta alohida modul)
│   └── tests/
│       └── all_games.test.ts # Vitest unit testlar
├── server/
│   └── src/
│       ├── index.ts          # Express + Colyseus server (/health, /api/games, /api/leaderboard, /api/invite)
│       ├── auth/telegramAuth.ts # HMAC-SHA256 "WebAppData" + auth_date tekshiruvi
│       ├── db/schema.sql     # PostgreSQL sxemasi
│       ├── db/pool.ts        # pg Pool + xotira fallback
│       └── rooms/GameRoom.ts # Authoritative multiplayer, 60s reconnect, emoji, rematch, 30/60Hz Air Hockey
└── client/
    ├── index.html            # telegram-web-app.js
    ├── vite.config.ts        # Lazy chunks & manualChunks optimallashtirish
    └── src/
        ├── App.tsx           # 20 ta oʻyin menyusi, kategoriya, qidiruv, doʻst/bot/tezkor match
        ├── styles.css        # Portrait-first, safe-area, >=44px tugmalar
        ├── telegram/webapp.ts# expand, requestFullscreen, disableVerticalSwipes, BackButton, HapticFeedback
        ├── audio/soundManager.ts # Howler.js + Web Audio fallback + mute
        ├── graphics/assetsAndTextures.ts # Yogʻoch/movut/charm/maysa protsessual teksturalari + litsenziyalar
        ├── physics/rapierAdapter.ts # Rapier3D (CCD, Magnus effekti)
        ├── physics/matterAdapter.ts # Matter.js (2D prediction/interpolation)
        ├── workers/botWorker.ts     # Web Worker (UI qotmasligi uchun AI alohida oqimda)
        ├── net/colyseusClient.ts    # Colyseus WebSocket + reconnect token
        ├── games/registry.ts        # Dynamic lazy import() — 20 ta oʻyin
        ├── components/GameStage.tsx # Yagona oʻyin sahnasi boshqaruvchisi
        └── renderers/
            ├── PhaserBoardRenderer.tsx  # 10 ta stol/mantiq oʻyini (Phaser 3)
            ├── PhaserCardRenderer.tsx   # Durak va 21 (kazino movuti va charm hoshiya)
            ├── Physics2DRenderer.tsx    # Air Hockey va Bilyard
            └── Physics3DRenderer.tsx    # Penalti, Stol tennisi, Mini Golf, Bouling, Basketbol, Dart (Three.js)
```

## 🚀 Ishga tushirish buyruqlari

```bash
# 1. Kutubxonalarni oʻrnatish
npm install

# 2. Muhit oʻzgaruvchilarini sozlash (BOT_TOKEN ni hech qachon kodga yozmang!)
cp server/.env.example server/.env
cp client/.env.example client/.env
cp bot/.env.example bot/.env

# 3. Testlarni ishga tushirish (Vitest)
npm test

# 4. TypeScript tekshiruvi va yigʻish (build)
npm run typecheck
npm run build

# 5. Server va Client ishga tushirish (alohida terminallarda)
npm run dev:server
npm run dev:client

# 6. Telegram botni ishga tushirish (Python 3.10+)
cd bot
pip install -r requirements.txt
python main.py
```

## ✅ Sinov (Test) roʻyxati (Checklist)

- [ ] `npm test` — barcha 20 ta oʻyin interfeysi, Shaxmat mat, Rus shashkasi majburiy/orqaga urish va uçar damka, Durak/21/Domino/Dengiz jangi yashirin maʼlumot himoyasi, Bouling 300 ball, Dart T20=60, XO hard bot bloklash testlari oʻtgan.
- [ ] **Android (Chrome/Telegram)** — 60 FPS, tugmalar kamida 44px, pastki safe area toʻgʻri, vertikal svayp yopilmaydi (`disableVerticalSwipes`).
- [ ] **iOS (Safari/Telegram)** — `viewport-fit=cover`, ovoz birinchi teginishda ochiladi, `BackButton` menyuga qaytaradi.
- [ ] **Aloqa uzilishi** — internet oʻchirib yoqilganda 60 soniya ichida `reconnectionToken` orqali qayta ulanadi.
- [ ] **Ilovani yashirish (minimize)** — `visibilitychange` orqali Phaser/Three.js render toʻxtaydi, qaytganda davom etadi.
- [ ] **Ikki marta bosish (double tap)** — client va serverda 90–100 ms debounce himoyasi bor.
- [ ] **Xavfsizlik** — `BOT_TOKEN` faqat server va bot `.env` oʻzgaruvchilarida; raqib kartalari va koloda tartibi client `getView` dan olib tashlangan.

## 📜 Bepul litsenziyali resurslar va litsenziyalar

- **Kenney.nl** (`boardgame-pack`, `impact-sounds`) — CC0 1.0 Public Domain
- **ambientCG** (Walnut/Oak Wood, Stitched Leather PBR) — CC0 1.0 Public Domain
- **Poly Haven** (Green Felt / Fabric PBR) — CC0 1.0 Public Domain
- **chess.js** — BSD-2-Clause
- **Stockfish WASM** (ixtiyoriy `/client/public/stockfish/`) — GPL-3.0 (alohida Web Worker orqali yuklanadi)

## ☁️ Bepul joylash (Netlify + 1 ta Render servisi)

Bu versiya **pul sarflamasdan** ishlash uchun moslashtirilgan:

1. **Netlify (`client/` Mini App — bepul):**
   - GitHub repozitoriyni Netlify'ga ulang (`netlify.toml` avtomatik `shared` -> `client` ni yigʻadi va `client/dist` ni joylaydi).
   - Netlify Environment variables:
     - `VITE_SERVER_URL` = `https://sizning-servisingiz.onrender.com`
     - `VITE_BOT_USERNAME` = `bot_username` (`@` belgisiz)
2. **Render (1 ta bepul Node.js Web Service — Server + Telegram Bot webhook):**
   - `render.yaml` Blueprint orqali ulang (yoki qoʻlda `Build Command`: `npm install --include=dev && npm --workspace=shared run build && npm --workspace=server run build`, `Start Command`: `npm --workspace=server run start`, `Health Check Path`: `/health`).
   - Render Environment variables:
     - `NODE_ENV` = `production`
     - `PORT` = `10000`
     - `BOT_TOKEN` = BotFather tokeni
     - `BOT_USERNAME` = `bot_username` (`@` belgisiz)
     - `MINI_APP_URL` = `https://sizning-saytingiz.netlify.app`
     - `CORS_ORIGIN` = `https://sizning-saytingiz.netlify.app`
     - `DATABASE_URL` = *(ixtiyoriy — boʻsh qoldirilsa ham server xotirada ishlaydi)*
   - Render `RENDER_EXTERNAL_URL` ni oʻzi beradi, server ishga tushganda `/telegram-webhook` ni Telegram'ga avtomatik ulaydi.
3. **UptimeRobot:** `https://sizning-servisingiz.onrender.com/health` manzilini qoʻshing.

> **Eslatma:** `bot/` papkasidagi Python fayllar faqat zaxira (legacy) sifatida qoldirilgan — alohida Render servisida ishga tushirish shart emas.
