# Seguridad de Jaque+

Qué se protege, de quién y qué riesgos se aceptan. Sirve para no ser ni descuidado ni más conservador de lo necesario. Las reglas de trabajo están en `CLAUDE.md`; las variables, en `README.md`. Revisado contra el código el 24/12/2026.

## Qué se protege

1. **Los secretos del servidor.** Con `DATABASE_URL` se lee y se borra todo; con `API_SECRET` se entra a la app.
2. **Datos de terceros:** rivales, preparación y transcripciones de clases. No son de Lucas para publicarlos.
3. **Los datos de Lucas:** partidas, errores, notas y plan. Perderlos duele más que mostrarlos.
4. **El gasto** en APIs de modelos.

## De quién

| Amenaza | Defensa |
| --- | --- |
| Bots y curiosos que encuentran la URL | Toda ruta de `api/` exige sesión |
| Alguien que prueba códigos o contraseñas | Código de 8 caracteres que vence en 10 minutos, límite de intentos y comparación en tiempo constante |
| Un secreto que se filtra en el bundle o en git | `assert:no-client-secret` en cada build y `.env` fuera de git |
| Un agente que escribe en la base o imprime un secreto | Reglas de `CLAUDE.md`, `permissions.deny` y el hook de `.claude/hooks/` |

Fuera de alcance: un atacante con acceso a la compu de Lucas, a su mail o a sus cuentas de Vercel, Neon o GitHub. La protección ahí es el segundo factor de cada cuenta.

## Cómo se entra

- **Un solo usuario.** `LOGIN_EMAIL` es la única dirección que recibe el código, por Resend. Con otra dirección, la app responde igual y no manda nada.
- **El código** sirve solo en el navegador que lo pidió: hace falta también la cookie firmada `chess_login`. No se guarda en ningún lado.
- **La sesión** es la cookie `chess_session` (`HttpOnly`, `Secure`, `SameSite=Strict`, 7 días), firmada con `API_SECRET`.
- **`API_SECRET` también funciona como contraseña** para los scripts, y en la pantalla de login si faltan `LOGIN_EMAIL` o `RESEND_API_KEY`.
- **`/api/cron`** no usa sesión: exige `CRON_SECRET`.
- **Falla cerrado:** sin `API_SECRET` o `CRON_SECRET` de al menos 32 caracteres, nadie entra.

Código: `api/_auth.ts`, `api/_sessionAuth.ts`, `api/_emailLogin.ts`, `api/_loginRateLimit.ts`.

## Qué sale de la app

| Destino | Qué recibe | Desde |
| --- | --- | --- |
| Lichess | Usuario; posiciones que se consultan en el explorador | Navegador y servidor |
| Chess.com | Usuario | Navegador |
| chess-results.com, FIDE | La página de torneo o el perfil que se consulta | Servidor |
| Resend | El mail de Lucas y el código | Servidor |
| Fathom | Pedido de las clases (devuelve las transcripciones) | Cron |
| Anthropic | Transcripciones de clases (cron); preguntas, posiciones, mediciones y conceptos del chat de diagnóstico | Servidor |
| xAI | Lo mismo del chat, solo si no hay `ANTHROPIC_API_KEY` | Servidor |

Stockfish corre en el navegador: analizar una partida no manda nada afuera. Los scripts locales de `scripts/` que explican posiciones o leen libros también pueden usar Anthropic o xAI.

## Qué es público

El bundle se descarga sin sesión. Todo lo que esté en `src/` o `public/` hay que tratarlo como publicado: por eso las posiciones de Conversión viajan sin nombres ni links, y el build corre `assert:conversion-privacy` y `assert:no-third-party-names`.

## Riesgos aceptados

- **El límite de intentos vive en memoria,** por instancia del servidor. Frena, no garantiza. Lo compensa el largo del código.
- **Una sesión no se puede cerrar de a una.** Para echar a todos se rota `API_SECRET`.
- **La API no valida a fondo lo que recibe.** Las consultas van parametrizadas, así que no hay inyección, pero un pedido mal armado puede guardar una fila sin sentido.
- **La CSP está en modo `Report-Only`:** avisa, no bloquea.
- **El hook de Claude Code no es un sandbox.** En los hilos de la nube solo corre con el plugin `jaque-guardrails` activado en la cuenta (`.claude/hooks/README.md`), y `permissions.deny` no se aplica. Sin el plugin quedan las reglas escritas.

Estos riesgos valen mientras haya un solo usuario. Si alguna vez entra otra persona, se revisan todos.

## Si algo se filtra

1. Rotar el secreto en el proveedor y en Vercel, y redeployar. Lo hace Lucas o pide que se haga.
2. Si fue `API_SECRET`, la rotación cierra todas las sesiones.
3. Si quedó en git, rotarlo igual: borrar el commit no alcanza.
4. Borrar los deploys viejos de Vercel que tengan el valor anterior.
