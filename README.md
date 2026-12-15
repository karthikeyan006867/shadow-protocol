# SHADOW PROTOCOL

> *Trust No Signal. Question Every Move.*

A tactical stealth, social deception, and logic infiltration browser game built with **React**, **TypeScript**, **Phaser 3**, **Tailwind CSS**, and **Firebase**.

## Features

- **10-Mission Single-Player Campaign**: Escalating operations (*First Contact* through *Shadow Protocol*) featuring security patrols, sweeping cameras, cycling laser grids, interactive circuit/cipher terminal puzzles, and AI social deception NPCs. Works offline via `localStorage` for guest players and syncs to Firestore when authenticated.
- **Modular Deterministic AI FSM**: Security units and researchers transition across `PATROL`, `OBSERVE`, `INVESTIGATE`, `FOLLOW`, `COMPLETE_OBJECTIVE`, `CREATE_DISTRACTION`, and `RETURN_TO_PATROL` across `EASY`, `NORMAL`, and `HARD` difficulties.
- **5 Tactical Gadgets**: Holo Decoy (`1`), Signal Scanner (`2`), Distraction Beacon (`3`), Kinetic Boost (`4`), and Security Bypass (`5`), each with cooldowns and visual/audio feedback.
- **Firebase Authentication & Persistence**: Guest mode, Google Sign-In, Email/Password registration & login, password reset, player profiles, achievements, match history, friends & invitations, and paginated leaderboards.
- **Optional 4–8 Player Multiplayer**:
  - Real-time Express + WebSocket (`server.ts`) room sync during Node/AI Studio hosting.
  - Serverless phase-based Firestore sync fallback (`FirestoreMultiplayerTransport`) for static Vercel deployments.
  - Strict private role isolation (`rooms/{roomId}/privateRoles/{uid}`) so hidden `OPERATIVE` / `DECOY` roles are never exposed to other players.
- **Responsive Controls & Web Audio**: Desktop keyboard/mouse (`WASD`/Arrows, click-to-move, `E`/`Space` interact, `1–5` gadgets), mobile virtual joystick, and synthesized ambient music & sound effects with independent volume sliders.

## Local Development

```bash
npm install
npm run dev
```

The Express + Vite + WebSocket server runs on `http://localhost:3000`.

## Firebase Setup & Security Rules

1. Ensure Google Sign-In and Email/Password providers are enabled in **Firebase Console → Authentication → Sign-in method**.
2. Deploy Firestore rules (`firestore.rules`), Realtime Database rules (`firebase/database.rules.json`), and composite indexes (`firebase/firestore.indexes.json`) via Firebase CLI:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,database
   ```

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the project in **Vercel** (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. Set `FIREBASE_PROJECT_ID` in Vercel Project Environment Variables.
4. **Important Note on WebSockets**: Vercel Serverless Functions do not support persistent WebSocket servers. On Vercel, `SHADOW PROTOCOL` automatically detects `/api/health` (`websocket: false`) and uses the phase-based **Firestore Multiplayer Transport** alongside Vercel Serverless validation (`/api/matches/finalize`). If you want persistent WebSocket rooms in production, host `server.ts` (or a dedicated Colyseus/WebSocket service) on a stateful Node host such as Cloud Run, Railway, or Fly.io.
