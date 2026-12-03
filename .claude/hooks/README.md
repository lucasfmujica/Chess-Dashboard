# Protecciones de Claude Code en este repo

`.claude/settings.json` registra un hook `PreToolUse` (`protect-files.sh`, que llama a `protect-files.mjs`) y una lista `permissions.deny`. El hook sale con código 2 para bloquear y el motivo le llega a Claude.

## Qué bloquea

- Escribir o leer archivos `.env` reales (`.env`, `.env.local`, `.env.production.local`, `.envrc`...). `.env.example`, `.env.sample` y `.env.template` pasan. `.env.development` y `.env.production` están versionados a propósito (solo variables `VITE_` públicas) y también pasan.
- Aplicar migraciones o escribir en la base: los scripts de `scripts/` que se conectan a Neon (`init-db`, `seed-*`, `backfill-*`, `import-*`, `fix-repertoire-*`, `recover-games-from-manifest`, `extract-concepts-from-study`, `position_diagnostics.py`; se compara el nombre del archivo, así que `cd scripts && node init-db.mjs` y `./scripts/position_diagnostics.py` también), `psql`, `neonctl`, y por MCP de Neon `run_sql`, `run_sql_transaction`, `prepare_database_migration`, `complete_database_migration`, `explain_sql_statement` (`EXPLAIN ANALYZE` ejecuta la sentencia), `call_api`, `restore_snapshot`, `finalize_branch_restore`, `set_default_branch`, `create_credential`, `get_connection_string`, `get_realtime_secret`, `deploy_function` y toda herramienta `delete_*`, `rotate_*`, `reset_*` o `revoke_*`.
- Imprimir secretos: `cat .env`, `printenv`, `env`, `export` y `declare` sin argumentos, `echo $TOKEN` (con comillas simples el `$` no expande y pasa), `vercel env pull`, `vercel pull`.
- `grep -r` / `rg --hidden` sobre el directorio entero (`.`, `./`, sin ruta): leen los `.env` reales. Buscá en una carpeta (`src/`), usá `rg` a secas (no mira archivos ocultos) o sumá `--exclude='.env*'`. `grep -q|-l|-c` sobre un `.env` pasa: solo devuelve estado, nombres o cantidades (lo usa el skill `/verify`).
- Deshacer las protecciones con git: `git checkout|restore|rm|mv|clean|stash|reset` sobre `.claude/settings.json` o `.claude/hooks/`.
- Editar `.claude/settings.json`, `.claude/settings.local.json` y `.claude/hooks/` desde Claude (si no, Claude se saca la protección).
- Editar `.git/` a mano.

Entiende `bash -c "..."`, `eval`, `$(...)`, heredocs que alimentan un shell, rutas absolutas (`/bin/cat`), y wrappers (`env`, `sudo`, `time`, `xargs`, `npx`, `npm exec`, `pnpm dlx`).

## Qué deja pasar

Leer cualquier archivo, crear y editar archivos de migración para revisar en un PR, tests, builds, git, `gh pr create`. Un texto que solo menciona `.env` o `node scripts/init-db.mjs` (un `grep`, un mensaje de commit, un heredoc) no se bloquea: el hook mira el comando que se ejecuta, no cualquier palabra.

## Límites

Un hook de Bash no es un sandbox. No ve lo que pasa dentro de un script (`node script.js` que lee el `.env`), variables armadas a mano ni un binario ofuscado. Por eso hay `permissions.deny` y las reglas del `CLAUDE.md`, y los secretos reales no deberían estar en la compu donde corre Claude más tiempo del necesario.

Las herramientas MCP que escriben en la base quedan bloqueadas salvo que Lucas lance `claude` con `CLAUDE_ALLOW_MCP_DB_WRITE=1`. Ese override **no** habilita las que exponen secretos o borran el proyecto (`get_connection_string`, `call_api`, `get_realtime_secret`, `create_credential`, `rotate_*`, `delete_project`, `delete_postgres_*`, `reset_postgres_role_password`). No hay override para `.env` ni para los comandos de shell: esos los corre Lucas en su terminal (o con `!` dentro de Claude Code).

Otros límites conocidos:

- `node --env-file=.env.local -e 'console.log(process.env.X)'` imprime el secreto: el hook no ve el código inline, solo si nombra un `.env` como texto.
- `grep -q` sobre un `.env` devuelve solo el código de salida; con paciencia eso permite adivinar un valor de a poco. Se acepta a propósito.
- `git checkout <otra-rama>` en el mismo worktree cambia `.claude/` entero: ahí las protecciones son las de esa rama. Por eso: un worktree por tarea.
- El comando del hook sale con 2 si `protect-files.sh` no existe (si no, Claude Code lo toma como error no bloqueante y deja pasar todo).
- `permissions.deny` es más estricto que el hook en dos puntos: `Bash(psql *)` también niega `psql` contra localhost, y `Read(**/.env*)` también niega nombres como `.environment-notes.md`. Se prefirió el lado seguro.

## Probar

```bash
npm run test:hooks   # bash .claude/hooks/protect-files.test.sh
```

Casos permitidos y bloqueados en el mismo archivo. Si agregás un comando nuevo a bloquear, agregá su caso. Hace falta Node; sin Node el hook bloquea todo (falla cerrado).
