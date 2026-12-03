import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { mockInviteStates, type ForcedInviteState } from '../../mocks/connections';
import { InviteCard } from './InviteCard';

function renderCard(name: ForcedInviteState, confirmFailed = false) {
  const card = (
    <InviteCard
      state={mockInviteStates[name]}
      onConfirm={vi.fn()}
      confirming={false}
      confirmFailed={confirmFailed}
      sessionName="Marine Rousseau"
      onChangeAccount={vi.fn()}
      onLink={vi.fn()}
      onCreate={vi.fn()}
      linking={false}
      linkError={null}
    />
  );
  const router = createMemoryRouter([{ path: '/', element: card }]);
  return render(<RouterProvider router={router} />);
}

describe('InviteCard', () => {
  it('shows a busy skeleton while the invitation loads', () => {
    const { container } = renderCard('loading');
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('says why the confirmation failed, the screen kept', () => {
    renderCard('confirm', true);
    expect(screen.getByRole('alert').textContent).toBe('La connexion n’a pas abouti. Réessaie.');
    expect(screen.getByRole('button', { name: 'Confirmer la connexion' })).toBeTruthy();
  });

  it.each([
    ['connected', 'Vous êtes connectés'],
    ['connected-suggestion', 'Vous êtes connectés'],
    ['already', 'Vous êtes déjà connectés'],
    ['invalid', 'Ce lien d’invitation n’est pas valide'],
    ['throttled', 'Trop de tentatives'],
    ['error', 'L’invitation n’a pas pu être chargée'],
  ] as const)('renders the %s screen', (name, title) => {
    renderCard(name);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title);
  });

  it('offers the suggested contact, or a new one named after the profile', () => {
    const { unmount } = renderCard('connected-suggestion');
    expect(screen.getByRole('button', { name: 'Associer à ce contact' })).toBeTruthy();
    expect(screen.getByText('Suggéré')).toBeTruthy();
    unmount();

    renderCard('connected');
    expect(
      screen.getByRole('button', { name: 'Créer un contact « Élise Marchand »' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Plus tard' }).getAttribute('href')).toBe('/buddies');
  });
});
