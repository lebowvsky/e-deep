import { use } from 'react';
import type { SitesRepository } from '@e-deep/client/sites';
import { SitesRepositoryContext } from './sitesRepositoryContext';

export function useSitesRepository(): SitesRepository {
  const repository = use(SitesRepositoryContext);
  if (!repository) {
    throw new Error('useSitesRepository must be used inside <SitesRepositoryContext value={…}>.');
  }
  return repository;
}
