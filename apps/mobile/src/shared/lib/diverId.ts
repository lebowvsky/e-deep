const LOWERCASE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A lowercase UUID: the only diver id the app stores, or turns into a file name (`diver-<id>.db`). */
export function isDiverId(value: string): boolean {
  return LOWERCASE_UUID.test(value);
}

/** The diver id is not a lowercase UUID. The message never quotes it (ARCHITECTURE §9). */
export class InvalidDiverIdError extends Error {
  override readonly name = 'InvalidDiverIdError';
  constructor() {
    super('The diver id is not a lowercase UUID');
  }
}

/** @throws InvalidDiverIdError when `value` is not a lowercase UUID. */
export function assertDiverId(value: string): string {
  if (!isDiverId(value)) throw new InvalidDiverIdError();
  return value;
}
