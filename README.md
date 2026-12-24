# ♟️ Chess Dashboard

A personal chess performance and training system for classical OTB play. It imports your games (Lichess, PGN, manual entry, tournament crosstables), analyses them with a local Stockfish, mines your own mistakes into drills, and turns all of it into a daily training queue that answers one question: *what do I work on today?*

Single-user by design. Games and training data live in a Postgres database (Neon), served through Vercel serverless functions; the chess engine runs entirely in your browser.

## ✨ What's in it

The sidebar is grouped into four sections.

### Play & Review

- **Overview** — Record, win rate, form, ELO trend, upcoming tournaments, and a "today" strip with the day's training block and any overdue coach homework. Also the place where you import games (Lichess sync, PGN paste, manual entry).
- **Analysis Board** — Full-page board running Stockfish 19 (WASM) locally: eval bar, MultiPV engine lines, eval graph over the whole game, move-by-move accuracy. Analyse a pasted PGN or any imported game; results are cached in the database so a game is only analysed once.
- **Game Library** — Every game with filters, replay, annotations and personal notes.

### Analytics

- **ELO Progress** — Rating curve over time with tournament performance ratings.
- **Performance** — How you score against each opponent-strength bracket, by time of day, and tournament-vs-tournament comparisons.
- **By Color** — Separate White and Black analytics with sortable game lists.
- **Records** — Bests, worsts and personal milestones.
- **Streaks** — Winning, unbeaten and playing streaks, plus monthly consistency.

### Study & Prep

- **Repertoire** — Four views over one shared set of lines:
  - *Mapa* — repertoire coverage by ECO code, with what to study next.
  - *Líneas* — your actual lines, matched against the games you played, so gaps and deviations are visible.
  - *Entrenar* — flashcard drilling of the lines with spaced repetition.
  - *Estudio* — a PGN study reader (chapters, variations, comments).
- **Drills** — Positions from your own games, graded like puzzles:
  - *Cálculo* — the coached exercise: sit on a blunder position from one of your games, write your candidate moves down *before* revealing the answer, then get graded on whether the right move was even a candidate.
  - *Finales* — endgames mined out of your games, played out against the engine rather than just guessed.
- **Concepts & Books** — Concepts to internalise and the books/courses they come from, with an active-item limit so the list stays a working set instead of a wishlist.
- **Opponent Prep** — Scouting targets: an opponent's openings and tendencies, plus a Lichess masters-explorer board for the resulting positions.
- **Tournaments** — Per-event breakdowns, performance ratings, crosstable import, and upcoming events.
- **Geography** — Map of where you've played, with per-city results.

### Progress

- **Goals** — Target ELO and date, projected trajectory, achievements and next milestones.
- **Norm Tracker** — IM/GM/WIM/WGM norm attempts against configurable thresholds.
- **Training Plan** — The training loop itself:
  - *Hoy* — the day's queue (blunders, endgames, repertoire) with quotas from the weekly program. Candidates must be written before the answer unlocks.
  - *Semana* — the weekly program, plan vs. what actually happened.
  - *Tareas* — homework assigned by the coaches, imported automatically (see below).
  - *Registro* — the diagnostic view, headlined by the candidate-miss split: "never occurred to me" vs. "saw it and rejected it" — the number that decides whether to train breadth or depth.

### Data import

- **Lichess sync** — Pull rated games by username, filtered by time control and count, deduplicated server-side by Lichess game id. A one-click *"ponerse al día"* resumes from the last game you already have.
- **Chess.com sync** — Pull games by username, deduplicated server-side by Chess.com game id.
- **PGN import** — Paste PGN from any source; games are matched to you by player name.
- **Manual entry** — For games with no PGN at all (team rapid, unrecorded events).
- **Coach homework** — A weekly Vercel cron reads the chess-lesson transcripts from Fathom and uses Claude to extract the assignments. The coaches assign verbally, with no commitment language, so nothing else catches them — this does.

## 🛠️ Tech stack

