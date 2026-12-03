import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SharesSkeleton } from './SharesSkeleton';

describe('SharesSkeleton', () => {
  it('announces the loading outside the busy placeholders', () => {
    const { container } = render(<SharesSkeleton />);

    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Chargement de tes notifications');
    const busy = container.querySelector('[aria-busy="true"]');
    expect(busy).toBeTruthy();
    expect(busy?.contains(status)).toBe(false);
    expect(busy?.hasAttribute('aria-label')).toBe(false);
  });
});
