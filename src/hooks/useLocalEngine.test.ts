import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useLocalEngine } from './useLocalEngine';
import type { EngineSettings } from './useEngineSettings';

/**
 * Motor UCI de mentira. Contesta los comandos de sincronización solo, y deja las
 * búsquedas abiertas hasta que se las frena, como una búsqueda larga de verdad.
 */
class FakeWorker {
  static last: FakeWorker;
  onmessage: ((e: MessageEvent) => void) | null = null;
  /** FEN de cada `go`, en orden. */
  searched: string[] = [];
  private position = '';
  private searching = false;

  constructor() {
    FakeWorker.last = this;
  }

  emit(line: string) {
    this.onmessage?.({ data: line } as MessageEvent);
  }

  postMessage(cmd: string) {
    queueMicrotask(() => this.handle(cmd));
  }

  private handle(cmd: string) {
    if (cmd === 'uci') this.emit('uciok');
    else if (cmd === 'isready') this.emit('readyok');
    else if (cmd.startsWith('position fen ')) this.position = cmd.slice('position fen '.length);
    else if (cmd.startsWith('go')) {
      this.searching = true;
      this.searched.push(this.position);
    } else if (cmd === 'stop' && this.searching) {
      // Un motor real todavía emite una línea de la búsqueda que está cerrando.
      this.line('g1f3');
      this.searching = false;
      this.emit('bestmove g1f3');
    }
  }

  line(uci: string) {
    this.emit(`info depth 14 seldepth 20 multipv 1 score cp 70 nodes 1 pv ${uci}`);
  }

  terminate() {}
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_D4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1';
const AFTER_C4 = 'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq - 0 1';

const SETTINGS: EngineSettings = { mode: 'depth', depth: 18, movetimeMs: 1500, hashMb: 64, multipv: 1, threads: 1 };

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });

describe('useLocalEngine al moverse por la partida', () => {
  beforeEach(() => vi.stubGlobal('Worker', FakeWorker));
  afterEach(() => vi.unstubAllGlobals());

  const setup = async () => {
    const seen: { fen: string; firstUci?: string }[] = [];
    const hook = renderHook(
      ({ fen }) => {
        const state = useLocalEngine(fen, SETTINGS, true);
        seen.push({ fen, firstUci: state.lines[0]?.firstUci });
        return state;
      },
      { initialProps: { fen: AFTER_E4 } }
    );
    await flush();
    act(() => FakeWorker.last.line('e7e5'));
    expect(hook.result.current.lines[0].sans).toEqual(['e5']);
    return { ...hook, seen };
  };

  test('volver una jugada frena la búsqueda en curso y analiza la posición nueva', async () => {
    const { result, rerender, seen } = await setup();

    rerender({ fen: START });
    expect(result.current).toEqual({ lines: [], depth: 0, analyzing: true });

    await flush();
    expect(FakeWorker.last.searched).toEqual([AFTER_E4, START]);

    act(() => FakeWorker.last.line('d2d4'));
    expect(result.current.lines[0].sans).toEqual(['d4']);
    // En ningún render intermedio apareció una línea de la otra posición.
    expect(seen.filter(s => s.fen === START && s.firstUci).map(s => s.firstUci)).toEqual(['d2d4']);
  });

  test('pasar rápido por varias jugadas solo analiza la última', async () => {
    const { rerender } = await setup();

    rerender({ fen: AFTER_D4 });
    rerender({ fen: AFTER_C4 });
    rerender({ fen: START });
    await flush();

    expect(FakeWorker.last.searched).toEqual([AFTER_E4, START]);
  });
});
