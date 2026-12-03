import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BuddiesSkeleton } from './BuddiesSkeleton';

describe('BuddiesSkeleton', () => {
  it('announces the loading outside the busy placeholders', () => {
    const { container } = render(<BuddiesSkeleton />);

    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Chargement de tes binômes');
    const busy = container.querySelector('[aria-busy="true"]');
    expect(busy).toBeTruthy();
    expect(busy?.contains(status)).toBe(false);
    expect(busy?.hasAttribute('aria-label')).toBe(false);
  });
});
