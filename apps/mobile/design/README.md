# E-Deep mobile — maquettes natives (phase D)

Spec de référence pour implémenter les écrans de l'app mobile (`apps/mobile`, Expo, React Native)
à partir des maquettes produites avec **Claude Design** (D86). Produit : carnet de plongée pour
plongeurs loisir FFESSM/CMAS, compagnon du web, **hors ligne d'abord**, données de santé chiffrées
sur l'appareil (D57). Interface en français, thème sombre seul.

> Direction reprise du web : _« Bleu nuit lisible, turquoise rare : un carnet sérieux, pas un
> cockpit. »_ L'app n'est pas une copie du web : elle suit les conventions iOS et Material 3.

`ARCHITECTURE.md` reste la source de vérité ; `apps/mobile/CLAUDE.md` donne les règles de code. Le
plan est `docs/plans/mobile-app.md` (§ « D : maquettes natives »).

## 1. Contenu du dossier

| Chemin              | Rôle                                                                    | Statut                                                                          |
| ------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `README.md`         | Ce document : règles, tokens, navigation, écrans, **§ 9 écarts**        | Prime sur tout le reste                                                         |
| `pages/*.md`        | Une spec par écran (états, textes, comportement, ordre de lecture)      | Écrites au handoff                                                              |
| `screenshots/*.png` | Rendu de référence de chaque état (§ 4)                                 | Source de vérité visuelle                                                       |
| `mockups/`          | Code exporté par Claude Design                                          | **Lecture seule**, jamais importé ni copié : mesures, textes et états seulement |
| `prompts/`          | Prompts de la campagne Claude Design, puis prompt de chaque phase M1–M5 | —                                                                               |

**Ordre de priorité en cas de conflit (D86)** : `README.md` § 9 écarts > captures > code des
maquettes. Une information absente des trois se demande au porteur : on ne devine jamais un visuel
(`apps/mobile/CLAUDE.md`, règle 8).

`apps/mobile/design/mockups/` est dans `.prettierignore` (comme `apps/web/design/`) pour garder le
code exporté tel quel.

## 2. Règles de la campagne (D86)

- **Tous les écrans de la V1 avant M1**, en une seule campagne (D59 : périmètre).
- **Captures** :
  - tous les états sur **iPhone 6,1"** avec Dynamic Island (393 × 852 pt, zone sûre du haut
    59 pt, rendu @2x ou @3x) ;
  - sur **Android 412 × 915 dp**, **seulement ce qui diffère** : barre d'onglets, en-tête et
    retour, sheets, clavier ;
  - **texte à 200 %** sur les écrans clés : connexion, carnet, détail, formulaire.
- **VoiceOver et TalkBack** : ordre de lecture annoté sur chaque écran nominal (numéros sur la
  capture ou liste dans `pages/*.md`).
- **Un seul thème, sombre** (D17), **polices système** (D50).
- **Aucune valeur hors `@e-deep/design-tokens`** : une valeur manquante se propose pour
  `tokens.ts` et attend la validation du porteur (§ 3).
- **Données fictives seulement** (RGPD) : noms, sites, plongées et e-mails inventés.

## 3. Design tokens

**Source unique : `packages/design-tokens/src/tokens.ts`** (`@e-deep/design-tokens`, partagé avec
le web, D50). Ce README ne recopie aucune valeur. Côté app, `apps/mobile/src/theme/theme.ts` ne fait
que convertir les tokens (`theme`, `textVariant`) : 1 px CSS = 1 pt iOS = 1 dp Android.

Repris tels quels : `color` (surfaces `abyss` → `surface3`, échelle de texte, `accent` rare,
sémantiques), `space` (base 4), `radius`, `shadow` (chaînes `boxShadow`), `motion`, `opacity`,
`iconSize`, `layout.hitTarget`. Non repris : `font` (Geist, remplacé par les polices système),
`gradient` (dégradés CSS non convertis), `breakpoint`, `zIndex`.

**Valeurs propres au natif** : un groupe distinct `native` de `tokens.ts` (branches `ios` et
`android`), que le générateur SCSS du web ne lit pas (décision du porteur, 2026-12-22). La
proposition consolidée des cinq sessions est dans [`critique.md`](critique.md) § 3 ; elle est
dans `tokens.ts` (D92), lue par `apps/mobile/src/theme/` (`theme.size`, `nativeTextVariant`).
Aucune couleur nouvelle.

## 4. Nommage des captures

`NN-ecran[-etat]-<ios|android>[-200].png`, en minuscules ASCII, numéros du § 7 :

- `51-login-ios.png`, `51-login-error-ios.png`, `51-login-keyboard-android.png` ;
- `51-login-ios-200.png` (texte à 200 %) ;
- `10-dives-pending-ios.png`, `12-dives-filters-android.png`.

Une capture Android ou à 200 % n'existe que si le § 7 la prévoit.

## 5. Conventions natives (écarts avec le web)

- **Navigation** : barre d'onglets en bas (Carnet, Sites, Réglages), grand titre iOS, top app bar
  et navigation bar Material 3 sur Android. Ni sidebar, ni drawer, ni top bar web, ni tableau, ni
  pagination : listes virtualisées.
- **« Nouvelle plongée »** : bouton « + » dans l'en-tête du carnet sur iOS, FAB sur Android.
- **Zones sûres** : encoche ou Dynamic Island, indicateur d'accueil ; barre de statut claire.
- **Cibles** : 44 × 44 pt sur iOS, 48 × 48 dp sur Android, espacées.
- **Clavier** : le champ actif n'est jamais masqué ; clavier adapté au champ (décimal, e-mail) ;
  touche Retour « Suivant » puis « OK » ; barre « Enregistrer » au-dessus du clavier.
- **Gestes** : retour par glissement, tirer-pour-rafraîchir. **Aucune action accessible seulement
  par un geste** : tout balayage a son équivalent dans un menu visible.
- **Composants système** (alertes, feuilles d'actions, sélecteurs de date et d'heure, clavier) :
  rendus par l'OS ; la maquette en fixe le **contenu** (titre, message, libellés, action
  destructive), pas le dessin.
- **Typographie** : polices système (SF Pro, Roboto), chiffres en `tabular-nums`, sans monospace
  (écart assumé avec Geist Mono du web, D50).
- **États** : pressé au lieu de survol ; pas d'anneau de focus hors navigation au clavier externe.
- **Hors ligne d'abord** : tout se lit sans réseau ; la sync est visible sans bloquer la lecture.
  Aucune détection réseau (D56) : « hors ligne » n'apparaît que comme un échec de sync ou une carte
  indisponible.
