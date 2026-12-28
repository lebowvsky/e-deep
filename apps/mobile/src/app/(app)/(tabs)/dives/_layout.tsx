import { Stack } from 'expo-router';

import { tabStackOptions } from '@/shared/ui/tabStackOptions';

const options = { title: 'Carnet' } as const;

export default function DivesLayout() {
  return (
    <Stack screenOptions={tabStackOptions}>
      <Stack.Screen name="index" options={options} />
    </Stack>
  );
}
