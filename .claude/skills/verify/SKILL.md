---
name: verify
description: Verifica un cambio de Jaque+ de punta a punta antes de darlo por terminado, de abrir un PR o cuando Lucas pide "verificá" o "probalo". Corre tests, typecheck, lint y build, y prueba un ejercicio y el tablero en el navegador, en Día y Noche, a 1600 y 390 px.
---

# Verificar un cambio en Jaque+

Un cambio está verificado cuando lo viste funcionar en esta misma corrida. Lo que no pudiste probar se informa como "no verificado", con el motivo.

Nada de esto necesita base de datos ni secretos. No levantes `npm run dev:api` ni leas `.env.local`: se conectan a Neon.

## 1. Preparar (solo si falta)

```bash
npm ci --legacy-peer-deps
python3 -c "import chess, psycopg2" || pip install "chess==1.10.0" psycopg2-binary
```

Si Playwright no encuentra su Chromium y la máquina ya trae otro (las sesiones de Claude Code en la nube):

```bash
export PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium
```

## 2. Chequeos

Son independientes, así que van en paralelo:

```bash
mkdir -p /tmp/verify
for c in "test" "run typecheck" "run lint" "run build"; do
  n=${c##* }; ( npm $c > /tmp/verify/$n.log 2>&1; echo "$n: exit $?" ) &
done; wait
```

- Los cuatro tienen que salir con 0. Los avisos de lint que ya estaban no frenan; uno nuevo sí se arregla.
- Mientras arreglás una falla, repetí solo lo que falló. Al final, una corrida completa.
- Si tocaste `.claude/hooks/` con el OK de Lucas, sumá `npm run test:hooks`.

## 3. Navegador

```bash
mkdir -p /tmp/verify/shots
VERIFY_SHOTS=/tmp/verify/shots npm run test:e2e -- --reporter=list --trace off
```

La API está simulada con una cuenta vacía (`e2e/fixtures.ts`). `e2e/drills-board.spec.ts` resuelve un ejercicio de Conversión y mueve una pieza en el tablero de análisis, en Día y Noche, a 1600 y 390 px, y falla si hay errores de consola o scroll horizontal.

Después:

1. **Abrí las capturas** de `/tmp/verify/shots` y miralas. Un test en verde no ve un texto cortado ni un color ilegible.
2. **Probá lo que cambiaste**, no solo el recorrido fijo. Si es una pantalla que el E2E no toca, sumá un test con los datos que necesite en la API simulada (inventados, nunca de rivales o clases reales). Si es un arreglo, el test tiene que fallar sin el arreglo.
3. **Buscá el caso límite** del cambio: lista vacía, posición sin jugadas, coronación, recarga a mitad de un ejercicio.

## 4. Lo que esto no prueba

- **Análisis con Stockfish 19.** Necesita `public/engine/nn-*.nnue` (~94 MB), que baja `npm install`. Si no está, los E2E pasan igual porque el ejercicio usa una jugada ya aceptada, pero las evaluaciones del motor no valen. Se prueba en el preview.
- **API, Neon, login por mail y cron.** Los tests cubren la lógica; el flujo real se ve en el preview o en producción, con Lucas.
- **Migraciones.** Si el cambio depende de una sin aplicar, el flujo queda "no verificado".

El QA final en el navegador lo hace Studio.

## 5. Informar

Por cada chequeo: comando, resultado y números (por ejemplo, "Vitest: 1490 de 1490"). Después, qué probaste en el navegador, con las capturas, y qué quedó sin verificar y por qué.