- **Accent turquoise rare** : action principale, état actif. Rien d'autre.
- **État de la synchronisation** (critique § 1, problème 1) : un seul vocabulaire partout. Ligne du
  carnet « N en attente · M bloquées », la seconde partie en `warning` avec l'icône ; « À jour »
  seulement quand les deux sont nuls. Badge de carte et bandeau du détail : « À corriger » (refus
  `invalid` ou `invalid-reference`, corrigeable) ou « Refusée » (`failed`, seulement
  abandonnable). Sheet : « Bloquées » puis « En attente ».
- **Action destructive** (critique § 1, problème 4) : alertes et feuilles d'actions ne fixent que
  le contenu, le style `destructive` vient du système. Un bouton danger de l'app suit les planches
  S1 et ne se pose jamais sur `surface2` (§ 8).
- **Mouvement** : aucune animation essentielle ; « Réduire les animations » respecté.
- **Hors V1** (D59, plan § 10.3) : inscription, onboarding initial, dashboard et statistiques,
  dupliquer une plongée, gestion des binômes et fine des sites, connexions et propositions, export,
  changement de mot de passe, thème clair.

## 6. Navigation

```
Démarrage (50)
├─ Accès : Connexion (51) · Session expirée (52) · Onboarding requis (54)
└─ App
   ├─ Onglets : Carnet · Sites · Réglages
   │  ├─ Carnet → Détail (20) → Fiche de site (44)
   │  ├─ Sites (Carte ⇄ Liste) → Fiche de site (44) → Détail (20)
   │  └─ Réglages (70) → À propos (76)
   ├─ Modales plein écran : Nouvelle plongée (30), Modifier (38), Conflit (62),
   │  Suppression du compte (74)
   ├─ Modales bloquantes, sans fermeture : Re-consentement (71), Mise à jour requise (64)
   └─ Sheets : Filtres (12), Choix du site (32), Palanquée (34), Aperçu de site (41),
      Détail de la sync (61)
```

- **Retour** : iOS, chevron et titre précédent, glissement depuis le bord ; Android, flèche
  « up » et retour système (geste ou bouton). Une modale modifiée ne se ferme pas par glissement :
  le retour demande « Abandonner les modifications ? ».
- **État de la sync** : ligne compacte sous le grand titre du carnet, sheet de détail (61), badge
  sur chaque plongée en attente ou à corriger ; rien dans la barre d'onglets.
- **Liens profonds** : aucun en V1. Liens sortants seulement (web, politique de confidentialité,
  store).

## 7. Écrans et états

À compléter au handoff : colonne « Spec » (`pages/*.md`) et captures livrées. « Android » liste ce
qui diffère (§ 2) ; « 200 % » vaut pour la capture iOS.

### 0x · Fondations

| #   | Écran                     | États                                                                                 | Android                         | 200 % | Spec                              | Captures                                                 |
| --- | ------------------------- | ------------------------------------------------------------------------------------- | ------------------------------- | ----- | --------------------------------- | -------------------------------------------------------- |
| 00  | Direction visuelle native | Tokens appliqués, typo native, boutons, champs, cellules, puces, badges, sheet, toast | navigation bar, sheet, snackbar | non   | [fondations](pages/fondations.md) | `00-visual-direction-ios`, `00-visual-direction-android` |
| 01  | Coquille de navigation    | Barre d'onglets, en-tête grand titre, zones sûres                                     | navigation bar, top app bar     | non   | [fondations](pages/fondations.md) | `01-shell-ios`, `01-shell-android`                       |

### 5x · Accès et démarrage (redessinés, codés en M0)

| #   | Écran                | États                                                                                                                                                                                                                        | Android | 200 % | Spec                                      | Captures                                                                                                                                                                                                        |
| --- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 50  | Démarrage            | préparation ; « Démarrage impossible » + Réessayer                                                                                                                                                                           | —       | non   | [acces-reglages](pages/acces-reglages.md) | `50-startup-failed-ios`, `50-startup-ios`                                                                                                                                                                       |
| 51  | Connexion            | vide ; saisie (clavier) ; en cours ; identifiants refusés ; trop de tentatives (compte à rebours) ; réseau absent ; serveur indisponible ; « Effacer les données de cet appareil » toujours visible ; inscription sur le web | clavier | oui   | [acces-reglages](pages/acces-reglages.md) | `51-login-busy-ios`, `51-login-error-ios`, `51-login-ios-200`, `51-login-ios`, `51-login-keyboard-android`, `51-login-keyboard-ios`, `51-login-network-ios`, `51-login-rate-limited-ios`, `51-login-server-ios` |
| 52  | Session expirée      | connexion avec « tes N modifications sont gardées »                                                                                                                                                                          | —       | non   | [acces-reglages](pages/acces-reglages.md) | `52-session-expired-ios`                                                                                                                                                                                        |
| 53  | Autre plongeur       | dialogue d'effacement de l'ancien compte, avertissement si modifications en attente                                                                                                                                          | —       | non   | [acces-reglages](pages/acces-reglages.md) | `53-other-diver-ios`, `53-other-diver-pending-ios`                                                                                                                                                              |
| 54  | Onboarding requis    | message + lien vers le web                                                                                                                                                                                                   | —       | non   | [acces-reglages](pages/acces-reglages.md) | `54-onboarding-required-ios`                                                                                                                                                                                    |
| 55  | Connexion impossible | Réessayer, Se déconnecter                                                                                                                                                                                                    | —       | non   | [acces-reglages](pages/acces-reglages.md) | `55-session-unavailable-ios`                                                                                                                                                                                    |
| 56  | Données illisibles   | Réessayer, Se déconnecter                                                                                                                                                                                                    | —       | non   | [acces-reglages](pages/acces-reglages.md) | `56-data-unreadable-ios`                                                                                                                                                                                        |

### 1x, 2x · Carnet et détail (M1)

