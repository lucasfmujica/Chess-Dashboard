# Jaque+ (Chess-Dashboard)

Sistema personal de rendimiento y entrenamiento de ajedrez de Lucas, para partidas clásicas OTB. **Un solo usuario por diseño.** Importa partidas (Lichess, PGN, carga manual), las analiza con Stockfish en el navegador, saca ejercicios de sus propios errores y arma la cola de entrenamiento del día. "Jaque+" es el nombre que usa Lucas; en el repo y en Vercel se llama Chess-Dashboard. Más contexto en `README.md`; modelo de amenazas en `docs/SECURITY.md`.

## Stack

React 19 + Vite 8 + TypeScript (strict), Tailwind con tokens (`src/components/ui/`), Context + hooks (`src/context`, `src/hooks`). Funciones serverless de Vercel en `api/` sobre Neon Postgres (`@neondatabase/serverless`). Stockfish 19 WASM en el navegador. Vitest + Testing Library, Playwright + axe-core, Storybook. Tests en Python (`scripts/test_*.py`).

Hobby de Vercel: hay tope de funciones. `api/prep.ts` agrupa varios recursos con `?resource=` por eso; un archivo nuevo en `api/` cuenta contra el tope, así que no se crea uno sin motivo (los `_*.ts` son helpers, no rutas).

## Comandos

```bash
npm install            # postinstall baja el motor Stockfish a public/engine (~94MB)
npm run dev            # frontend en :3000
npm run dev:api        # API local en :3001 (usa .env.local y se conecta a Neon: no lo levantes sin que Lucas lo pida)
npm test               # Vitest + tests de Python
npm run typecheck      # app, api/ y scripts de recuperación
npm run lint           # ESLint
npm run build          # vite build + assert:no-client-secret + conversion-privacy + no-third-party-names
npm run test:e2e       # Playwright (CI lo corre)
npm run test:hooks     # tests del hook de .claude/hooks
```

