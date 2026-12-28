import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuthScreen } from './AuthScreen';

describe('AuthScreen', () => {
  it('shows the word of the logo on top of the onboarding, read as « edeep-diving »', () => {
    render(
      <AuthScreen
        variant="onboarding"
        title="Bienvenue"
        subtitle="Complète ton profil."
        footer="Se déconnecter"
      >
        <p>Formulaire</p>
      </AuthScreen>,
    );

    const header = within(screen.getByRole('banner'));
    const spoken = header.getByText('edeep-diving');
    expect(spoken.closest('[aria-hidden="true"]')).toBeNull();
    expect(header.queryByText('E-Deep')).toBeNull();
  });
});
