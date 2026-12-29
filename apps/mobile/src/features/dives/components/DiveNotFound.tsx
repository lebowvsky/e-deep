import { useRouter } from 'expo-router';

import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';

import { LOG_ROUTES, type LogTab } from '../logRoutes';
import { Page } from './Page';

/** Screen 22: deleted here or on the web, or a link to a dive that is not in this log. */
export function DiveNotFound({ tab }: { tab: LogTab }) {
  const router = useRouter();
  return (
    <Page>
      <EmptyState
        icon="search"
        title="Plongée introuvable"
        message="Cette plongée n’existe plus : elle a été supprimée, ici ou sur le web."
      >
        <Button
          label={LOG_ROUTES[tab].backLabel}
          onPress={() => router.dismissTo(LOG_ROUTES[tab].home)}
        />
      </EmptyState>
    </Page>
  );
}
