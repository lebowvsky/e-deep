import { lazy, Suspense } from 'react';
import { Redirect } from 'expo-router';

import { appVariant } from '@/shared/config/variant';

// Metro folds `__DEV__` to `false` in release bundles (preview, production) and drops the dead
// branch with its import: the diagnostic code never ships.
const DevDbScreen = __DEV__
  ? lazy(() =>
      import('@/features/devDb/components/DevDbScreen').then((module) => ({
        default: module.DevDbScreen,
      })),
    )
  : null;

export default function DevDbRoute() {
  if (DevDbScreen === null || appVariant() !== 'development') return <Redirect href="/" />;
  return (
    <Suspense fallback={null}>
      <DevDbScreen />
    </Suspense>
  );
}
