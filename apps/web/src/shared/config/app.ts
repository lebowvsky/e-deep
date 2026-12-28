/** Product name shown in the UI. The mockups still say « DiveLog »: always use this constant. */
export const APP_NAME = 'E-Deep';

/**
 * Word of the logo, drawn next to the symbol (D94): « edeep » strong, « -diving » soft. Not the
 * product name: titles, texts and the health consent keep `APP_NAME`.
 */
export const BRAND_WORDMARK = { strong: 'edeep', soft: '-diving' } as const;

/** Document title of a page: « Tableau de bord · E-Deep » (WCAG 2.4.2). */
export function pageTitle(title: string): string {
  return `${title} · ${APP_NAME}`;
}

export interface FeatureFlags {
  // The sign-up is not a build flag: the API says whether it is open (D75, `useRegistrationOpen`).
  /** The app works without network (PWA, D22). `false`: the landing promises nothing offline (D45). */
  offline: boolean;
}

/** What the product delivers today; the landing page promises nothing more (D45). */
export const features: FeatureFlags = {
  offline: false,
};

export interface PrivacyConfig {
  /**
   * Body of the privacy promise of the landing page, under its fixed title « Tes données restent à
   * toi » (wording validated by the product owner, 2026-12-03: what a dive proposal shares, D76). `null`: the landing leaves the
   * promise out (D45).
   */
  copy: string | null;
}

export const privacy: PrivacyConfig = {
  copy: 'Ton carnet reste privé. Tes binômes connectés ne reçoivent que la date, le site et les conditions des plongées partagées, jamais tes mesures. Tes données de plongée ne sont utilisées qu’avec ton consentement.',
};

/** What the screens read of this configuration, injectable (`AppConfigContext`). */
export interface AppConfig {
  features: FeatureFlags;
  privacy: PrivacyConfig;
}

export const appConfig: AppConfig = { features, privacy };
