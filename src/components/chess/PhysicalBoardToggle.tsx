import { usePhysicalBoardMode } from '../../hooks/usePhysicalBoardMode';

/** El interruptor del modo tablero físico; la preferencia es una sola para toda la app. */
const PhysicalBoardToggle = () => {
  const [enabled, setEnabled] = usePhysicalBoardMode();
  return (
    <label className="inline-flex min-h-[2.25rem] cursor-pointer items-center gap-2 text-sm text-fg">
      <input
        type="checkbox"
        role="switch"
        className="h-4 w-4 accent-[var(--color-accent,currentColor)]"
        checked={enabled}
        onChange={e => setEnabled(e.target.checked)}
      />
      <span>Modo tablero físico (Chessnut)</span>
    </label>
  );
};

export default PhysicalBoardToggle;
