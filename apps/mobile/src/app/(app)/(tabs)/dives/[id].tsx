import { useLocalSearchParams } from 'expo-router';

import { DiveDetailScreen } from '@/features/dives/components/detail/DiveDetailScreen';
import { BACK_TITLES } from '@/features/dives/logRoutes';
import { BackTitle } from '@/shared/ui/BackTitle';

export default function DiveDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <BackTitle titles={BACK_TITLES.dives} />
      <DiveDetailScreen id={id} tab="dives" />
    </>
  );
}
