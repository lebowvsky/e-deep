export {
  AuthError,
  isAuthFailure,
  toAuthFailure,
  type AuthFailure,
  type AuthFailureCode,
} from './authFailure';
export {
  bannerMessage,
  serverFieldError,
  toSubmitFailure,
  type AuthField,
  type FieldFailure,
  type PasswordRole,
  type SubmitFailure,
  type SubmittedValues,
} from './authErrors';
export {
  certificationLevelError,
  currentPasswordError,
  emailError,
  FIRST_NAME_MAX_LENGTH,
  firstNameError,
  healthConsentError,
  LAST_NAME_MAX_LENGTH,
  lastNameError,
  newPasswordError,
} from './authValidation';
export {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordLength,
  STRENGTH_SEGMENTS,
  strengthSegments,
  strengthTone,
} from './passwordRules';
export { MAX_NEXT_LENGTH, safeNext, type NextPolicy } from './safeNext';
// Not the `SessionEvent` of `./http` (`'unauthenticated' | 'forbidden'`, what the transport reports
// on a 401 or 403 through `onSessionError`): `sessionEventOf` reads any failure and tells which
// session state it reveals (`SessionErrorKind`, onboarding states included, D38).
export { sessionEventOf, type SessionErrorKind } from './sessionEvent';
