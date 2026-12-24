import React from 'react';
import {
  RocketLaunchIcon,
  DocumentTextIcon,
  ArrowTrendingUpIcon,
  Squares2X2Icon,
  CpuChipIcon,
} from '@heroicons/react/24/outline';
import Sidebar from './Sidebar';
import { ThemeProvider } from '../context/ThemeContext';

export default {
  title: 'Components/Sidebar',
  component: Sidebar,
  parameters: {
    layout: 'fullscreen',
  },
  // El pie de la barra (Día / Noche / Sistema) usa el contexto de tema.
  decorators: [
    Story => (
      <ThemeProvider>
        <Story />
      </ThemeProvider>
    ),
  ],
  tags: ['autodocs'],
};

const mockPlayerInfo = {
  current_elo: 1878,
  elo_change_last_tournament: -2,
  last_tournament: 'IRT Carnaval',
};

// Los tres núcleos fijos de «Principal».
const mockNavigationSections = [
  {
    section: 'Principal',
    items: [
      { id: 'hoy', label: 'Hoy / Gimnasio', icon: RocketLaunchIcon },
      { id: 'annotations', label: 'Partidas largas', icon: DocumentTextIcon },
      { id: 'rating', label: 'Progreso 1950', icon: ArrowTrendingUpIcon },
    ],
  },
];

// Lo que cuelga de «Más / Archivo».
const mockArchiveSections = [
  {
    section: 'Jugar y revisar',
    items: [
      { id: 'overview', label: 'Resumen', icon: Squares2X2Icon },
      { id: 'analysis-board', label: 'Tablero de análisis', icon: CpuChipIcon },
    ],
  },
];

const mockFilteredGames = [
  { id: 1, result: 'W' },
  { id: 2, result: 'L' },
  { id: 3, result: 'D' },
];

const Template = (args) => <Sidebar {...args} />;

export const Default = Template.bind({});
Default.args = {
  isMobileMenuOpen: false,
  setIsMobileMenuOpen: () => {},
  isSidebarCollapsed: false,
  setIsSidebarCollapsed: () => {},
  playerInfo: mockPlayerInfo,
  filteredGames: mockFilteredGames,
  navigationSections: mockNavigationSections,
  archiveSections: mockArchiveSections,
  activeTab: 'hoy',
  setActiveTab: () => {},
};

export const ArchiveOpen = Template.bind({});
ArchiveOpen.args = {
  ...Default.args,
  activeTab: 'overview',
};

export const Collapsed = Template.bind({});
Collapsed.args = {
  ...Default.args,
  isSidebarCollapsed: true,
};

export const MobileOpen = Template.bind({});
MobileOpen.args = {
  ...Default.args,
  isMobileMenuOpen: true,
};

export const WithManyGames = Template.bind({});
WithManyGames.args = {
  ...Default.args,
  filteredGames: Array.from({ length: 88 }, (_, i) => ({ id: i, result: 'W' })),
};
