import { Stack } from 'expo-router';

import { tabStackOptions } from '@/shared/ui/tabStackOptions';

const options = { title: 'Réglages' } as const;

export default function SettingsLayout() {
  return (
    <Stack screenOptions={tabStackOptions}>
      <Stack.Screen name="index" options={options} />
    </Stack>
  );
}
