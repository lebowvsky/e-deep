import { createContext } from 'react';
import type { SitesRepository } from '@e-deep/client/sites';

/** Injected like the API client: the tests give their own (`TestProviders`). */
export const SitesRepositoryContext = createContext<SitesRepository | null>(null);
