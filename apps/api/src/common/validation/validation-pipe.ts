import { ValidationPipe } from '@nestjs/common';
import type { ValidatorOptions } from 'class-validator';
import { toFieldErrors, validationFailed } from './field-errors';

/**
 * The class-validator options of every DTO check: the global pipe's, and the sync push's own
 * validation of each record (D-39), so that a record is judged exactly like a web body.
 */
export const VALIDATOR_OPTIONS: Readonly<ValidatorOptions> = Object.freeze({
  whitelist: true,
  forbidNonWhitelisted: true,
  validationError: { target: false, value: false },
});

/**
 * Global validation of bodies and parameters: unknown properties are refused (`_unknown: ['unknown']`,
 * never their name), payloads
 * are turned into their DTO class, and a failure answers `400 validation-failed` with field errors.
 * The errors keep neither the target nor the value (GDPR).
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    ...VALIDATOR_OPTIONS,
    transform: true,
    exceptionFactory: (errors) => validationFailed(toFieldErrors(errors)),
  });
}