| #   | Écran               | États                                                                                                                       | Android                              | 200 % | Spec                                    | Captures                                                                                                                                                          |
| --- | ------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ----- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 10  | Carnet              | nominal (ligne de sync, puces de filtres, total, groupes par mois) ; plongée en attente, à corriger ; tirer-pour-rafraîchir | onglets, en-tête, FAB                | oui   | [carnet-detail](pages/carnet-detail.md) | `10-dives-android`, `10-dives-ios`, `10-dives-ios-200`, `10-dives-pending-ios`, `10-dives-refresh-ios`                                                            |
| 11  | Recherche           | champ actif, clavier, résultats surlignés                                                                                   | en-tête de recherche, clavier        | non   | [carnet-detail](pages/carnet-detail.md) | `11-dives-search-android`, `11-dives-search-ios`                                                                                                                  |
| 12  | Filtres et tri      | sheet : période, région, profondeur, gaz, palanquée, tri ; « Afficher N plongées »                                          | sheet                                | non   | [carnet-detail](pages/carnet-detail.md) | `12-dives-filters-android`, `12-dives-filters-ios`                                                                                                                |
| 13  | Aucun résultat      | puces conservées, retirer le filtre le plus restrictif, tout réinitialiser                                                  | —                                    | non   | [carnet-detail](pages/carnet-detail.md) | `13-dives-no-results-ios`                                                                                                                                         |
| 14  | Carnet vide         | un seul appel « Nouvelle plongée »                                                                                          | —                                    | non   | [carnet-detail](pages/carnet-detail.md) | `14-dives-empty-ios`                                                                                                                                              |
| 15  | Premier chargement  | synchronisation complète en cours ; échec + Réessayer                                                                       | —                                    | non   | [carnet-detail](pages/carnet-detail.md) | `15-dives-first-sync-error-ios`, `15-dives-first-sync-ios`                                                                                                        |
| 20  | Détail              | nominal (en-tête, mesures clés, déroulé, palanquée, équipement, conditions, notes) ; menu Modifier, Supprimer               | en-tête, retour, menu de débordement | oui   | [carnet-detail](pages/carnet-detail.md) | `20-dive-detail-android`, `20-dive-detail-ios`, `20-dive-detail-ios-200`, `20-dive-detail-menu-android`, `20-dive-detail-menu-ios`, `20-dive-detail-scrolled-ios` |
| 21  | Détail partiel      | « — » par valeur absente, un « Compléter » par section                                                                      | —                                    | non   | [carnet-detail](pages/carnet-detail.md) | `21-dive-detail-partial-ios`                                                                                                                                      |
| 22  | Plongée introuvable | message + retour au carnet                                                                                                  | —                                    | non   | [carnet-detail](pages/carnet-detail.md) | `22-dive-not-found-ios`                                                                                                                                           |
| 23  | Détail en attente   | bandeau « En attente de synchronisation » ; « À corriger » + accès au formulaire ; « Refusée » + abandon                    | —                                    | non   | [carnet-detail](pages/carnet-detail.md) | `23-dive-detail-invalid-ios`, `23-dive-detail-pending-ios`, `23-dive-detail-refused-ios`                                                                          |

### 3x · Formulaire et suppression (M2)

| #   | Écran                    | États                                                                                        | Android             | 200 % | Spec                              | Captures                                                                                        |
| --- | ------------------------ | -------------------------------------------------------------------------------------------- | ------------------- | ----- | --------------------------------- | ----------------------------------------------------------------------------------------------- |
| 30  | Nouvelle plongée         | vide (n° calculé, date du jour), « L'essentiel » ouvert, sections 2 à 6 repliées avec résumé | en-tête de modale   | oui   | [formulaire](pages/formulaire.md) | `30-dive-form-android`, `30-dive-form-ios`, `30-dive-form-ios-200`, `30-dive-form-sections-ios` |
| 31  | Saisie                   | champ numérique actif, pavé décimal, barre au-dessus du clavier                              | clavier             | non   | [formulaire](pages/formulaire.md) | `31-dive-form-keyboard-android`, `31-dive-form-keyboard-ios`                                    |
| 32  | Choix du site            | recherche, surlignage, nombre de plongées, « Créer le site « … » »                           | sheet               | non   | [formulaire](pages/formulaire.md) | `32-site-picker-android`, `32-site-picker-ios`                                                  |
| 33  | Création express de site | nom, région, type ; « Position à préciser »                                                  | clavier             | non   | [formulaire](pages/formulaire.md) | `33-site-quick-create-android`, `33-site-quick-create-ios`                                      |
| 34  | Palanquée                | binômes existants ou ajout par nom, rôles                                                    | sheet               | non   | [formulaire](pages/formulaire.md) | `34-team-picker-android`, `34-team-picker-ios`                                                  |
| 35  | Date et heures           | contenu des sélecteurs système ; durée liée aux heures                                       | sélecteurs Material | non   | [formulaire](pages/formulaire.md) | `35-dive-form-datetime-android`, `35-dive-form-datetime-ios`                                    |
| 36  | Erreurs                  | résumé + champs en erreur ; erreurs renvoyées par le serveur                                 | —                   | oui   | [formulaire](pages/formulaire.md) | `36-dive-form-errors-ios`, `36-dive-form-errors-ios-200`, `36-dive-form-server-errors-ios`      |
| 37  | Avertissements           | profondeur au-delà du niveau (non bloquant) ; pas de n° en double (§ 9)                      | —                   | non   | [formulaire](pages/formulaire.md) | `37-dive-form-warnings-ios`                                                                     |
| 38  | Modifier et quitter      | mode Modifier ; « Abandonner les modifications ? » ; toast « Plongée n° 128 enregistrée »    | —                   | non   | [formulaire](pages/formulaire.md) | `38-dive-form-discard-ios`, `38-dive-form-edit-ios`, `38-dive-saved-toast-ios`                  |
| 39  | Suppression              | confirmation destructive ; retour au carnet + toast                                          | —                   | non   | [formulaire](pages/formulaire.md) | `39-dive-delete-ios`, `39-dive-deleted-ios`                                                     |

### 6x · Synchronisation et conflits (M3)

| #   | Écran               | États                                                                                               | Android | 200 % | Spec                                                    | Captures                                                                                                         |
| --- | ------------------- | --------------------------------------------------------------------------------------------------- | ------- | ----- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 60  | Indicateur de sync  | à jour ; N en attente ; en cours ; resynchronisation complète ; échec + Réessayer                   | —       | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `60-sync-failed-ios`, `60-sync-full-ios`, `60-sync-pending-ios`, `60-sync-running-ios`, `60-sync-up-to-date-ios` |
| 61  | Détail de la sync   | sheet : dernière sync, en attente, bloqués (refusés, en échec) et leur action                       | sheet   | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `61-sync-details-android`, `61-sync-details-ios`                                                                 |
| 62  | Conflit             | version du serveur, ma version, champs différents ; Réappliquer ma version, Garder celle du serveur | —       | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `62-sync-conflict-ios`                                                                                           |
| 63  | Cas expliqués       | plongée supprimée ailleurs, site fusionné, modification abandonnée                                  | —       | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `63-sync-change-dropped-ios`, `63-sync-deleted-elsewhere-ios`, `63-sync-site-merged-ios`                         |
| 64  | Mise à jour requise | bloquant, modifications conservées, lien vers le store                                              | —       | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `64-update-required-ios`                                                                                         |

