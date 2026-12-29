import { useLocalSearchParams } from 'expo-router';

import { SiteDetailScreen } from '@/features/sites/components/SiteDetailScreen';
import { BACK_TITLES } from '@/features/dives/logRoutes';
import { BackTitle } from '@/shared/ui/BackTitle';

export default function SiteDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <BackTitle titles={BACK_TITLES.sites} />
      <SiteDetailScreen id={id} tab="sites" />
    </>
  );
}
