# Critique finale des maquettes mobiles

Relecture des cinq sessions Claude Design (S1 à S5, PR #74 à #78) avant M1 : 108 captures, les pages
de `pages/` et le § 9 du `README.md`. Grilles : skills `designing-ui-ux` (7 axes, lois UX) et
`auditing-accessibility` (WCAG 2.2, P0 à P3).

Ce document ne remplace pas les maquettes : il dit ce qui doit changer avant ou pendant le codage.
Une correction visuelle passe par la session S6 de Claude Design (§ 4), une correction de texte par
les pages de spec.

## 1. Design

### Synthèse

Les maquettes forment un ensemble cohérent et fidèle aux conventions de chaque plateforme. Les
problèmes viennent surtout des raccords entre sessions : l'état de la synchronisation et l'aspect
des actions destructives ont été tranchés en S3, S4 ou S5 sans que les captures antérieures suivent.

### Points forts

- **Conventions natives** (loi de Jakob) : grand titre iOS et barre d'application Material 3,
  retour par chevron et flèche, menu de débordement, sheets à poignée, alertes au contenu système,
  barre au-dessus du clavier (Précédent, Suivant, OK).
- **Une seule action primaire par zone** (effet Von Restorff) : le turquoise est réservé au bouton
  principal et à la profondeur record. « Enregistrer » de l'en-tête du formulaire reste neutre, et
  il reste le seul accessible quand le clavier masque la barre collante : le doublon est justifié.
- **Hors ligne d'abord rendu visible** : ligne de synchronisation sous le titre, badge par plongée,
  bandeau sur le détail, sheet de détail, conflit qui ne perd rien (« Rien n'est perdu tant que tu
  n'as pas choisi »), cas abandonnés expliqués par site et date, jamais par numéro.
- **Formulaire** (charge cognitive, Hick) : une page, « L'essentiel » ouvert, sections repliées avec
  résumé et pastille d'état, résumé d'erreurs avec liens vers les champs, messages qui disent quoi
  faire, durée calculée depuis les heures.
- **États de données** : carnet vide, premier chargement, échec du premier chargement, aucun
  résultat, détail partiel, plongée introuvable, carte hors ligne, liste de sites vide.
- **Actions destructives à forte friction** : suppression du compte avec inventaire de ce qui
  disparaît et mot de passe ressaisi ; déconnexion avec modifications en attente qui propose
  d'abord « Synchroniser d'abord ».

### Problèmes

#### 🔴 Critique

1. **L'état de la synchronisation ne dit pas la même chose selon l'écran.**
   - Axe : cohérence, retour visuel.
   - Constat : le carnet (`10-dives-pending-ios`, S2) affiche « 2 en attente · 1 à corriger » ;
     la sheet (`61-sync-details-ios`, S4) compte « Bloquées · 2 » : n° 124 « À corriger » et
     n° 122 « Refusée par le serveur ». Une plongée refusée (`failed`) n'a ni badge de carte ni
     place dans la ligne du carnet : elle n'est visible que dans la sheet.
   - Loi ou pattern : similarité, visibilité de l'état du système (heuristique 1 de Nielsen).
   - Impact : une modification refusée reste invisible depuis le carnet ; le plongeur croit son
     carnet synchronisé alors qu'une plongée ne partira jamais.
   - Correction : un seul vocabulaire et un seul compte partout.
     - Ligne du carnet : « 3 en attente · 2 bloquées », la seconde partie en `warning` avec
       l'icône ; « À jour » seulement quand les deux comptes sont nuls.
     - Badge de carte et bandeau du détail : « À corriger » (refus `invalid` ou
       `invalid-reference`, corrigeable dans le formulaire) ou « Refusée » (`failed`, seulement
       abandonnable), les deux en `warning` avec icône.
     - Sheet : sections « Bloquées » et « En attente », comme aujourd'hui.

#### 🟠 Important

2. **Deux actions qui font la même chose dans les Réglages.**
   - Axe : charge cognitive.
   - Constat : `70-settings-ios` propose « Effacer les données de cet appareil » (Appareil) et
     « Se déconnecter » (Session). Les deux effacent tout l'appareil et ramènent à la connexion
     (`75-wipe-device-ios` : « il faudra te reconnecter »).
   - Loi ou pattern : loi de Hick, modèle mental (deux libellés font croire à deux effets).
   - Impact : le plongeur hésite, ou choisit « Effacer » en croyant garder sa session.
   - Correction : retirer « Effacer les données de cet appareil » des Réglages ; le garder sur la
     connexion (`51`, `52`), où il sert quand on ne peut plus se connecter. La déconnexion porte
     déjà l'avertissement des modifications en attente (`72-sign-out-pending-ios`).

3. **Le motif de refus de la palanquée n'est pas le texte retenu.**
   - Axe : cohérence.
   - Constat : `23-dive-detail-invalid-ios` (S2) dit « Un membre de la palanquée n'existe plus dans
     ton carnet. Ta saisie est gardée. » ; S3 (`36-dive-form-server-errors-ios`) et S4 (`61`) ont
     retenu « Un membre de la palanquée n'existe plus : retire-le ou choisis-en un autre. ».
   - Loi ou pattern : similarité ; un message d'erreur dit quoi faire.
   - Correction : reprendre le texte retenu sur `23`, et garder « Ta saisie est gardée. » après.

4. **Trois styles pour le bouton destructif.**
   - Axe : cohérence.
   - Constat : feuille d'actions de suppression (`39`, S3) sur fond `dangerSoft` ; alertes de S5
     (`72`, `73`, `75`) sur `surface1` avec texte `danger` ; bouton de `74` sur `dangerSoft`.
   - Précision : alertes et feuilles d'actions sont dessinées par le système (iOS : style
     `destructive`, texte rouge ; Android : bouton texte du dialogue). Leur fond sur la maquette
     n'a pas d'effet ; seul compte le style du bouton de l'app (`74`, planches S1).
   - Correction : une règle unique au README : alertes et feuilles d'actions = contenu seulement,
     style `destructive` du système ; bouton de l'app = le bouton danger des planches S1, avec le
     contraste vérifié au § 2.

#### 🟡 Mineur

5. **Toast et bandeau répètent la même chose** (`38-dive-saved-toast-ios`) : « Plongée n° 128
   enregistrée · en attente de synchronisation » au-dessus du bandeau « En attente de
   synchronisation ». Loi : rasoir d'Occam. Correction : toast « Plongée n° 128 enregistrée ».
6. **Le n° de plongée ressemble à un champ** (`30`) : en lecture seule, il garde le cadre d'un champ
   avec cadenas, ce qui le fait passer pour un champ désactivé. Pattern : affordance. Correction :
   l'afficher en texte (« n° 128 · calculé selon la date »), comme dans l'en-tête.
7. **« Compléter » répété** sur le détail partiel (`21-dive-detail-partial-ios`) : une quinzaine de
   liens identiques. Loi : charge cognitive. Correction : un seul « Compléter » par section, en
   en-tête, qui ouvre le formulaire sur cette section ; « — » pour chaque valeur absente.
8. **Qualificatif de visibilité** : 12 m est « Bonne » sur `23`, alors que l'échelle du web
   (`apps/web/design/pages/formulaire-plongee.md`, hypothèse non confirmée) donne « Moyenne » de 5 à
   14 m. Correction : reprendre cette échelle, écrite au § 9 du README.

### Recommandations prioritaires

1. Unifier l'état de la synchronisation (problème 1) : c'est le cœur de M3, et une plongée refusée
   ne doit jamais être invisible depuis le carnet.
2. Retirer « Effacer les données de cet appareil » des Réglages (problème 2).
3. Écrire au README la règle du bouton destructif et recaler le texte de `23` (problèmes 3 et 4).

## 2. Accessibilité

### Synthèse

| Métrique                  | Valeur                                                      |
| ------------------------- | ----------------------------------------------------------- |
| Score                     | 87/100, grade B                                             |
| Conformité WCAG 2.2 visée | AA, conditionnelle (à confirmer sur appareil)               |
| Findings                  | P0 : 0 · P1 : 0 · P2 : 3 · P3 : 4                           |
| Verdict                   | Accessible ; règles à écrire avant M1, aucun redessin lourd |

Contrastes recalculés depuis `packages/design-tokens/src/tokens.ts` (les couleurs `*Soft`, `line*`
et `chipFill` composées sur leur fond réel). Les ordres de lecture des cinq pages de spec ont été
relus ; ils sont complets.

### Points forts

- **Ordres de lecture écrits pour chaque écran** (106 sections) : titre d'abord, focus qui entre
  dans chaque sheet et alerte et revient au titre après une suppression, contenu derrière une alerte
  ignoré (SC 1.3.2, 2.4.3).
- **Changements d'état annoncés sans voler le focus** : synchronisation en cours puis à jour,
  nombre de résultats après une pause de saisie, nombre de plongées du bouton des filtres,
  compte à rebours du 429 annoncé une seule fois (SC 4.1.3).
- **Erreurs** : résumé annoncé qui reçoit le focus, liens vers les champs, erreur liée au champ
  dans son nom (« Pression fin, 210 bars, erreur… »), section en erreur annoncée « à corriger »
  (SC 3.3.1, 3.3.3).
- **Jamais la couleur seule** : badges de synchronisation avec icône et texte, record avec « Ton
  record personnel », pastilles de section de formes différentes, marqueur sélectionné avec son nom
  (SC 1.4.1).
- **Texte à 200 %** (`10`, `20`, `30`, `36`, `51`) : une colonne, choix segmentés empilés, aucune
  troncature du contenu (SC 1.4.4, 1.4.10).
- **Carte** : la liste des sites en est l'équivalent complet ; boutons agrandir, réduire et tout
  voir à la place du pincement (SC 2.5.7) ; aucune action seulement par balayage (README § 5).
- **Contrastes** : texte principal entre 7:1 et 11,6:1 ; `textLow` passe AA sur `surface1`
  (5,37:1) et `surface2` (4,55:1) ; `warning` et `success` sur leur fond doux au-dessus de 6:1 ;
  bord des champs (`lineField`) au-dessus de 3:1 sur `surface0`, `surface1` et `surface2`.

### Findings

| #   | Sévérité | Problème                                                                                                                           | Où                                 | Critère   |
| --- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | --------- |
| A1  | 🟡 P2    | `danger` sur `dangerSoft` posé sur `surface2` : 3,95:1                                                                             | bouton danger dans une sheet       | SC 1.4.3  |
| A2  | 🟡 P2    | `textLow` sur `surface3` : 3,64:1                                                                                                  | puce ou segment actif, s'il y en a | SC 1.4.3  |
| A3  | 🟡 P2    | Cible des liens en ligne et de la ligne de synchronisation non spécifiée (badge de 28)                                             | `10`, `23`, `60`, `61`, `63`, `70` | SC 2.5.8  |
| A4  | 🟢 P3    | Bord des marqueurs de la carte (`surface3` sur la mer) : 1,89:1 ; le nombre (11,5:1) suffit à les repérer                          | `40`, `41`                         | SC 1.4.11 |
| A5  | 🟢 P3    | Durée d'affichage des toasts non fixée                                                                                             | `38`, `39`                         | SC 2.2.1  |
| A6  | 🟢 P3    | En-tête, barre d'onglets et icônes ne grandissent pas à 200 % : il faut la loupe de contenu d'iOS (Large Content Viewer) au codage | captures `-200`                    | SC 1.4.4  |
| A7  | 🟢 P3    | « Accepter et continuer » désactivé (`textMuted`, 2,0:1, exempté) : la raison n'est pas dite au lecteur d'écran                    | `71`                               | SC 3.3.2  |

### Corrections

- **A1** : un bouton danger de l'app ne se pose jamais sur `surface2`. Dans une sheet, fond
  `surface1` et texte `danger` (5,46:1). Sur `abyss` (`74`), `dangerSoft` reste valable (6,09:1).
  Règle à écrire au README avec celle du problème 4 du § 1.
- **A2** : interdire `textLow` sur `surface3` au README ; sur ce fond, `textMed` au minimum.
- **A3** : écrire au README que tout lien en ligne (« Corriger », « Réessayer », « J'ai compris »,
  « Abandonner cette modification ») et toute la ligne de synchronisation ont une cible de 44 pt
  sur iOS et 48 dp sur Android, par la hauteur de la ligne ou `hitSlop`, sans grossir le dessin.
- **A4** : rien à redessiner ; si le fond de carte choisi (plan, § 8.5) est plus clair, passer le
  bord à `lineField`.
- **A5** : toast de 4 s au moins, prolongé tant qu'un lecteur d'écran lit l'annonce ; aucun toast
  ne porte d'action.
- **A6** : `accessibilityShowsLargeContentViewer` sur les onglets et boutons de barre qui ne
  grandissent pas (onglets natifs : fourni par le système).
- **A7** : nom accessible « Accepter et continuer, désactivé, coche d'abord la case ».

### À vérifier sur appareil (hors maquettes)

- VoiceOver et TalkBack : ordre réel, focus des sheets et alertes, annonces sans doublon.
- Texte à 200 % sur Android (non capturé, D86) : formulaire et détail.
- « Réduire les animations » : sheet, toast et progression de la synchronisation.
- Contraste réel des alertes et feuilles d'actions dessinées par le système.

## 3. Tokens et icônes

### 3.1 Forme dans `tokens.ts`

**Recommandé : un groupe distinct `native`**, avec une branche `ios` et une branche `android` là où
les plateformes diffèrent, lu par `apps/mobile/src/theme/` selon `Platform.OS`.

- Le générateur SCSS du web (`apps/web/scripts/generate-tokens.ts`) ne lit que les groupes qu'il
  nomme (`color`, `font`, `type`, `space`, `radius`…) : un groupe `native` n'en sort pas, sans
  toucher au script. Ajouter ces valeurs à `type` ou `layout` les ferait apparaître dans le SCSS du
  web, où elles n'ont pas de sens.
- Les couleurs restent celles de `color` : **aucune couleur nouvelle** dans les cinq sessions.

### 3.2 Proposition consolidée

Valeurs en pt (iOS) et dp (Android) ; « = » : même valeur sur les deux. Toutes les hauteurs sont
des **minimums**, jamais des hauteurs fixes (texte à 200 %).

**Typographie** (`native.type`, taille / interligne · graisse · approche ; chiffres en
`tabular-nums` pour toute mesure, date et n°) :

| Rôle          | iOS (SF Pro)         | Android (Roboto)    | Source                                               |
| ------------- | -------------------- | ------------------- | ---------------------------------------------------- |
| `largeTitle`  | 34 / 41 · 700 · -0,4 | —                   | S1                                                   |
| `screenTitle` | 28 / 34 · 700 · -0,3 | 28 / 34 · 500       | S2 `siteTitle` et S5 « titre sans barre », fusionnés |
| `barTitle`    | 17 / 22 · 600 · -0,2 | 22 / 28 · 400       | S1                                                   |
| `modalTitle`  | 15 / 20 · 600        | 20 / 26 · 400       | S3 (le n° dessous en `caption`)                      |
| `title`       | 22 / 28 · 700 · -0,2 | 22 / 28 · 500       | S1                                                   |
| `body`        | 17 / 22 · 400 · -0,2 | 16 / 24 · 400       | S1                                                   |
| `bodyStrong`  | 17 / 22 · 600 · -0,2 | 16 / 24 · 500       | S1                                                   |
| `secondary`   | 15 / 20 · 400 · -0,1 | 14 / 20 · 400 · 0,1 | S1                                                   |
| `label`       | 15 / 20 · 500 · -0,1 | 14 / 20 · 500 · 0,1 | S1                                                   |
| `caption`     | 13 / 18 · 400        | 13 / 18 · 400 · 0,1 | S1                                                   |
| `badge`       | 13 / 18 · 500        | 13 / 18 · 500 · 0,1 | S1                                                   |
| `mapLabel`    | 11 / 16 · 400        | =                   | S4                                                   |
| `metric`      | 20 / 25 · 600 · -0,2 | 20 / 26 · 500       | S1                                                   |
| `metricLg`    | 28 / 34 · 600 · -0,4 | 28 / 36 · 500       | S1, S2                                               |
| `initials`    | 11, 12, 15, 20 · 600 | =                   | S1, pour des avatars de 28, 32, 40, 56               |

`tabLabel` (S1) est retiré : la barre d'onglets est native (D91) et le système en dessine le texte.

**Tailles** (`native.size`) :

| Élément                                 | iOS             | Android   | Source                                       |
| --------------------------------------- | --------------- | --------- | -------------------------------------------- |
| `hitTarget`                             | 44              | 48        | S1                                           |
| `button`                                | 50              | 48        | S1, S3                                       |
| `iconButton`                            | 44              | 48        | S1                                           |
| `field`                                 | 48              | 56        | S1                                           |
| `search`                                | 44              | 56        | S1                                           |
| `cell` / `cellTwoLines`                 | 52 / 68         | 56 / 72   | S1, S5                                       |
| `rowCompact` (ligne de plongée)         | 60              | =         | S4                                           |
| `rowLabelValue`                         | 44              | 48        | S2                                           |
| `segmented`                             | 44 (segment 38) | =         | S1                                           |
| `chip`                                  | 36              | 32        | S1                                           |
| `badge` (étiquette comprise)            | 28              | =         | S1, S2                                       |
| `toast`                                 | 48              | =         | S1                                           |
| `keyboardBar`                           | 44              | 48        | S3                                           |
| `sectionCollapsed`                      | 68              | =         | S3                                           |
| `sectionNumber`                         | 28              | =         | S3                                           |
| `notesMin`                              | 120             | =         | S3                                           |
| `emptyBadge` (pastille d'état vide)     | 64              | =         | S2                                           |
| `progressBar` / `timeBar`               | 6 / 10          | =         | S2                                           |
| `miniMap`                               | 160             | =         | S2 150 et S4 180 : 160 retenu par le porteur |
| `mapMarker` / `mapCluster`              | 36 / 40         | =         | S4                                           |
| `brandSymbol` / `brandLogoWidth`        | 120 / 208       | =         | S5                                           |
| `sheetPreview` / `sheetPreviewExpanded` | 214 / 520       | 226 / 520 | S4                                           |

**Icônes** (`native.icon`) : 20 (bandeau), 22 (pastille d'état, œil du mot de passe), 24 (bouton
icône, Android), 28 (état vide). 20 et 22 existent déjà (`iconSize.xl`, `iconSize.xxl`).

**Autres** : `native.opacity.pressed` 0,75 (iOS) ; ondulation Android = `color.lineStrong` (aucune
couleur nouvelle) ; chevauchement d'avatars 5 et anneau 2.

**Déjà dans `tokens.ts`, à réutiliser** : `layout.fabSize` 56, `layout.sheetHandle` 36,
`layout.tilePad` 14 (marge des puces, bandeaux, tuiles), `radius.sm` 6 (champ et menu Android),
`radius.md` 10 (mini-carte), `radius.lg` 14 (sections, bandeaux, bouton flottant), `radius.xl` 20.

**Exclus** (dessinés par le système, aucun token) : barres de navigation et d'onglets, bouton
retour d'iOS 26, alertes, feuilles d'actions, menus, sélecteurs de date et d'heure, clavier.

### 3.3 Incohérences relevées dans les specs

- **Noms de tokens qui n'existent pas** : `textMedium` et `borderStrong` (6 occurrences dans
  `pages/` et le README). Les tokens réels sont `color.textMed` et `color.lineStrong`.
- **Mini-carte** : 150 de haut sur le détail (S2), 180 sur la fiche de site (S4).
- **Titre de 28 / 34** proposé deux fois sous deux noms (S2, S5).

### 3.4 Icônes : Lucide des maquettes → icônes système (D91)

Noms à confirmer dans l'app SF Symbols et sur Google Fonts (Material Symbols, style « Outlined »)
au moment du codage. Le chargement des Material Symbols sur Android (module ou police) est une
dépendance à valider par le porteur.

| Rôle                              | Lucide (maquette)               | SF Symbols                                         | Material Symbols                         |
| --------------------------------- | ------------------------------- | -------------------------------------------------- | ---------------------------------------- |
| Onglet Carnet                     | `notebook-text`                 | `book.closed`                                      | `menu_book`                              |
| Onglet Sites                      | `map`                           | `map`                                              | `map`                                    |
| Onglet Réglages                   | `settings`                      | `gearshape`                                        | `settings`                               |
| Nouvelle plongée, agrandir        | `plus`                          | `plus`                                             | `add`                                    |
| Réduire la carte                  | `minus`                         | `minus`                                            | `remove`                                 |
| Tout voir                         | `scan`                          | `arrow.up.left.and.arrow.down.right`               | `fit_screen`                             |
| Recherche                         | `search`                        | `magnifyingglass`                                  | `search`                                 |
| Filtres                           | `sliders-horizontal`            | `line.3.horizontal.decrease`                       | `tune`                                   |
| Tri                               | `arrow-up-down`                 | `arrow.up.arrow.down`                              | `swap_vert`                              |
| Ouvrir, déplier                   | `chevron-right`, `chevron-down` | `chevron.right`, `chevron.down`                    | `chevron_right`, `expand_more`           |
| À jour                            | `cloud-check`                   | `checkmark.icloud`                                 | `cloud_done`                             |
| En attente                        | `clock`                         | `clock`                                            | `schedule`                               |
| À corriger                        | `triangle-alert`                | `exclamationmark.triangle`                         | `warning`                                |
| Refusée, échec de synchronisation | `cloud-alert`                   | `exclamationmark.icloud`                           | `sync_problem`                           |
| Synchroniser                      | `refresh-cw`                    | `arrow.triangle.2.circlepath`                      | `sync`                                   |
| Menu de la plongée                | `ellipsis`                      | `ellipsis`                                         | `more_vert`                              |
| Modifier                          | `pencil`                        | `pencil`                                           | `edit`                                   |
| Supprimer                         | `trash-2`                       | `trash`                                            | `delete`                                 |
| Fermer                            | `x`                             | `xmark`                                            | `close`                                  |
| Fait, sélectionné                 | `check`                         | `checkmark`                                        | `check`                                  |
| Site                              | `map-pin`                       | `mappin`                                           | `location_on`                            |
| Position à préciser               | `map-pin-off`                   | `mappin.slash`                                     | `location_off`                           |
| N° calculé                        | `lock`                          | `lock`                                             | `lock`                                   |
| Date                              | `calendar`                      | `calendar`                                         | `calendar_today`                         |
| Durée liée aux heures             | `link`                          | `link`                                             | `link`                                   |
| Section vide, complète            | `circle`, `circle-check`        | `circle`, `checkmark.circle`                       | `radio_button_unchecked`, `check_circle` |
| Section partielle, à corriger     | `circle-half`, `circle-alert`   | `circle.lefthalf.filled`, `exclamationmark.circle` | `contrast`, `error`                      |
| Plongeur, ajouter un plongeur     | `user`, `user-plus`             | `person`, `person.badge.plus`                      | `person`, `person_add`                   |
| Binômes                           | `users`                         | `person.2`                                         | `group`                                  |
| Brouillon sur l'appareil          | `smartphone`                    | `iphone`                                           | `smartphone`                             |
| Plongées ici                      | `waves`                         | `water.waves`                                      | `waves`                                  |
| Version du serveur                | `globe`                         | `globe`                                            | `public`                                 |
| Se déconnecter                    | `log-out`                       | `rectangle.portrait.and.arrow.right`               | `logout`                                 |
| Déconnecter tous les appareils    | `monitor-smartphone`            | `laptopcomputer.and.iphone`                        | `devices`                                |
| Afficher, masquer le mot de passe | `eye`, `eye-off`                | `eye`, `eye.slash`                                 | `visibility`, `visibility_off`           |
| Information                       | `info`                          | `info.circle`                                      | `info`                                   |
| Lien externe                      | `external-link`                 | `arrow.up.right.square`                            | `open_in_new`                            |

Les noms Lucide sont déduits des captures : les maquettes exportent des SVG sans nom.

## 4. Corrections

### Faites dans la doc (sans redessin)

- README § 3 : groupe `native` de `tokens.ts` (décision du porteur), renvoi au § 3 de ce document.
- README § 5 : règles de l'état de la synchronisation (problème 1) et de l'action destructive
  (problème 4, A1).
- README § 8 : règles A1, A2, A3, A5, A6 et A7.
- README § 9 : renvoi à la critique, échelle de visibilité (problème 8), mini-carte à 160.
- `pages/` : `textMedium` → `textMed`, `borderStrong` → `lineStrong` ; nom du bouton désactivé de
  `71-consent-ios` (A7).

### À redessiner : session S6

Bloc S6 de [`prompts/claude-design-prompt.md`](prompts/claude-design-prompt.md) : problèmes 1, 2,
3, 5, 6, 7 et 8. Une nouvelle capture, `23-dive-detail-refused-ios`. Les problèmes 4 et A4 ne
demandent aucun redessin (contenu système, fond de carte à choisir). Pour la mini-carte, la règle
du README suffit.

### Après S6

- PR de tokens : fait (D92). Ajustements validés par le porteur : `largeTitle` d'Android repris de
  `barTitle`, initiales en quatre rôles (`initialsSm` à `initialsXl`), chevauchement et anneau des
  avatars dans `native.size`.
- Skill projet `implement-native-screen`, avant M1.
