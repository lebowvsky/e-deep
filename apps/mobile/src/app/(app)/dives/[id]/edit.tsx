import { DIVE_FORM_SECTIONS } from '@e-deep/client/dive-form';
import { useLocalSearchParams } from 'expo-router';

import { EditDiveScreen } from '@/features/dives/form/components/EditDiveScreen';

export default function EditDiveRoute() {
  const { id, section } = useLocalSearchParams<{ id: string; section?: string }>();
  return <EditDiveScreen id={id} section={DIVE_FORM_SECTIONS.find((known) => known === section)} />;
}
