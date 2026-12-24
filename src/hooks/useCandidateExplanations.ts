import { useCallback, useEffect, useRef, useState } from 'react';
import { StockfishEngine } from '../engine/stockfishEngine';
import type { EngineLineRaw } from '../engine/stockfishEngine';
import { explainCandidateMoves } from '../api/client';
import { qualitativeEval } from '../utils/evalFormat';
import { toLine, type EngineLine } from './useLocalEngine';

export type CandidateExplanationsStatus = 'idle' | 'engine' | 'explaining' | 'ready' | 'error';

export interface CandidateExplanationItem {
  uci: string;
  san: string;
  pvSan: string;
  /** Etiqueta en palabras desde el lado que mueve; la cifra de Stockfish no sale del hook. */
  qualitative: string;
  explanation: string;
}

/** Profundidad de la búsqueda propia: alcanza para 3 candidatas y se corta rápido. */
const OWN_SEARCH_DEPTH = 14;
const MAX_CANDIDATES = 3;

/**
 * Por FEN y en memoria de la sesión: volver a una posición no repite la llamada
 * ni gasta cupo diario (el recurso comparte los 40 pedidos del chat).
 */
const cache = new Map<string, CandidateExplanationItem[]>();

/** Para tests: la caché vive a nivel de módulo. */
export const clearCandidateExplanationsCache = () => cache.clear();

const sideToMove = (fen: string): 'W' | 'B' => (fen.split(' ')[1] === 'b' ? 'B' : 'W');

/** Los mensajes de apiFetch traen «... failed: 429 {json}»: se traducen al estado que ve Lucas. */
const friendlyError = (err: unknown): string => {
  const msg = err instanceof Error ? err.message : '';
  const status = msg.match(/failed: (\d{3})/)?.[1];
  if (status === '429') return 'Llegaste al límite diario de explicaciones. Probá de nuevo mañana.';
  if (status === '504') return 'El modelo tardó demasiado. Probá de nuevo.';
  if (status === '503') {
    return msg.includes('chat_usage_daily')
      ? 'Falta aplicar la migración 013 (chat_usage_daily): todavía no se pueden pedir explicaciones.'
      : 'No hay una clave de IA configurada en el servidor.';
  }
  if (status === '401') return 'Tu sesión venció. Volvé a iniciar sesión.';
  return 'No se pudo explicar las candidatas. Probá de nuevo.';
};

/**
 * «Explicar candidatas»: candidatas reales del motor → una línea cada una.
 *
 * Solo a pedido: nada corre hasta `explain()`. Si le llegan las líneas MultiPV de
 * un motor en vivo sobre ESTA posición (2 o más) las usa; si no, corre una
 * búsqueda propia de MultiPV 3 que se cancela al cambiar de posición.
 */
export const useCandidateExplanations = (fen: string, liveLines?: EngineLine[]) => {
  const [status, setStatus] = useState<CandidateExplanationsStatus>(() => (cache.has(fen) ? 'ready' : 'idle'));
  const [items, setItems] = useState<CandidateExplanationItem[]>(() => cache.get(fen) ?? []);
  const [error, setError] = useState<string | null>(null);
  const genRef = useRef(0);
  const engineRef = useRef<StockfishEngine | null>(null);
  // Las líneas en vivo cambian en cada tick de profundidad: se leen al pedir, no se observan.
  const liveRef = useRef(liveLines);
  liveRef.current = liveLines;

  const stopEngine = () => {
    engineRef.current?.terminate();
    engineRef.current = null;
  };

  const reset = useCallback(() => {
    genRef.current++;
    stopEngine();
    const cached = cache.get(fen);
    setItems(cached ?? []);
    setStatus(cached ? 'ready' : 'idle');
    setError(null);
  }, [fen]);

  // Otra posición: se descarta lo que estuviera en curso.
  useEffect(() => {
    reset();
  }, [reset]);

  useEffect(
    () => () => {
      genRef.current++;
      stopEngine();
    },
    []
  );

  const explain = useCallback(async () => {
    const hit = cache.get(fen);
    if (hit) {
      setItems(hit);
      setStatus('ready');
      return;
    }
    const gen = ++genRef.current;
    setError(null);
    try {
      let lines = (liveRef.current ?? []).filter(l => l.firstUci && l.sans.length > 0);
      if (lines.length < 2) {
        setStatus('engine');
        const engine = new StockfishEngine();
        engineRef.current = engine;
        let raw: EngineLineRaw[] = [];
        await engine.analyzeLive(
          fen,
          { multipv: MAX_CANDIDATES, mode: 'depth', depth: OWN_SEARCH_DEPTH, movetimeMs: 2000, hashMb: 32, threads: 1 },
          r => {
            raw = r;
          }
        );
        if (gen !== genRef.current) return;
        stopEngine();
        lines = raw.map(r => toLine(r, fen)).filter(l => l.firstUci && l.sans.length > 0);
      }
      if (lines.length === 0) throw new Error('sin líneas del motor');

      const side = sideToMove(fen);
      // `evalCp` viene normalizada a Blancas: qualitativeEval la lee desde quien mueve.
      const candidates = lines.slice(0, MAX_CANDIDATES).map(l => ({
        uci: l.firstUci as string,
        san: l.sans[0],
        pvSan: l.sans.join(' '),
        qualitative: qualitativeEval(l.evalCp, side),
      }));

      setStatus('explaining');
      const { explanations } = await explainCandidateMoves({ fen, side, candidates });
      if (gen !== genRef.current) return;

      const result = candidates.flatMap(c =>
        explanations[c.uci] ? [{ ...c, explanation: explanations[c.uci] }] : []
      );
      if (result.length === 0) throw new Error('failed: 502');
      cache.set(fen, result);
      setItems(result);
      setStatus('ready');
    } catch (err) {
      if (gen !== genRef.current) return;
      stopEngine();
      setError(friendlyError(err));
      setStatus('error');
    }
  }, [fen]);

  return { status, items, error, explain, reset };
};
