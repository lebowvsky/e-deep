import { uuidv7 } from '@e-deep/client/ids';

/**
 * A new id for what the user creates (dive, site, buddy, row of the form): a UUIDv7 (D22, D49)
 * from the browser's clock and `crypto.getRandomValues`. Read at call time, so that a test that
 * stubs either is heard.
 */
export function newId(): string {
  return uuidv7(Date.now(), (bytes) => crypto.getRandomValues(bytes));
}
