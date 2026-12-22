import { useCallback, useEffect, useState } from 'react';

import { prepareDevice } from '@/shared/lib/devicePrivacy/prepareDevice';

/** `retrying`: a retry after a failure, still on the failure screen until it settles. */
export type DeviceStatus = 'preparing' | 'ready' | 'failed' | 'retrying';

/** The state of `prepareDevice()` (reinstall check, app switcher), with a retry after a failure. */
export function useDeviceReady(): { status: DeviceStatus; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<DeviceStatus>('preparing');

  useEffect(() => {
    let active = true;
    prepareDevice().then(
      () => {
        if (active) setStatus('ready');
      },
      () => {
        if (active) setStatus('failed');
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setStatus('retrying');
    setAttempt((previous) => previous + 1);
  }, []);

  return { status, retry };
}
