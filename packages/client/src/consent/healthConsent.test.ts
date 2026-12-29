import { describe, expect, it } from 'vitest';
import { healthConsentText, isKnownHealthPolicyVersion } from './healthConsent';

describe('healthConsentText', () => {
  it('gives the validated wording of 2026-11, with the product name', () => {
    expect(healthConsentText('2026-11', 'E-Deep')).toBe(
      'J’accepte que E-Deep enregistre mes données de plongée, dont certaines sont des données de santé (profondeurs, durées, paliers, incidents), pour tenir mon carnet. Elles ne sont visibles que par moi. Je peux retirer cet accord à tout moment en supprimant mon compte.',
    );
  });
});

describe('isKnownHealthPolicyVersion', () => {
  it('knows the versions whose text is here, and no other', () => {
    expect(isKnownHealthPolicyVersion('2026-11')).toBe(true);
    expect(isKnownHealthPolicyVersion('2027-01')).toBe(false);
    expect(isKnownHealthPolicyVersion('toString')).toBe(false);
  });
});
