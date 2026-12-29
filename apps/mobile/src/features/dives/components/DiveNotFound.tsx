import { useRouter } from 'expo-router';

import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';

import { Page } from './Page';

/** Screen 22: deleted here or on the web, or a link to a dive that is not in this log. */
export function DiveNotFound() {
  const router = useRouter();
  return (
    <Page>
      <EmptyState
        icon="search"
        title="Plongée introuvable"
        message="Cette plongée n’existe plus : elle a été supprimée, ici ou sur le web."
      >
        <Button label="Retour au carnet" onPress={() => router.dismissTo('/dives')} />
      </EmptyState>
    </Page>
  );
}
