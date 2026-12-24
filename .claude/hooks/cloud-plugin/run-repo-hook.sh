#!/bin/bash
# Los hilos de un proyecto en la nube no corren los hooks de .claude/settings.json, pero sí
# los de los plugins de la cuenta (https://code.claude.com/docs/en/claude-projects).
# Este lanzador no copia reglas: busca el clon de Jaque+ y ejecuta SU protect-files.sh,
# así un cambio de reglas en el repo vale sin volver a subir el plugin.

# En la compu ya corre el hook de .claude/settings.json.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0

# El plugin vale para toda la cuenta: solo actúa si el origin es este repo. Además evita
# ejecutar un protect-files.sh ajeno que venga en otro clon.
is_jaque() {
  [ -e "$1/.git" ] || return 1
  local url
  url="$(git -C "$1" config --get remote.origin.url 2>/dev/null | tr '[:upper:]' '[:lower:]')"
  [[ "$url" =~ [:/]lucasfmujica/chess-dashboard(\.git)?/?$ ]]
}

run() {
  local hook="$1/.claude/hooks/protect-files.sh"
  if [ ! -x "$hook" ]; then
    echo "Bloqueado: falta $hook (las protecciones de Claude Code). Avisale a Lucas." >&2
    exit 2
  fi
  export CLAUDE_PROJECT_DIR="$1"
  exec "$hook"
}

# La sesión puede arrancar dentro del repo o en la carpeta que contiene los clones.
for start in "$PWD" "$CLAUDE_PROJECT_DIR"; do
  [ -n "$start" ] || continue
  dir="$start"
  while :; do
    is_jaque "$dir" && run "$dir"
    [ "$dir" = "/" ] || [ "$dir" = "." ] && break
    dir="$(dirname "$dir")"
  done
  for child in "$start"/*/; do
    is_jaque "${child%/}" && run "${child%/}"
  done
done
exit 0
