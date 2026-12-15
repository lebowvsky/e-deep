import { render, screen } from '@testing-library/react-native';

import { LoginScreen } from './LoginScreen';

describe('LoginScreen (placeholder)', () => {
  it('shows the sign-in title as a header and says it is coming', async () => {
    await render(<LoginScreen />);

    expect(screen.getByRole('header', { name: 'Connexion' })).toBeOnTheScreen();
    expect(screen.getByText('La connexion arrive bientôt.')).toBeOnTheScreen();
  });
});
