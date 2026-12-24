import { useState } from 'react';
import { Cog6ToothIcon } from '@heroicons/react/24/outline';
import type { LocalEngineState } from '../../hooks/useLocalEngine';
import type { EngineSettings } from '../../hooks/useEngineSettings';
import { supportsMultiThread } from '../../engine/stockfishEngine';

interface EngineLinesProps {
  state: LocalEngineState;
  enabled: boolean;
  onToggle: () => void;
  settings: EngineSettings;
  setSettings: (s: EngineSettings) => void;
  /** Play a line's first move into the board line (navigable tree). */
  onPlay?: (uci: string) => void;
}

const HASH_OPTIONS = [16, 32, 64, 128, 256];
const MAX_THREADS = supportsMultiThread ? Math.max(1, navigator.hardwareConcurrency || 4) : 1;
// Cuál motor está corriendo de verdad: el 19 necesita SharedArrayBuffer, así que
// sin aislamiento entre orígenes la app cae al 18 de un solo hilo. Decirlo mal
// sería peor que no decirlo — el usuario compara evaluaciones contra el batch.
const ENGINE_NAME = supportsMultiThread ? 'Stockfish 19' : 'Stockfish 18';

const EngineLines = ({ state, enabled, onToggle, settings, setSettings, onPlay }: EngineLinesProps) => {
  const [showSettings, setShowSettings] = useState(false);
  const patch = (p: Partial<EngineSettings>) => setSettings({ ...settings, ...p });

  return (
    <div className="rounded-sm border border-hairline border-t-[3px] border-t-hairline-strong bg-surface">
      <div className="px-4 py-2.5 border-b border-hairline flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
                    <h3 className="text-label !text-fg-muted">{ENGINE_NAME}</h3>
          {enabled && (
            <span className="font-mono text-xs text-fg-subtle tabular-nums">
              {state.analyzing ? `d${state.depth}…` : `prof. ${state.depth}`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowSettings(s => !s)}
            aria-label="Ajustes del motor"
            title="Ajustes del motor"
            className="p-1.5 rounded text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors"
          >
            <Cog6ToothIcon className="w-4 h-4" />
          </button>
          <button
            onClick={onToggle}
            className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
              enabled ? 'bg-accent/10 text-accent border-accent/30' : 'border-hairline text-fg-muted hover:bg-surface-2'
            }`}
          >
            {enabled ? 'Encendido' : 'Apagado'}
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="px-4 py-3 border-b border-hairline grid grid-cols-2 gap-3 text-sm">
          <div className="col-span-2 flex items-center gap-1">
            {(['depth', 'movetime'] as const).map(m => (
              <button
                key={m}
                onClick={() => patch({ mode: m })}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  settings.mode === m ? 'bg-surface-2 text-fg' : 'text-fg-muted hover:bg-surface-2'
                }`}
              >
                {m === 'depth' ? 'Profundidad fija' : 'Tiempo fijo'}
              </button>
            ))}
          </div>
          {settings.mode === 'depth' ? (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-fg-subtle">Profundidad: {settings.depth}</span>
              <input type="range" min={8} max={24} value={settings.depth} onChange={e => patch({ depth: +e.target.value })} className="accent-accent" />
            </label>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-fg-subtle">Tiempo: {(settings.movetimeMs / 1000).toFixed(1)} s</span>
              <input type="range" min={500} max={5000} step={250} value={settings.movetimeMs} onChange={e => patch({ movetimeMs: +e.target.value })} className="accent-accent" />
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-xs text-fg-subtle">Líneas: {settings.multipv}</span>
            <input type="range" min={1} max={5} value={settings.multipv} onChange={e => patch({ multipv: +e.target.value })} className="accent-accent" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-fg-subtle">
              Hilos: {settings.threads}
              {!supportsMultiThread && ' (un solo hilo)'}
            </span>
            <input
              type="range"
              min={1}
              max={MAX_THREADS}
              value={settings.threads}
              disabled={!supportsMultiThread}
              onChange={e => patch({ threads: +e.target.value })}
              className="accent-accent disabled:opacity-50"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-fg-subtle">Memoria (hash)</span>
            <select
              value={settings.hashMb}
              onChange={e => patch({ hashMb: +e.target.value })}
              className="rounded border border-hairline bg-surface text-fg text-sm px-2 py-1.5 focus:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              {HASH_OPTIONS.map(h => <option key={h} value={h}>{h} MB</option>)}
            </select>
          </label>
        </div>
      )}

      {!enabled ? (
        <p className="px-4 py-3 text-xs text-fg-muted">Encendé el motor para ver las mejores jugadas de cada posición.</p>
      ) : state.lines.length === 0 ? (
        // Reserva el alto de las líneas para que el panel no salte en cada jugada.
        <p className="px-4 py-3 text-xs text-fg-muted" style={{ minHeight: settings.multipv * 33 - 1 }}>
          {state.analyzing ? 'Pensando…' : 'Sin líneas para esta posición.'}
        </p>
      ) : (
        <ul className="divide-y divide-hairline">
          {state.lines.map(line => (
            <li
              key={line.rank}
              onClick={() => line.firstUci && onPlay?.(line.firstUci)}
              className={`px-4 py-1.5 flex items-baseline gap-3 text-sm ${onPlay && line.firstUci ? 'cursor-pointer hover:bg-surface-2' : ''}`}
            >
              <span className={`w-12 flex-shrink-0 font-mono font-medium tabular-nums ${line.evalCp >= 0 ? 'text-fg' : 'text-loss'}`}>
                {line.evalText}
              </span>
              <span className="font-serif text-fg-muted truncate">{line.sans.join(' ')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default EngineLines;
