import { uuidv7 } from '@e-deep/client/ids';
import { getRandomValues } from 'expo-crypto';

/** An id for a record created on the device (UUIDv7, D49). */
export const newId = (): string => uuidv7(Date.now(), getRandomValues);
