import { Stack } from 'expo-router';

import { diveDetailOptions } from '@/features/dives/diveDetailOptions';
import { siteDetailOptions } from '@/features/sites/siteDetailOptions';
import { tabStackOptions } from '@/shared/ui/tabStackOptions';

const options = { title: 'Carnet' } as const;

/** A link to a dive opens it above the log, so that « back » leads there. */
export const unstable_settings = { anchor: 'index' };

export default function DivesLayout() {
  return (
    <Stack screenOptions={tabStackOptions}>
      <Stack.Screen name="index" options={options} />
      <Stack.Screen name="[id]" options={diveDetailOptions} />
      <Stack.Screen name="sites/[id]" options={siteDetailOptions} />
    </Stack>
  );
}