### 4x · Carte et sites (M4)

| #   | Écran            | États                                                       | Android          | 200 % | Spec                                                    | Captures                                                                         |
| --- | ---------------- | ----------------------------------------------------------- | ---------------- | ----- | ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 40  | Carte            | marqueurs avec compteur, attribution, bascule Carte / Liste | onglets, en-tête | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `40-sites-map-android`, `40-sites-map-ios`                                       |
| 41  | Aperçu d'un site | sheet repliée, dépliée                                      | sheet            | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `41-site-preview-android`, `41-site-preview-expanded-ios`, `41-site-preview-ios` |
| 42  | Carte hors ligne | état explicite, renvoi vers la liste                        | —                | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `42-sites-map-offline-ios`                                                       |
| 43  | Liste des sites  | nominal, recherche, vide                                    | —                | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `43-sites-list-empty-ios`, `43-sites-list-ios`, `43-sites-list-search-ios`       |
| 44  | Fiche de site    | nom, région, position ou « à préciser », mes plongées ici   | en-tête, retour  | non   | [synchronisation-sites](pages/synchronisation-sites.md) | `44-site-detail-android`, `44-site-detail-ios`, `44-site-detail-no-position-ios` |

### 7x · Compte et réglages (M5)

| #   | Écran                          | États                                                                                       | Android          | 200 % | Spec                                      | Captures                                                                                                                                                 |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------- | ---------------- | ----- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 70  | Réglages                       | compte, sync, session, à propos                                                             | onglets, en-tête | non   | [acces-reglages](pages/acces-reglages.md) | `70-settings-android`, `70-settings-ios`                                                                                                                 |
| 71  | Re-consentement                | texte en vigueur, case non pré-cochée, Accepter ; refuser = supprimer le compte ; bloquant  | —                | non   | [acces-reglages](pages/acces-reglages.md) | `71-consent-checked-ios`, `71-consent-ios`                                                                                                               |
| 72  | Déconnexion                    | confirmation ; avec N en attente : Synchroniser d'abord, Se déconnecter quand même, Annuler | —                | non   | [acces-reglages](pages/acces-reglages.md) | `72-sign-out-ios`, `72-sign-out-pending-ios`                                                                                                             |
| 73  | Déconnecter tous les appareils | confirmation, en cours, fait                                                                | —                | non   | [acces-reglages](pages/acces-reglages.md) | `73-sign-out-all-done-ios`, `73-sign-out-all-ios`                                                                                                        |
| 74  | Suppression du compte          | explication, mot de passe ressaisi, erreurs, en cours, fait                                 | clavier          | non   | [acces-reglages](pages/acces-reglages.md) | `74-delete-account-busy-ios`, `74-delete-account-done-ios`, `74-delete-account-error-ios`, `74-delete-account-ios`, `74-delete-account-keyboard-android` |
| 75  | Effacer les données            | confirmation (depuis la connexion), avertissement si modifications en attente               | —                | non   | [acces-reglages](pages/acces-reglages.md) | `75-wipe-device-ios`, `75-wipe-device-pending-ios`                                                                                                       |
| 76  | À propos                       | version, mentions, attributions, licences                                                   | en-tête, retour  | non   | [acces-reglages](pages/acces-reglages.md) | `76-about-android`, `76-about-ios`                                                                                                                       |

## 8. Accessibilité (WCAG 2.2 AA, VoiceOver, TalkBack)

- Contrastes AA des tokens (D21) : `textLow` pour les méta seulement, `textMuted` décoratif ou
  désactivé seulement ; une couleur n'est jamais le seul porteur d'un état (sync, erreur).
- Cibles ≥ 44 pt / 48 dp ; rôle, nom et état sur chaque élément interactif.
- Ordre de lecture = ordre visuel ; carte de plongée lue d'un seul tenant (« Plongée 127, 9 avril,
  Pointe de la Revellata, 32 mètres, 48 minutes, en attente de synchronisation »).
- Valeurs et unités lues ensemble (« 32 mètres », pas « 32 » puis « m »).
- Texte agrandi (200 %) : aucune hauteur fixe, aucune troncature d'une information essentielle,
  mesures qui passent à la ligne.
- Changements d'état de la sync annoncés ; erreurs du formulaire annoncées, focus sur la première.
- Modales et sheets : focus piégé, fermeture accessible (bouton, retour système) sauf modales
  bloquantes.
- Icônes décoratives masquées aux lecteurs d'écran ; boutons icône nommés.
- Règles de contraste issues de la critique (§ 2) : `textLow` jamais sur `surface3` (`textMed` au
  minimum) ; `danger` sur `dangerSoft` seulement au-dessus de `abyss`, `surface0` ou `surface1`,
  jamais de `surface2` (3,95:1) ; dans une sheet, bouton danger sur `surface1`.
- Liens en ligne (« Corriger », « Réessayer », « J'ai compris », « Abandonner cette
  modification ») et ligne de synchronisation : cible de 44 pt / 48 dp par la hauteur de la ligne
  ou `hitSlop`, sans grossir le dessin.
- Toast : 4 s au moins, prolongé tant que le lecteur d'écran lit l'annonce ; jamais d'action
  dedans.
- Ce qui ne grandit pas à 200 % (boutons de barre, onglets) : loupe de contenu d'iOS
  (`accessibilityShowsLargeContentViewer`).
- Bouton désactivé : la raison fait partie de son nom (« Accepter et continuer, coche d'abord la
  case »).

## 9. Écarts et points ouverts

Chaque écart entre captures, code des maquettes et règles du dépôt s'y consigne, avec sa résolution ;
ce paragraphe prime sur les captures et sur le code (§ 1).

- **Critique finale (2026-12-22)** : [`critique.md`](critique.md). Ses règles (§ 5 et § 8 de ce
  README) priment sur les captures antérieures ; les captures à refaire passent par la session S6
  ([`critique.md`](critique.md) § 4). Visibilité : qualificatif du web (`< 5` Faible, 5 à 14
  Moyenne, 15 à 24 Bonne, `≥ 25` Excellente) ; 12 m sur `23` est donc « Moyenne ». Mini-carte :
  160 de haut partout (décision du porteur), au lieu de 150 (S2) et 180 (S4).
