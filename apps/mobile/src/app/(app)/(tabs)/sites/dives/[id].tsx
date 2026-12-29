import { useLocalSearchParams } from 'expo-router';

import { DiveDetailScreen } from '@/features/dives/components/detail/DiveDetailScreen';
import { BACK_TITLES } from '@/features/dives/logRoutes';
import { BackTitle } from '@/shared/ui/BackTitle';

/** A dive of a site, above it. */
export default function SiteDiveRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <BackTitle titles={BACK_TITLES.sites} />
      <DiveDetailScreen id={id} tab="sites" />
    </>
  );
}
