import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DATA_CONTROLLER } from '@/shared/config/publicPages';
import { PrivacyPage } from './PrivacyPage';

describe('PrivacyPage', () => {
  it('has one title, then a section per question', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Confidentialité' })).toBeTruthy();
    const sections = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(sections).toEqual([
      'En bref',
      'Qui est responsable de tes données',
      'Les données que nous enregistrons',
      'Pourquoi, et sur quelle base',
      'Ce que voient les autres plongeurs',
      'Qui d’autre y a accès',
      'Combien de temps',
      'Sur ton appareil',
      'Tes droits',
      'Âge minimum',
      'Si cette page change',
    ]);
  });

  it('says who answers for the data, and how to reach them', () => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent).toContain(DATA_CONTROLLER.name);
    const links = screen.getAllByRole('link', { name: DATA_CONTROLLER.email });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `mailto:${DATA_CONTROLLER.email}`,
      `mailto:${DATA_CONTROLLER.email}`,
    ]);
  });

  it('names every third party the app talks to', () => {
    render(<PrivacyPage />);
    const heading = screen.getByRole('heading', { name: 'Qui d’autre y a accès' });
    const section = within(heading.parentElement as HTMLElement);
    expect(section.getByText('OVHcloud')).toBeTruthy();
    expect(section.getByText('OpenFreeMap')).toBeTruthy();
  });
});