- **S1, barre d'onglets iOS** : `01-shell-ios.png` montre un fond `surface0` et 62 pt. Avec les onglets
  natifs (D91), iOS 26 dessine lui-même le fond et la hauteur : seuls les libellés, l'ordre, les icônes
  et la teinte `accent` font foi.
- **S1, turquoise sur la profondeur** : seulement sur la plongée la plus profonde du carnet, jamais sur
  chaque carte.
- **S1, police des captures iOS** : Inter remplace SF Pro, non redistribuable. L'app utilise la police
  système (D50) ; les largeurs de texte peuvent différer un peu.
- **S1, gabarit iOS** : `01-shell-ios.png` est dessiné en 390 × 844 pt avec une Dynamic Island ;
  le gabarit est 393 × 852 pt à partir de S2. L'écart (3 pt de large, quelques points en haut) ne
  change pas S1 : l'en-tête suit la zone sûre réelle.
- **S1, tokens proposés** : échelle typographique, hauteurs et opacité pressée de
  [`pages/fondations.md`](pages/fondations.md) § 1, à faire entrer dans `tokens.ts` avant M1.
- **S2, numéro de plongée** : « n° 127 » partout, cartes et détail, jamais « #127 ».
- **S2, turquoise sur la profondeur** : même règle que S1 dans le détail ; seulement avec « Ton record
  personnel ».
- **S2, ligne de synchronisation** : avec un élément bloqué, « 2 en attente · 1 à corriger », la seconde
  partie en `warning` avec l'icône d'avertissement, jamais la couleur seule. État ajouté au badge des
  planches S1.
