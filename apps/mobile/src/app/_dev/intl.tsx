import { lazy, Suspense } from 'react';
import { Redirect } from 'expo-router';

import { appVariant } from '@/shared/config/variant';

// Metro folds `__DEV__` to `false` in release bundles (preview, production) and drops the dead
// branch with its import: the diagnostic code never ships.
const DevIntlScreen = __DEV__
  ? lazy(() =>
      import('@/features/devIntl/components/DevIntlScreen').then((module) => ({
        default: module.DevIntlScreen,
      })),
    )
  : null;

export default function DevIntlRoute() {
  if (DevIntlScreen === null || appVariant() !== 'development') return <Redirect href="/" />;
  return (
    <Suspense fallback={null}>
      <DevIntlScreen />
    </Suspense>
  );
}