| Area | Tools |
| --- | --- |
| Framework | React 19 + Vite 8, TypeScript |
| Styling | TailwindCSS with a token-based design system (`src/components/ui/`); see [`docs/DESIGN.md`](docs/DESIGN.md) |
| Charts | Recharts, d3-geo + world-atlas for the map |
| Chess | chess.js, react-chessboard, `@mliebelt/pgn-parser` |
| Engine | Stockfish 19 (WASM, Lichess build) when the page is cross-origin isolated; falls back to single-threaded Stockfish 18 Lite otherwise. SF19's neural net is a separate ~94MB file that `scripts/copy-engine.mjs` downloads into `public/engine/` at build time |
| Backend | Vercel serverless functions (`api/`) over Neon serverless Postgres |
| AI | Anthropic SDK (`claude`) for the weekly homework extraction |
| State | React Context + custom hooks; `localStorage` only for UI preferences and caches |
| Component docs | Storybook 8 |
| Testing | Vitest + Testing Library (unit), Playwright + axe-core (E2E & a11y) |

## 🚀 Getting started

### Prerequisites

- Node.js 20+ and npm
- A Postgres database (the project uses [Neon](https://neon.tech))

### Install

```bash
git clone https://github.com/lucasfmujica/Chess-Dashboard.git
cd Chess-Dashboard
npm install          # postinstall copies the Stockfish WASM build into public/engine
```

### Configure

```bash
cp .env.example .env.local
```

Then set at least `DATABASE_URL`. Server-only variables (no `VITE_` prefix) never reach the browser bundle:

| Variable | Scope | What it does |
| --- | --- | --- |
| `DATABASE_URL` | server | Neon connection string. Required. |
| `LOGIN_EMAIL` | server | The only address that can log in. The login screen sends it a one-time code (8 characters, 10 minutes, valid only in the browser that asked for it). |
| `RESEND_API_KEY` | server | [Resend](https://resend.com) key that sends that code; "Sending access" is enough. The sender is `onboarding@resend.dev`, which only delivers to the Resend account's own address, so open the account with `LOGIN_EMAIL`. |
| `API_SECRET` | server | Signs the session cookie and the login code (at least 32 characters). `POST /api/auth` sets an `HttpOnly; Secure; SameSite=Strict` cookie (`chess_session`, 7 days, HMAC-SHA256) that every `/api` route requires. It also still works as a password for scripts (`scripts/chat-eval.mts`), and the login screen asks for it only while `LOGIN_EMAIL` or `RESEND_API_KEY` is missing. If it is unset the API fails closed. Rotating it logs everyone out. |
| `LICHESS_TOKEN` | server | Lichess OAuth token for the masters opening explorer (any scope; anonymous access is no longer allowed). |
| `CRON_SECRET` | server | Verifies Vercel's scheduled invocation of `/api/cron` (`Authorization: Bearer`, compared in constant time). `/api/cron` does not use the session cookie. If unset the route answers 401 to everyone. |
| `FATHOM_API_KEY` | server | Fathom REST key for reading lesson transcripts. |
| `ANTHROPIC_API_KEY` | server | Used by the homework extraction and the diagnostic chat. |
| `XAI_API_KEY` | server | Used by the diagnostic chat only when `ANTHROPIC_API_KEY` is not set. |
| `VITE_ENABLE_LICHESS_SYNC` | client | Toggles the Lichess import panel. |
| `VITE_STORAGE_PREFIX` | client | Namespace for `localStorage` keys. |

> **`VITE_API_SECRET` was removed.** It shipped in the client bundle, so it protected nothing. Delete it from `.env*` and from the Vercel project's environment variables, and check the build with `npm run build && npm run assert:no-client-secret`.

> **Migration `013_chat_usage_daily.sql` is pending.** The diagnostic chat caps usage at 40 requests per day using the `chat_usage_daily` table. Until you apply the migration the chat endpoint answers `503`. It is not applied automatically.

### Create the schema

```bash
node --env-file=.env.local scripts/init-db.mjs
```

### Run it

The app needs two processes: Vite for the frontend, and a local stand-in for Vercel's function runtime for `/api/*`.

```bash
npm run dev       # http://localhost:3000
npm run dev:api   # http://localhost:3001, proxied from /api
```

Vite serves with `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` headers so the multi-threaded Stockfish build can use `SharedArrayBuffer`; the same headers are set in `vercel.json` for production.

## 📦 Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Frontend dev server on port 3000 |
| `npm run dev:api` | Local API server on port 3001 |
| `npm run build` | Production build into `build/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | TypeScript check for both the app and `api/` |
| `npm test` | Unit tests (Vitest, single run) |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run test:e2e` | Playwright end-to-end + accessibility tests |
| `npm run test:e2e:ui` | Playwright UI runner |
| `npm run eval:chat` | Measure the position chat against fixed questions (see below) |
| `npm run storybook` | Storybook on port 6006 |

One-off maintenance scripts (all take `node --env-file=.env.local`):

| Script | Purpose |
| --- | --- |
| `scripts/init-db.mjs` | Apply `db/schema.sql` |
| `scripts/seed-team-tournaments.mjs` | Load the team rapid events that have no PGN (idempotent) |
| `scripts/backfill-game-metadata.mts` | Derive `played_date` / `opening_name` for older rows |
| `scripts/gen-openings.mjs` | Regenerate the openings book from the Lichess dataset (needs network) |

### Changing the position chat

The chat in the diagnostics panel answers questions about a position, and every
fact in its answers has to come from a tool (Stockfish, ablation, measured
positional traits, the concept library) rather than from the model's memory. The
prompt that enforces that lives in `api/prep.ts` (`CHAT_SYSTEM`) and the tool
loop in `src/engine/diagnosticChatLoop.ts`.

Reading an answer on screen and deciding it "looks better" is not evidence: the
model is non-deterministic, and a fluent answer can be resting on nothing. So a
change to the prompt or the loop gets measured:

```bash
npm run dev:api                     # in another terminal
npm run eval:chat -- --runs 3       # or: --case planes --verbose
```

It runs fixed questions through the same loop the app uses, with the native
Stockfish (`brew install stockfish`) standing in for the browser's WASM one, and
reports per question: rounds spent, measurements requested vs. actually run vs.
repeated, seconds waiting on the model, how many figures in the answer are *not*
backed by something it measured, and whether it reached the facts the question
needs. Engine time is not comparable to production (native is far faster than
WASM); rounds, measurements and model time are.

To compare against the previous behaviour, keep both halves in step — the loop's
old behaviour is behind `--legacy`, the server's behind `git stash`:

```bash
git stash push api/prep.ts
npm run dev:api                     # restart: handlers are cached per process
npm run eval:chat -- --legacy --runs 3 --save .eval/chat-eval-before.json
git stash pop
npm run dev:api                     # restart again
npm run eval:chat -- --runs 3 --compare .eval/chat-eval-before.json
```

## 📁 Project structure

```
api/                    # Vercel serverless functions
├── games.ts            #   games, plus profile / repertoire / repertoire-lines /
│   …                   #   analyses / annotations / opening-heroes / tournament-locations
├── prep.ts             #   drills, opponent prep, norms, training log, concepts — all
│                       #   multiplexed on ?resource=; one function each would blow
│                       #   the Hobby-plan function limit
├── explorer.ts         #   Lichess masters explorer proxy (keeps the token server-side)
├── cron.ts             #   weekly Fathom → Claude homework import
├── migrate.ts          #   one-time localStorage → Postgres migration
└── _*.ts               #   row→domain mappers and shared handlers (not routes)

db/schema.sql           # Full schema: games, analyses, repertoire lines, drills,
                        # tournaments, training sessions, concepts, homework, norms…

src/
├── components/
│   ├── chess/          # Boards, engine UI, tabs/ (one per sidebar entry), study/
│   ├── charts/         # ELO progression, eval graph, openings, geo map
│   ├── ui/             # Design-system primitives (Card, Button, Badge, Table…)
│   └── modals/         # Promise-based modal system
├── engine/             # Stockfish wrapper, game analysis, blunder & endgame mining
├── context/            # Games, UI, Theme, GameViewer, RepertoireLines
├── hooks/              # useGameStats, useDailyQueue, useLocalEngine, useNormTracker…
├── utils/              # PGN, ELO math, SRS, queue selection, repertoire matching
├── constants/          # ECO names, weekly training program, city directory
└── ChessDashboard.tsx  # Layout, sidebar sections and tab routing

e2e/                    # Playwright specs (app, modals, accessibility)
scripts/                # DB init, seeds, backfills, engine copy
```

## 🔒 Data & privacy

This is a single-user app. Only `LOGIN_EMAIL` can log in, and every `/api` route requires the session cookie (`/api/cron` requires `CRON_SECRET` instead). Your games and training data live in your own Neon database. The client bundle is public, so nothing private goes in it.

Stockfish runs locally in the browser, so analysing a game sends nothing out. The diagnostic chat is the exception: it sends your question, the position and its measurements to Anthropic, or to xAI when only `XAI_API_KEY` is set. The app also calls Lichess, Chess.com, chess-results.com, FIDE and Resend, and the weekly cron sends lesson transcripts from Fathom to Anthropic. The threat model, what each service receives and the accepted risks are in [`docs/SECURITY.md`](docs/SECURITY.md).

## 📄 License

Personal project. All rights reserved.
