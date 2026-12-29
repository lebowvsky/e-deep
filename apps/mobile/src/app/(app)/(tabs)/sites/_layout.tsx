import { Stack } from 'expo-router';

import { diveDetailOptions } from '@/features/dives/diveDetailOptions';
import { siteDetailOptions } from '@/features/sites/siteDetailOptions';
import { tabStackOptions } from '@/shared/ui/tabStackOptions';

// The screen draws its own header, with the choice of the map or the list.
const options = { title: 'Sites', headerShown: false } as const;

/** A link to a site opens it above the list, so that « back » leads there. */
export const unstable_settings = { anchor: 'index' };

export default function SitesLayout() {
  return (
    <Stack screenOptions={tabStackOptions}>
      <Stack.Screen name="index" options={options} />
      <Stack.Screen name="[id]" options={siteDetailOptions} />
      <Stack.Screen name="dives/[id]" options={diveDetailOptions} />
    </Stack>
  );
}
