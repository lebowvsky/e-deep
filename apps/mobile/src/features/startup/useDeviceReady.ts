import { useCallback, useEffect, useState } from 'react';

import { prepareDevice } from '@/shared/lib/devicePrivacy/prepareDevice';

export type DeviceStatus = 'preparing' | 'ready' | 'failed';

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
    setStatus('preparing');
    setAttempt((previous) => previous + 1);
  }, []);

  return { status, retry };
}