CI (`.github/workflows/ci.yml`) corre tests, build, lint, typecheck, E2E y Storybook en cada PR. Antes de dar algo por terminado, corré la skill `/verify` en esa misma corrida: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` y la prueba en el navegador. Dejá el comando y el resultado. Sin eso, queda "no verificado".

## Reglas duras

- **Neon: nunca leer ni escribir datos directo.** Los datos se leen por la API de la app. Nada de `psql`, de herramientas MCP de Neon (`run_sql`...) ni de scripts de `scripts/` que se conecten a la base (`init-db`, `seed-*`, `backfill-*`, `import-*`, `fix-repertoire-*`, `recover-games-from-manifest`, `extract-concepts-from-study`, `position_diagnostics.py`) sin el OK exacto de Lucas para esa acción, con backup o rama de Neon antes. Los hooks lo bloquean (ver abajo).
- **Migraciones**: un archivo nuevo en `migrations/NNN_nombre.sql` (siguiente número libre; mirá los PR abiertos para no chocar), idempotente (`IF NOT EXISTS`), con un comentario de qué hace y por qué. Se escribe y se revisa en el PR; **no se aplica solo**: aplicarla en producción pide el OK de Lucas, que lo hace él o Atlas fuera de Claude Code. Si el PR depende de una migración sin aplicar, el flujo queda "no verificado".
- **Secretos solo del lado del servidor**: `API_SECRET`, `LICHESS_TOKEN`, `CRON_SECRET`, `FATHOM_API_KEY`, `ANTHROPIC_API_KEY`, `XAI_API_KEY`, `RESEND_API_KEY`, `LOGIN_EMAIL`, `DATABASE_URL`. Nunca con prefijo `VITE_` (viaja en el bundle; `VITE_API_SECRET` se eliminó por eso). `npm run build` corre `assert:no-client-secret`: no lo saltees. Nunca imprimas un valor.
- **Auth de la API**: toda ruta exige sesión (`requireSession` en `api/_auth.ts`; `/api/cron` usa `CRON_SECRET`). No se tocan `api/_auth.ts`, `api/_sessionAuth.ts`, `api/_emailLogin.ts`, `api/_loginRateLimit.ts`, `vercel.json` (headers y cron) ni la configuración del proyecto de Vercel sin pedido explícito de Lucas. Si el preview responde 401 por Vercel Authentication, es lo esperado.
- **Datos de terceros** (rivales, transcripciones de clases): solo para la preparación de Lucas; no se publican ni se copian a fixtures ni a mensajes de commit. El build tiene `assert:conversion-privacy` y `assert:no-third-party-names` por eso.
- **Sync de Lichess y de Chess.com.** Las partidas se deduplican en el servidor por el id de cada sitio. El cron semanal solo trae las de Lichess.

## Specs de Segundo

Los planes y reglas de entrenamiento (`src/constants/trainingProgram.ts`, `src/utils/chapterRules.ts`, `src/constants/conversionQueue.ts`) salen de las especificaciones de Segundo, el agente de ajedrez de Lucas. Las specs llegan por Atlas como brief o archivo; no se modifican. Se implementa lo que dicen y las cifras (fechas, cupos, conteos) se verifican contra la spec. Si hay ambigüedad o falta un dato, se pregunta: no se inventa alcance ni reglas. Cada PR dice qué spec implementa y qué diferencias intencionales tiene.

## Convenciones

- Componentes funcionales, estado en Context y hooks, estilos con los tokens de `src/components/ui/`. Antes de tocar una pantalla, leé `docs/DESIGN.md`.
- Los mappers `api/_*Mapper.ts` son la costura entre filas `snake_case` y tipos de dominio: un cambio de columna toca el mapper y su test.
- Un test por comportamiento nuevo. Si un bug lo pudo atrapar una máquina, el arreglo trae el test.
- Comentarios que explican el porqué.

## Claude Code en este repo

Este archivo pide; `.claude/settings.json` hace cumplir con un hook `PreToolUse` y `permissions.deny`. Los hilos de un proyecto en la nube no cargan ese archivo; ahí el hook corre solo si Lucas tiene activado el plugin `jaque-guardrails` (`.claude/hooks/README.md`). Las prohibiciones valen igual, aunque nada las frene. Para cualquier agente está prohibido:

- escribir o leer `.env` reales (`.env`, `.env.local`...); `.env.example`, `.env.development` y `.env.production` (versionados, solo variables `VITE_` públicas) se pueden usar.
- usar los scripts y herramientas que escriben en Neon (lista arriba), `psql` y `neonctl`.
- imprimir secretos (`cat .env`, `printenv`, `echo $TOKEN`, `vercel env pull`, `vercel pull`, y `grep -r` sobre el directorio entero: usá `rg` o una carpeta concreta).
- editar las protecciones (`.claude/settings.json`, `.claude/settings.local.json`, `.claude/hooks/`).

Sigue abierto: leer archivos, escribir archivos de migración para el PR, tests, builds, git, `gh pr create`. Las herramientas MCP de escritura en Neon se habilitan solo si Lucas lanza `claude` con `CLAUDE_ALLOW_MCP_DB_WRITE=1`; las que exponen secretos o borran el proyecto (`get_connection_string`, `call_api`, `delete_project`...) no se habilitan ni así. Detalle y límites del hook en `.claude/hooks/README.md`.

- Login del plan Max. Siempre `env -u ANTHROPIC_API_KEY -u GEMINI_API_KEY`. No usar `--bare` (salta los hooks y pide una API key).
- Un worktree por tarea, un PR por tema. No compartir el working tree con otra corrida.
- Corridas de Atlas (`claude -p` en la compu del equipo): `--model claude-sonnet-5-5 --effort medium` por defecto; Opus 5.5 con `--effort high` solo para auth, migraciones o una auditoría. Nunca Haiku ni Fable.
- Antes de un cambio grande: `/plan`. Si el contexto se llena y no hace falta la historia, `/clear`.
- `.claude/settings.local.json` es personal y está en `.gitignore`: no se commitea.
- Nada de merge, deploy a producción, migración aplicada ni cambio de variables de entorno sin el OK exacto de Lucas. Claude prueba su propio cambio en el navegador con `/verify`; el QA final lo hace Studio.
