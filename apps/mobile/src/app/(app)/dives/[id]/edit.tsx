import { DIVE_FORM_SECTIONS } from '@e-deep/client/dive-form';
import { useLocalSearchParams } from 'expo-router';

import { EditDiveScreen } from '@/features/dives/form/components/EditDiveScreen';

export default function EditDiveRoute() {
  const { id, section, tab } = useLocalSearchParams<{
    id: string;
    section?: string;
    tab?: string;
  }>();
  return (
    <EditDiveScreen
      id={id}
      section={DIVE_FORM_SECTIONS.find((known) => known === section)}
      tab={tab === 'sites' ? 'sites' : 'dives'}
    />
  );
}
