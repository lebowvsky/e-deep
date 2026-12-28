import { useLocalSearchParams } from 'expo-router';

import { DiveDetailScreen } from '@/features/dives/components/detail/DiveDetailScreen';

export default function DiveDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DiveDetailScreen id={id} />;
}
