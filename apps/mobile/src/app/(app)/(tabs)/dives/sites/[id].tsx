import { useLocalSearchParams } from 'expo-router';

import { SiteDetailScreen } from '@/features/sites/components/SiteDetailScreen';
import { BACK_TITLES } from '@/features/dives/logRoutes';
import { BackTitle } from '@/shared/ui/BackTitle';

/** The site of a dive, above it. */
export default function DiveSiteRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <BackTitle titles={BACK_TITLES.dives} />
      <SiteDetailScreen id={id} tab="dives" />
    </>
  );
}
