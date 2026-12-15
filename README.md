# SHADOW PROTOCOL

> *Trust No Signal. Question Every Move.*

A full 3D tactical stealth, social deception, and logic infiltration browser game built with **React**, **TypeScript**, **Three.js**, **Tailwind CSS**, **Clerk Authentication**, and **Neon PostgreSQL**.

## Features

- **10-Mission Single-Player Campaign**: Escalating operations (*First Contact* through *Shadow Protocol*) featuring security patrols, sweeping cameras, cycling laser grids, interactive circuit/cipher terminal puzzles, and deterministic AI social deception NPCs. Works offline via `localStorage` for guest players and persists to Neon PostgreSQL when signed in with Clerk.
- **Modular Deterministic AI FSM**: Security units and researchers transition across `PATROL`, `OBSERVE`, `INVESTIGATE`, `FOLLOW`, `COMPLETE_OBJECTIVE`, `CREATE_DISTRACTION`, and `RETURN_TO_PATROL` across `EASY`, `NORMAL`, and `HARD` difficulties.
- **5 Tactical Gadgets**: Holo Decoy (`1`), Signal Scanner (`2`), Distraction Beacon (`3`), Kinetic Boost (`4`), and Security Bypass (`5`), each with cooldowns and visual/audio feedback.
- **Clerk Authentication & Neon PostgreSQL Persistence**: Guest mode (instant offline campaign), Clerk sign-in and registration, persistent player profiles, achievements, match history, friends & invitations, and paginated leaderboards backed by Neon PostgreSQL serverless queries and verified on the server via `@clerk/backend`.
- **Optional 4–8 Player Multiplayer**:
  - Real-time Express + WebSocket (`server.ts`) room sync during stateful Node hosting with private role isolation (`OPERATIVE` vs `DECOY` never exposed to other players).
- **Responsive Controls & Web Audio**: Desktop keyboard/mouse (`WASD`/Arrows, click-to-move, `E`/`Space` interact, `1–5` gadgets), mobile virtual joystick, and synthesized ambient music & sound effects with independent volume sliders.

## Clerk & Neon Setup

1. Create an application in **Clerk Dashboard** and connect **Neon PostgreSQL** to your Vercel project (which automatically provides `DATABASE_URL` / `POSTGRES_URL`).
2. Configure environment variables locally (`.env`) or in Vercel Project Settings:
   ```env
   VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
   CLERK_SECRET_KEY=sk_test_...
   DATABASE_URL=postgres://...
   ```
3. Never expose `CLERK_SECRET_KEY` or `DATABASE_URL` in client code (`VITE_*`); both are read strictly server-side in `api/*` and `server.ts`.
4. Database tables (`sp_profiles`, `sp_matches`, `sp_friendships`, `sp_rooms`) are automatically initialized on first Neon query with parameterized SQL.
5. When `VITE_CLERK_PUBLISHABLE_KEY` is omitted, the app automatically runs in Guest Mode so the full 10-mission offline campaign remains playable.

## Local Development

```bash
npm install
npm run dev
```

The Express + Vite + WebSocket server runs on `http://localhost:3000`.

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the project in **Vercel** (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. Ensure the **Neon** integration is connected in Vercel (setting `DATABASE_URL` / `POSTGRES_URL`) and add `VITE_CLERK_PUBLISHABLE_KEY` + `CLERK_SECRET_KEY` to Vercel Environment Variables.
4. **Note on WebSockets**: Vercel Serverless Functions handle `/api/health`, `/api/profile`, `/api/profile/mission`, `/api/leaderboard`, `/api/matches`, `/api/matches/finalize`, `/api/friends/*`, and `/api/rooms/*` against Neon PostgreSQL, while persistent WebSocket rooms require a stateful Node host running `server.ts`.
