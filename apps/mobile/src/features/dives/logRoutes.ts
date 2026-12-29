// A dive and a site open from two tabs, each in its own stack: « back » then leads where one came from.

/** The tab whose stack a screen is in. */
export type LogTab = 'dives' | 'sites';

export const LOG_ROUTES = {
  dives: {
    home: '/dives',
    backLabel: 'Retour au carnet',
    dive: '/dives/[id]',
    site: '/dives/sites/[id]',
  },
  sites: {
    home: '/sites',
    backLabel: 'Retour aux sites',
    dive: '/sites/dives/[id]',
    site: '/sites/[id]',
  },
} as const satisfies Record<LogTab, Record<string, string>>;

/** iOS: what « back » is called, by the route it leads to in the stack of the tab. */
export const BACK_TITLES: Record<LogTab, Readonly<Record<string, string>>> = {
  dives: { index: 'Carnet', '[id]': 'Plongée', 'sites/[id]': 'Site' },
  sites: { index: 'Sites', '[id]': 'Site', 'dives/[id]': 'Plongée' },
};
