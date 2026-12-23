import { createContext, useContext, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { getCurrentWeekStart } from '../utils/chessHelpers';
import useLocalStorage from '../hooks/useLocalStorage';

export const ACTIVE_TAB_KEY = 'chess-dashboard-active-tab';
/** Sin pestaña guardada se abre en «Hoy / Gimnasio». */
export const DEFAULT_TAB = 'hoy';

export type GameFilter = 'all' | 'otb' | 'online';
export type SortField = 'date' | 'opponent' | 'result';
export type SortOrder = 'asc' | 'desc';

interface UIContextValue {
  activeTab: string;
  setActiveTab: Dispatch<SetStateAction<string>>;
  gameFilter: GameFilter;
  setGameFilter: Dispatch<SetStateAction<GameFilter>>;

  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: Dispatch<SetStateAction<boolean>>;
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: Dispatch<SetStateAction<boolean>>;

  whiteSortBy: SortField;
  setWhiteSortBy: Dispatch<SetStateAction<SortField>>;
  whiteSortOrder: SortOrder;
  setWhiteSortOrder: Dispatch<SetStateAction<SortOrder>>;
  blackSortBy: SortField;
  setBlackSortBy: Dispatch<SetStateAction<SortField>>;
  blackSortOrder: SortOrder;
  setBlackSortOrder: Dispatch<SetStateAction<SortOrder>>;

  showPgnImport: boolean;
  setShowPgnImport: Dispatch<SetStateAction<boolean>>;
  pgnText: string;
  setPgnText: Dispatch<SetStateAction<string>>;

  currentWeek: string;
  setCurrentWeek: Dispatch<SetStateAction<string>>;
  editingDay: string | null;
  setEditingDay: Dispatch<SetStateAction<string | null>>;

  /**
   * A `games` row id the Game Library should open a prefilled post-mortem for.
   * There is no router, so this is how one tab hands a game to another; it is a
   * one-shot signal, consumed and cleared by the Game Library tab.
   */
  pendingAnnotationGameId: string | null;
  setPendingAnnotationGameId: Dispatch<SetStateAction<string | null>>;
}

const UIContext = createContext<UIContextValue | null>(null);

export const useUI = (): UIContextValue => {
  const context = useContext(UIContext);
  if (!context) {
    throw new Error('useUI must be used within a UIProvider');
  }
  return context;
};

export const UIProvider = ({ children }: { children: ReactNode }) => {
  // UI State
  // Persistida: se vuelve a la pestaña donde se estaba. Un valor guardado que no
  // sea texto (storage corrupto) cae al valor por defecto.
  const [storedTab, setActiveTab] = useLocalStorage<string>(ACTIVE_TAB_KEY, DEFAULT_TAB);
  const activeTab = typeof storedTab === 'string' && storedTab ? storedTab : DEFAULT_TAB;
  const [gameFilter, setGameFilter] = useState<GameFilter>('otb');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Sorting State
  const [whiteSortBy, setWhiteSortBy] = useState<SortField>('date');
  const [whiteSortOrder, setWhiteSortOrder] = useState<SortOrder>('desc');
  const [blackSortBy, setBlackSortBy] = useState<SortField>('date');
  const [blackSortOrder, setBlackSortOrder] = useState<SortOrder>('desc');

  // PGN Import State
  const [showPgnImport, setShowPgnImport] = useState(false);
  const [pgnText, setPgnText] = useState('');

  // Training State
  const [currentWeek, setCurrentWeek] = useState<string>(getCurrentWeekStart);
  const [editingDay, setEditingDay] = useState<string | null>(null);
  const [pendingAnnotationGameId, setPendingAnnotationGameId] = useState<string | null>(null);

  const value: UIContextValue = {
    activeTab,
    setActiveTab,
    gameFilter,
    setGameFilter,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    whiteSortBy,
    setWhiteSortBy,
    whiteSortOrder,
    setWhiteSortOrder,
    blackSortBy,
    setBlackSortBy,
    blackSortOrder,
    setBlackSortOrder,
    showPgnImport,
    setShowPgnImport,
    pgnText,
    setPgnText,
    currentWeek,
    setCurrentWeek,
    editingDay,
    setEditingDay,
    pendingAnnotationGameId,
    setPendingAnnotationGameId,
  };

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
};