- **S2, motif de « À corriger » (23)** : un refus que seul le serveur peut faire (« Un membre de la
  palanquée n'existe plus dans ton carnet. »), jamais une erreur que le formulaire détecte déjà.
- **S2, carnet vide (14)** : le bouton dit « Enregistrer ma première plongée » ; le « + » disparaît.
- **S2, premier chargement (15)** : nombre de plongées reçues et barre indéterminée, sans pourcentage :
  le contrat de sync ne donne pas de total.
- **S2, captures hautes** : `10-dives-pending-ios`, `10-dives-ios-200`, `20-dive-detail-scrolled-ios`,
  `20-dive-detail-ios-200` et `21-dive-detail-partial-ios` déroulent tout le contenu ; à l'écran, la
  liste défile sous la barre d'onglets.
- **S2, tokens proposés** : [`pages/carnet-detail.md`](pages/carnet-detail.md) § 1, avec ceux de S1.
- **S3, numéro de plongée (30, 37)** : calculé selon la date (D26), donc en lecture seule avec « Calculé
  selon la date ». L'avertissement « Le n° 127 existe déjà » du brief n'est pas dessiné.
- **S3, « Déroulé » (30)** : « Paliers de décompression » et « Plongée successive » sont des
  interrupteurs seuls. Le détail des paliers (D-16) et l'intervalle de surface (D-17) ne sont pas
  enregistrés : ni champs, ni « Ajouter un palier ». L'intervalle reste une proposition en texte
  (« Proposé : 3 h 30 après la n° 127 »). « Paliers respectés », absent du brief, est gardé.
- **S3, refus du serveur sur la palanquée (36)** : `422 invalid-reference` ne dit pas quel membre manque.
  Message générique « Un membre de la palanquée n'existe plus : retire-le ou choisis-en un autre. », et
  la ligne du membre disparu porte « Introuvable », sans nom.
- **S3, action principale** : seule la barre collante est en turquoise ; « Enregistrer » dans l'en-tête
  reste neutre. La barre collante disparaît quand un clavier ou un sélecteur est ouvert.
- **S3, captures hautes** : `30-dive-form-ios`, `30-dive-form-ios-200`, `30-dive-form-sections-ios`, les
  trois `36-*`, `37-dive-form-warnings-ios` et `38-dive-form-edit-ios` déroulent tout le contenu.
- **S3, tokens proposés** : [`pages/formulaire.md`](pages/formulaire.md) § 1, avec ceux de S1 et S2.
- **S4, élément refusé (61)** : seulement « Abandonner cette modification », avec confirmation. Un refus
  renvoyé tel quel reçoit la même réponse : « Réessayer » reste sur l'échec global (60).
- **S4, conflit (62)** : « modifiée ailleurs pendant que tu la modifiais ici », car le serveur ne dit pas
  d'où vient la modification. Deux blocs superposés. La version du serveur est déjà affichée dans l'app,
  la version locale est gardée en brouillon ; fermer la modale repousse le choix.
- **S4, groupes de sites (40)** : la bulle d'un groupe compte les sites, comme sur le web (« 5 sites ici.
  Zoomer pour les voir » pour le lecteur d'écran), et un appui agrandit la carte. Un site seul garde son
  nombre de plongées.
- **S4, fond de carte (40, 41, 44)** : OpenFreeMap (D96) ; la mention devient « OpenFreeMap © OpenMapTiles
  Data from OpenStreetMap ». Le dessin de la carte est simplifié, il ne fait pas foi.
- **M4, carte (40 à 42)** : l'en-tête « Sites » et « Carte / Liste » sont dessinés par l'app, dans les deux vues. L'aperçu
  s'arrête à la barre d'onglets, qui reste visible (la maquette la couvre). Il se déplie par la poignée, d'un glissement
  ou d'un appui. Le nom du site reste à côté de son marqueur après la fermeture de l'aperçu, du côté qui a le plus
  de place. Contour du marqueur : 2 (`avatarRing`), pas 1,5. Pas de « Réessayer » sur la 42 : la carte réessaie seule.
- **M4, texte sans maquette (à valider)** : « Aucun site sur la carte », « Ajoute les coordonnées de tes sites sur le web
  pour les voir sur la carte. », « Voir la liste », quand aucun site n'a de position.
- **S4, cas expliqués (63)** : un avis en haut du Carnet, gardé jusqu'à « J'ai compris ». Une plongée
  absente est nommée par son site et sa date, jamais par son numéro (calculé, D26).
- **S4, capture en plus** : `44-site-detail-no-position-ios`. `44-site-detail-ios` et
  `44-site-detail-android` déroulent tout le contenu.
- **S4, tokens proposés** : [`pages/synchronisation-sites.md`](pages/synchronisation-sites.md) § 1.
- **S5, session expirée (52)** : la maquette suit le plan (fondations, § 2.5) : données et file gardées,
  masquées jusqu'à la reconnexion. Livré en M2, lot 1. Textes ajoutés : « tes données sont gardées sur
  l'appareil » (aucune modification, ou nombre inconnu) et « ta modification est gardée… » (une seule).
- **S5, autre compte (53)** : la maquette demande avant d'effacer (livré en M2, lot 1). L'ancien compte
  n'est jamais nommé.
- **M2, connexion impossible (55)** : porte aussi la note de `56` sur les données effacées, car la base peut
  garder des modifications.
- **M2, textes sans maquette** : « Tout n'a pas pu être synchronisé. Réessaie, ou déconnecte-toi quand
  même. » (72, après « Synchroniser d'abord ») ; « L'effacement n'a pas abouti. Réessaie. » (75) ; « Les
  modifications non synchronisées seront perdues. » (nombre inconnu). Android : trois boutons au plus, à
  l'ordre du système.
- **S5, nouvel accord (71)** : « Se déconnecter » en lien discret sous « Refuser », comme sur le web.
  « Refuser » ouvre la suppression du compte (74), il ne supprime rien tout seul. La synchronisation est
  en pause : avec des modifications en attente, la confirmation n'a pas « Synchroniser d'abord ».
- **S5, pages légales (71, 76)** : ouvert. La politique de confidentialité et les mentions légales du web
  sont provisoires ; leur texte doit exister avant tout nouvel accord et avant les stores.
- **S5, inscription (51)** : tant qu'elle est fermée (D39, D75), « Pas encore de compte ? Les inscriptions
  ouvriront bientôt sur edeep-diving.com. », sans lien. Le lien vers le web revient à l'ouverture.
- **S5, logo (50, 51, 76)** : logo « edeep-diving » retenu le 2026-12-21, symbole seul au démarrage.
- **S5, alertes** : le bouton destructif est sur `surface1`, pas `dangerSoft`, pour le contraste.
- **S5, captures hautes** : `51-login-ios-200`, `70-settings-ios` et `70-settings-android` déroulent tout
  le contenu.
- **S5, tokens proposés** : [`pages/acces-reglages.md`](pages/acces-reglages.md) § 1.
- **S6, corrections de la critique** ([`critique.md`](critique.md) § 4) : `10-dives-pending-ios`,
  `21-dive-detail-partial-ios`, `23-dive-detail-invalid-ios`, `30-dive-form-ios`, `-android` et `-ios-200`,
  `38-dive-saved-toast-ios`, `60-sync-pending-ios`, `70-settings-*` et `75-wipe-device-ios` sont refaites ;
  `23-dive-detail-refused-ios` est nouvelle. Le code refait remplace l'ancien dans `mockups/s2` à `s5`.
  Ces captures remplacent les entrées S2 « ligne de synchronisation » et « motif de « À corriger » », et
  l'entrée S3 « numéro de plongée ».
- **S6, plongée refusée (23)** : icône `cloud-alert` en `warning`, sans « Compléter » : une modification
  refusée peut seulement être abandonnée.
- **S6, captures non refaites** : hors de la liste de la critique, elles montrent encore l'ancien dessin,
  et les règles des § 5 et § 9 priment. Champ « N° de plongée » sur `31` à `37`, `38-dive-form-edit-ios`
  et `38-dive-form-discard-ios` ; groupe « Appareil » derrière les alertes `72` et `73-sign-out-all-ios` ; « 3 en attente »
  sans les bloquées derrière la sheet `61` et sur `72-sign-out-pending-ios` ; icône « Refusée » en `danger`
  sur `61`.
- **M1, lot 3 : éléments masqués** (2026-12-28) : « + », bouton du carnet vide (14), chevron de la ligne de
  sync, onglet Sites, tri et recherche ; Réglages (70) réduits à « Se déconnecter ». Chacun arrive avec
  sa fonction (plan de l'app, M1). Les cartes ne sont pas encore des boutons (détail : lot 5).
- **M1, lot 3 : textes** : le carnet vide (14) renvoie au web, faute de saisie dans l'app avant M2
  (« Ajoute ta première plongée sur edeep-diving.com : elle s'affichera ici. »). Une durée est lue avec
  ses unités (« 1 heure 40 minutes »). Carnet local illisible : pas de maquette, textes de l'écran
  « Données illisibles » avec « Réessayer ».
- **M1, lot 3 : palanquée d'une carte** : 4 avatars au plus, comme sur le web ; au-delà, 3 puis « +N ».
- **M1, lot 3 : grand titre iOS** : dessiné par le système, sans fond (iOS 26 le masque sinon) ; il ne
  grandit pas avec le texte.
- **M1, lot 4 : recherche (11)** : la barre est dessinée par l'app sur les deux plateformes, selon les
  captures. Celle du système a été essayée : sur Android elle se rouvre seule et n'a pas de flèche de
  retour, sur iOS elle replie le grand titre et passe avant la ligne de sync. Les onglets restent
  sous le clavier. Les puces de raccourci disparaissent pendant la recherche ; les filtres actifs
  restent affichés.
- **M1, lot 4 : filtres et tri (12)** : brouillon appliqué par « Afficher N plongées » seulement, comme
  sur le web ; fermer l'abandonne. « Réinitialiser » garde le tri et la recherche. Profondeur par pas de
  5 m (visée au doigt), bornes séparées d'un pas au moins ; poignée iOS de 40 × 24 (échelle
  d'espacement) au lieu de 38 × 24. Pas de poignée de sheet sur Android : elle ne se tire pas.
- **M1, lot 4 : liste** : triée par profondeur ou par durée, elle n'a plus de mois et chaque date porte son
  année. Le turquoise reste sur la plongée la plus profonde du carnet, jamais de la sélection.
  Aucun résultat (13) : icône de recherche simple, sans croix (absente de la table des icônes).
- **M1, lot 5 : détail (20, 21)** : lecture seule. Sans mini-carte ni accès à la
  fiche du site (chevrons) : M4. L'heure d'immersion est toujours connue, donc le déroulé garde ses
  trois heures et sa barre même sur une plongée partielle. « Paliers à vérifier » en `warning` quand les
  paliers n'ont pas été respectés, comme sur le web. À partir de 150 % de texte, mesures et plongées
  voisines passent sur une colonne. Le numéro est lu avec le titre, après la date (ordre visuel).
- **M1, lot 5 : plongée voisine** : elle remplace la plongée affichée ; « Retour » mène d'où l'on vient (carnet, ou fiche du
  site depuis le M4).
- **M1, lot 5 : introuvable (22)** : icône de recherche simple, comme en 13.
- **M2, lot 2 : plongée pas encore sur le serveur (10, 23)** : une plongée
  bloquée peut être supprimée. « Corriger » et « Abandonner cette modification » : livrés au lot 5.
- **M2, lot 2 : sans maquette** : état « Modifiée ailleurs » (« Tu vois la version du serveur : ta
  modification ou ta suppression n'a pas été appliquée. »), jusqu'à l'écran de conflit du M3 ; nom
  provisoire « Site à synchroniser » d'un site pas encore reçu.
- **M2, lot 2 : menu « … »** : « Modifier » (lot 5), puis « Supprimer ». Celui d'iOS est du système ; celui
  d'Android est dessiné par l'app (celui d'Expo Router demande `@expo/ui`).
- **M2, lot 3 : nouvelle plongée (30 à 37)** : « L'essentiel » seul, sans pastille « 1 »
  (sections 2 à 6 : lot 4). La durée n'a pas d'étoile mais reste exigée.
- **M2, lot 3 : quitter (38)** : le message de la maquette (« Ton brouillon reste sur cet appareil. »)
  contredit le choix du porteur : « Quitter » supprime le brouillon, l'alerte dit donc « Ta saisie et son
  brouillon seront supprimés. », bouton destructif.
- **M2, lot 3 : site (32, 33)** : sans maquette, « Créer un site » quand rien n'est cherché ; aucune
  création proposée quand un site porte déjà exactement ce nom.
- **M2, lot 3 : sans maquette** : échec de l'enregistrement local (« L'enregistrement n'a pas abouti »,
  « Ta saisie est toujours là. Réessaie. »).
- **M2, lot 3 : sélecteurs (35)** : ceux du système. Sur Android, sans titre ; sombres, comme les alertes,
  même quand le téléphone est en clair (M6, lot 2).
- **M2, lot 4 : sections 2 à 6 (30)** : replier une section retire ses champs de l'écran, la saisie reste.
  « Autre » (gaz) ouvre un champ « % O₂ » (« Nitrox : 22 à 40 % »). Mer : « Peu agitée », libellé partagé
  avec le web, au lieu de « Belle ». Aucune suggestion de structure ni d'espèce.
- **M2, lot 4 : choix dans une liste (niveau, météo)** : feuille d'actions du système sur iOS, dialogue de
  l'app sur Android.
- **M2, lot 4 : palanquée (34)** : la sheet reste ouverte après l'ajout d'un plongeur connu (« Ajouté »).
  Sans maquette : étape « Nouveau plongeur » (prénom, nom), sur le modèle de `33` ; elle ferme la sheet. Le
  plongeur lui-même est affiché par son prénom seul.
- **M2, lot 4 : touche « ± »** : dans la barre au-dessus du clavier, pour les températures seulement, lue
  « Changer de signe ».
- **M2, lot 5 : corriger (23, 36)** : le bandeau dit ce qui est à corriger quand c'est une seule chose, sinon
  « Le serveur a refusé plusieurs valeurs de cette plongée. ». Quand le serveur ne dit pas lequel du site
  ou de la palanquée n'existe plus, les deux champs le disent au conditionnel (« n'est peut-être plus »).
  Les sections à corriger sont ouvertes.
- **M2, lot 5 : refusée (23)** : ni « Modifier » ni « Compléter », seulement abandonner ou supprimer. Sans
  maquette : une nouvelle plongée refusée n'a pas de version du serveur où revenir ; elle se modifie ou
  se supprime (« Le serveur a refusé cette plongée. Elle n'est que sur ce téléphone. »). Sans maquette aussi : échec de
  l'abandon (« L'abandon n'a pas abouti », « Ta modification est toujours là. Réessaie. »), et version du
  serveur absente de l'appareil (« La version du serveur reviendra à la prochaine synchronisation. »).
- **M2, lot 5 : « Compléter » (21)** : sur une section qui montre au moins un « — » ; « Conditions » compte
  aussi l'eau au fond et la visibilité, « Notes et observations » seulement si rien n'est saisi ; jamais sur la palanquée.
- **M2, lot 5 : modifier (38)** : pas de champ « N° de plongée », le numéro est calculé. Après
  l'enregistrement, retour au détail avec le message « Plongée n° X enregistrée ».
- **M3, lot 1 : détail de la sync (61)** : sans maquette, « Suppression » (en attente) ; « Suppression refusée par
  le serveur. L'abandonner remet la version du serveur. » ; « Modifiée ailleurs. Ta modification ou ta suppression
  n'a pas été appliquée. » et nouvelle plongée refusée, avec « Voir la plongée » ; « Le serveur a refusé plusieurs valeurs. » ; « Certaines
  modifications n'ont pas pu être lues. » ; « Échec de la synchronisation » sous la date. Une plongée sortie du
  carnet est nommée par son site et sa date. « Synchroniser maintenant » est masqué quand l'app est trop
  ancienne.
- **M3, lot 2 : conflit (62)** : ouvert par « Choisir une version », depuis le détail de la sync (même sheet) et
  depuis le bandeau de la fiche (remplace « Voir la plongée » de 61). Bouton secondaire de l'app, avec son contour.
  Suppression en conflit : « … a été modifiée ailleurs, alors que tu l'as supprimée ici. », la version du serveur
  montre date, profondeur et durée, la mienne « Plongée supprimée ». Sans maquette : « Aucune différence à
  afficher. » ; « Niveau donné à Prénom Nom » (dans « Ma version » seulement, l'appareil ne connaît plus le niveau
  du serveur) ; « N membre(s) à synchroniser » dans la palanquée ; « Ta version n'a pas pu être lue. » ; « Il n'y a
  plus rien à choisir. » ; alerte « Ton choix n'a pas abouti », « Les deux versions sont toujours là. Réessaie. » ;
  annonces « Ta version est réappliquée », « Version du serveur gardée », « Les versions ont changé, rien n'a été
  fait ». Pas d'heure sous « Ma version » pour un conflit d'avant ce lot.
- **M3, lot 3 : avis (63)** : la ligne d'état dit « À jour », comme sur la maquette. Un avis par plongée, masqués
  pendant une recherche. Sans maquette : suppression faite des deux côtés (« … a été supprimée ailleurs : tu l'avais
  aussi supprimée ici. ») ; site ou date inconnus, omis ; alerte « L'avis n'a pas pu être retiré », « Réessaie. » ;
  déconnexion quand il ne reste qu'un avis à lire (« Une modification n'a pas pu être appliquée : lis l'avis en haut
  du Carnet, ou déconnecte-toi quand même. »). Remplace « Supprimée ailleurs » dans 61.
- **M3, lot 3 : app trop ancienne (64)** : dans l'onglet Carnet, onglets visibles, « J'ai compris » pour revenir au
  carnet ; « Mettre à jour » masqué jusqu'à la publication. Sans modification en attente : « Ton carnet reste sur
  l'appareil. » Avant le premier téléchargement : ni cette phrase ni bouton. Icône absente de la critique § 3.4 :
  `square.and.arrow.down`, `download`.
- **M5, lot 1 : réglages (70)** : « Mentions, attributions et licences » plus tard
  (plan, M5) ; version sans numéro de build. Avant le premier téléchargement, pas de ligne « État ». Sans maquette :
  app trop ancienne avant ce téléchargement, son message à la place de la synchronisation.
- **M5, lot 1 : tous les appareils (73)** : sans maquette, avec des modifications en attente, « Synchroniser d'abord »,
  « Tout déconnecter quand même », « Annuler » ; échec, « La déconnexion de tes appareils n'a pas abouti. Vérifie ta
  connexion, puis réessaie. »
- **M5, lot 2 : suppression du compte (74)** : la raison du bouton désactivé est dans son nom (§ 8) ; « Ton carnet » sans
  nombre s'il est vide ou pas encore téléchargé en entier ; au clavier, l'écran défile jusqu'au bouton. Sans maquette :
  réponse jamais reçue, « E-Deep n'a pas confirmé la suppression : ton compte est peut-être déjà supprimé. Réessaie. » ;
  sur la connexion ensuite, « Données de cet appareil effacées », « La suppression de ton compte n'a pas été
  confirmée. Si tu peux encore te connecter, il existe toujours. »
- **M5, connexion (51)** : un mot de passe refusé vide le champ, les autres échecs le gardent (captures). Le bouton en
  attente se nomme « Se connecter, attends avant de réessayer » (§ 8). L'écran remonte au message. Marges du logo aux
  tokens les plus proches (48 / 24 au lieu de 44 / 28 sur iOS), réduites sur Android et en texte agrandi, pas à
  l'ouverture du clavier. Sans maquette : « Impossible d'ouvrir le navigateur », « Va sur edeep-diving.com pour
  retrouver l'accès à ton compte. »
- **M5, lot 3 : nouvel accord (71)** : « Refuser » garde le contour du bouton secondaire de l'app. En texte agrandi, les
  actions suivent le texte au lieu d'être fixées en bas. Sans maquette : bouton occupé « Enregistrement… » ; échecs
  dans le bandeau de la connexion, au-dessus du bouton, avec ses textes ; « La politique vient encore de changer.
  Relis-la avant d'accepter. » ; pas de navigateur, « La politique est sur edeep-diving.com/privacy. »
- **M5, lot 3 : à finir sur le web (54)** : bouton vers la connexion du web, qui mène à l'étape restante. Sans maquette :
  politique plus récente que l'app, même écran avec « Notre politique a changé » et « Relis-la et confirme ton accord sur
  edeep-diving.com pour continuer à utiliser ton carnet. Reviens ici ensuite. » ; pas de navigateur, « Va sur
  edeep-diving.com pour continuer. » ; vérification en échec au retour du web, bandeau de la connexion et « Réessayer ».
- **M4, lot 1 : sites (43)** : pas de choix « Carte / Liste » avant la carte (lot 2). Sans maquette : groupe « Sans
  région » en dernier, pour les sites sans région ni localité ; recherche sans résultat, « Aucun site trouvé »,
  « Aucun de tes sites ne correspond à « … ». » et « Effacer la recherche ». Un nom proche est trouvé malgré une faute.
- **M4, lot 1 : fiche (44)** : profondeur max ici en turquoise seulement si c'est le record du carnet entier, sinon datée. Sans plongée, pas de
  chiffres. Sans maquette : « Site introuvable », « Ce site n'existe plus : il a été supprimé, ou fusionné avec un
  autre, sur le web. », « Retour aux sites » (« Retour au carnet » depuis le Carnet).
- **M4, lot 1 : détail (20)** : le titre ouvre la fiche du site, avec un chevron ; pas tant que le site n'est pas reçu.
  Une plongée ouverte depuis l'onglet Sites y reste : plongées voisines, retour, modification, suppression.
- **M4, lot 3 : mini-cartes (20, 44)** : le vrai fond de carte, mention OpenFreeMap entière, à gauche. Sans maquette :
  sans réseau, pas de mini-carte (les coordonnées et le nom restent) ; pendant le chargement, un cadre vide. Détail :
  la ligne du site ouvre sa fiche ; pas de mini-carte pour un site sans position.
- **M4, lot 3 : site fusionné (63)** : un avis par site, sous ceux des plongées, masqués pendant une recherche. Sans
  maquette : aucune plongée sur le site gardé, le message s'arrête à « … sur le web. ». « Voir le site » garde l'avis.
- **Démarrage (50)** : le symbole reste aussi affiché pendant la lecture de la session, à la place d'un écran vide.
- **M6, lot 1 : ce que disent les lecteurs d'écran** : sur iOS, React Native dit « checkbox », « checked », « radio button »,
  « expanded » et « busy » en anglais. L'app dit à la place, en français et sur iOS seulement, « case cochée », « développée »
  ou « réduite », « en cours » ; un segment y est un bouton sélectionné. Android garde les rôles du système.
- **M6, lot 1 : sélecteurs de site et de plongeur (33, 34)** : « Créer » et « Ajouter » sont dans l'en-tête de la sheet et se
  lisent après son titre, pas en dernier ; ils passent dessous quand le texte est agrandi ou l'écran étroit (375 pt). À 200 %, le nombre de
  plongées passe sous le nom.
- **M6, lot 1 : recherche (11)** : le nom trouvé est en `textHigh` sur son fond, `textLow` y étant illisible (3,64:1).
- **M6, lot 2 : choix segmenté (12, 40)** : le segment choisi porte une coche, comme les filtres : son fond seul (1,69:1) ne
  suffisait pas à le reconnaître.
- **M6, lot 2 : portrait seulement** : choix du porteur pour la V1, écart assumé avec WCAG 1.3.4.
- **Boutons partagés** : un bouton occupé garde ses couleurs ; désactivé, le bouton principal passe sur `surface1` avec
  un libellé `textMed`, pas `textMuted` (`71`), car ce libellé porte parfois l'attente (`51`).
- **Texte agrandi** : les icônes gardent leur taille sur les deux plateformes (critique, A6).
- **M1, lot 3 : Android** : les couleurs de la barre d'onglets sont fixées par l'app (sinon Material prend
  celles de l'appareil, claires).
