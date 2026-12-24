import { useState } from 'react';
import type { ComponentType, Dispatch, SetStateAction } from 'react';
import { ChevronDoubleLeftIcon, ChevronDownIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { LogoMark } from './brand/Logo';
import { APP_NAME } from '../config/brand';
import type { Game, PlayerInfo } from '../types/chess';
import ThemeToggle from './ThemeToggle';
import BoardPaletteToggle from './BoardPaletteToggle';
import PieceSetToggle from './PieceSetToggle';

interface NavigationTab {
  /**
   * Contador que se muestra al lado del nombre. Existe para el diagnóstico:
   * pedir un análisis desde la app solo lo encola, y el trabajo real corre en
   * la máquina de Lucas, así que sin un número acá un pedido se queda esperando
   * sin que nada lo diga.
   */
  badge?: number;
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

interface NavigationSection {
  section: string;
  items: NavigationTab[];
}

interface SidebarProps {
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: Dispatch<SetStateAction<boolean>>;
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: Dispatch<SetStateAction<boolean>>;
  playerInfo: PlayerInfo;
  filteredGames: Game[];
  navigationSections: NavigationSection[];
  /**
   * Todo lo que no es de los tres roles de trabajo. Se muestra bajo un grupo
   * «Más / Archivo» cerrado por defecto; se abre solo si la pestaña activa
   * está adentro, para que se vea dónde estás.
   */
  archiveSections?: NavigationSection[];
  activeTab: string;
  setActiveTab: Dispatch<SetStateAction<string>>;
}

const Sidebar = ({
  isMobileMenuOpen,
  setIsMobileMenuOpen,
  isSidebarCollapsed,
  setIsSidebarCollapsed,
  playerInfo,
  filteredGames,
  navigationSections,
  archiveSections = [],
  activeTab,
  setActiveTab,
}: SidebarProps) => {
  // A nav item is active for its own id and any sub-tab (e.g. by-color-white).
  const isActive = (id: string) => activeTab === id || activeTab.startsWith(`${id}-`);
  const archiveHasActive = archiveSections.some(g => g.items.some(i => isActive(i.id)));
  // Abierto a mano; si la pestaña activa está adentro, está abierto igual.
  const [archiveOpenByHand, setArchiveOpenByHand] = useState(false);
  const archiveOpen = archiveOpenByHand || archiveHasActive;
  const renderItems = (items: NavigationTab[]) => (
    <div className="space-y-px">
              {items.map(tab => {
                const active = isActive(tab.id);
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      active ? 'bg-accent-tint text-accent' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
                    } ${isSidebarCollapsed ? 'lg:justify-center lg:px-2' : ''}`}
                    aria-label={tab.label}
                    aria-current={active ? 'page' : undefined}
                    title={isSidebarCollapsed ? tab.label : ''}
                  >
                    <tab.icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                    {!isSidebarCollapsed ? <span>{tab.label}</span> : <span className="lg:hidden">{tab.label}</span>}
                    {tab.badge ? (
                      <span
                        className="ml-auto font-mono text-xs tabular-nums text-fg-subtle"
                        title={`${tab.badge} pendiente${tab.badge > 1 ? 's' : ''}`}
                      >
                        {tab.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
  );
  const delta = playerInfo.elo_change_last_tournament;
  return (
    <aside
      className={`fixed top-0 left-0 h-full flex flex-col bg-sidebar border-r border-hairline z-50 transition-all duration-300 ease-in-out overflow-y-auto ${
        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      } ${isSidebarCollapsed ? 'lg:w-20' : 'w-72'}`}
    >
      {/* Marca y ELO FIDE; los controles de tema y tablero van en el pie. */}
      <div className={`px-4 pt-5 pb-4 ${isSidebarCollapsed ? 'lg:px-3' : ''}`}>
        <div className="flex items-center justify-between">
          <div className={`flex items-center gap-2.5 text-fg ${isSidebarCollapsed ? 'lg:justify-center lg:w-full' : ''}`}>
            <LogoMark className="h-6 w-6 shrink-0" />
            {!isSidebarCollapsed && (
              <span className="font-serif text-lg font-semibold leading-none">{APP_NAME}</span>
            )}
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="lg:hidden p-2 rounded text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors"
            aria-label="Cerrar menú"
          >
            <XMarkIcon className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* ELO FIDE: tarjeta compacta con filo de latón */}
        {isSidebarCollapsed ? (
          <div className="mt-4 hidden lg:block rounded-md border border-hairline border-t-2 border-t-brass bg-surface px-1 py-2 text-center font-mono text-sm font-medium tabular-nums text-fg shadow-card" title={`ELO ${playerInfo.current_elo}`}>
            {playerInfo.current_elo}
          </div>
        ) : null}
        <div className={`mt-4 rounded-md border border-hairline border-t-2 border-t-brass bg-surface px-4 py-3 shadow-card ${isSidebarCollapsed ? 'lg:hidden' : ''}`}>
          <p className="text-label !text-brass">ELO FIDE</p>
          <p className="mt-0.5 font-mono text-[28px] font-medium leading-8 tabular-nums text-fg">{playerInfo.current_elo}</p>
          <p className={`font-mono text-xs tabular-nums ${delta >= 0 ? 'text-win' : 'text-loss'}`}>
            {delta >= 0 ? '▲ +' : '▼ −'}{Math.abs(delta)} · {playerInfo.last_tournament}
          </p>
          <p className="mt-1 text-xs text-fg-subtle tabular-nums">{filteredGames.length} partidas</p>
        </div>
      </div>

      {/* Navigation — grouped into sections */}
      <nav className={`px-3 pb-6 ${isSidebarCollapsed ? 'lg:px-2' : ''}`} aria-label="Navegación principal">
        {navigationSections.map((group, gi) => (
          <div key={group.section} className="mt-5">
            {isSidebarCollapsed ? (
              gi > 0 && <div className="mx-2 mb-2 border-t border-hairline lg:block hidden" aria-hidden="true" />
            ) : (
              <p className="px-3 mb-1 text-label">{group.section}</p>
            )}
            {renderItems(group.items)}
          </div>
        ))}

        {archiveSections.length > 0 && (
          <div className="mt-5 border-t border-hairline pt-3">
            <button
              type="button"
              onClick={() => setArchiveOpenByHand(open => !open)}
              aria-expanded={archiveOpen}
              aria-controls="nav-archive"
              className={`flex w-full items-center justify-between rounded px-3 py-1.5 text-label ${isSidebarCollapsed ? 'lg:hidden' : ''} hover:bg-app focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
            >
              <span>Más / Archivo</span>
              <ChevronDownIcon
                className={`h-4 w-4 transition-transform ${archiveOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {/* Con la barra en modo íconos (solo escritorio) los ítems quedan siempre a mano. */}
            <div id="nav-archive" className={archiveOpen ? '' : isSidebarCollapsed ? 'hidden lg:block' : 'hidden'}>
              {archiveSections.map(group => (
                <div key={group.section} className="mt-3">
                  <p className={`px-3 mb-1 text-label ${isSidebarCollapsed ? 'lg:hidden' : ''}`}>{group.section}</p>
                  {renderItems(group.items)}
                </div>
              ))}
            </div>
          </div>
        )}
      </nav>

      {/* Pie discreto: tema, tablero, piezas y colapsar. */}
      <div
        className={`mt-auto sticky bottom-0 space-y-2 border-t border-hairline bg-sidebar px-4 py-3 ${isSidebarCollapsed ? 'lg:px-2' : ''}`}
      >
        <div className={isSidebarCollapsed ? '' : 'space-y-1'}>
          <p className={`text-label ${isSidebarCollapsed ? 'lg:hidden' : ''}`}>Tema</p>
          <ThemeToggle compact={isSidebarCollapsed} />
        </div>
        <div className={isSidebarCollapsed ? '' : 'space-y-1'}>
          <p className={`text-label ${isSidebarCollapsed ? 'lg:hidden' : ''}`}>Tablero</p>
          <BoardPaletteToggle compact={isSidebarCollapsed} />
        </div>
        <div className={isSidebarCollapsed ? '' : 'space-y-1'}>
          <p className={`text-label ${isSidebarCollapsed ? 'lg:hidden' : ''}`}>Piezas</p>
          <PieceSetToggle compact={isSidebarCollapsed} />
        </div>
        <button
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          className="hidden w-full items-center justify-center rounded border border-hairline p-1.5 text-fg-muted transition-colors hover:border-hairline-strong hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:flex"
          aria-label={isSidebarCollapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          title={isSidebarCollapsed ? 'Expandir' : 'Colapsar'}
        >
          <ChevronDoubleLeftIcon
            className={`h-5 w-5 transition-transform duration-300 ${isSidebarCollapsed ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
