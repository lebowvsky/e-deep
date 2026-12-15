import { describe, expect, it } from 'vitest';
import { healthConsentText } from './healthConsent';

describe('healthConsentText', () => {
  it('gives the validated wording of 2026-11, with the product name', () => {
    expect(healthConsentText('2026-11', 'E-Deep')).toBe(
      'J’accepte que E-Deep enregistre mes données de plongée, dont certaines sont des données de santé (profondeurs, durées, paliers, incidents), pour tenir mon carnet. Elles ne sont visibles que par moi. Je peux retirer cet accord à tout moment en supprimant mon compte.',
    );
  });
});
