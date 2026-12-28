import { Stack } from 'expo-router';

import { tabStackOptions } from '@/shared/ui/tabStackOptions';

const options = { title: 'Carnet' } as const;
// The name of the dive is in the page: no large title to fold.
const detailOptions = {
  title: '',
  headerBackTitle: 'Carnet',
  headerLargeTitleEnabled: false,
} as const;

/** A link to a dive opens it above the log, so that « back » leads there. */
export const unstable_settings = { anchor: 'index' };

export default function DivesLayout() {
  return (
    <Stack screenOptions={tabStackOptions}>
      <Stack.Screen name="index" options={options} />
      <Stack.Screen name="[id]" options={detailOptions} />
    </Stack>
  );
}
