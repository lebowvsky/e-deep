import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Brand } from './Brand';

function renderBrand(element: ReactElement) {
  const router = createMemoryRouter([{ path: '/', element }]);
  return render(<RouterProvider router={router} />);
}

describe('Brand', () => {
  it('is a link named « edeep-diving », in one piece, to the dashboard by default', () => {
    renderBrand(<Brand />);

    const link = screen.getByRole('link', { name: 'edeep-diving' });
    expect(link.getAttribute('href')).toBe('/dashboard');
  });

  it('leads where it is told to', () => {
    renderBrand(<Brand to="/" size="sm" />);

    expect(screen.getByRole('link', { name: 'edeep-diving' }).getAttribute('href')).toBe('/');
  });

  it('hides the symbol and the two halves of the word from screen readers', () => {
    renderBrand(<Brand />);

    const link = screen.getByRole('link', { name: 'edeep-diving' });
    const svg = link.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(screen.getByText('edeep').closest('[aria-hidden="true"]')).toBeTruthy();
    expect(screen.getByText('-diving').closest('[aria-hidden="true"]')).toBeTruthy();
  });
});
