# Prompt Claude Design : maquettes natives de l'app mobile E-Deep (phase D)

Campagne unique qui maquette **tous les écrans de la V1** avant M1 (D86). Ce fichier contient les
blocs à coller dans Claude Design ; il dérive de `apps/mobile/design/README.md`, qui prime en cas
d'écart.

## Mode d'emploi (pour le porteur)

La campagne se fait en **5 sessions** Claude Design, une par groupe d'écrans, pour garder chaque
session courte sans perdre la cohérence :

| Session | Écrans                                    | À joindre en plus du bloc A                  |
| ------- | ----------------------------------------- | -------------------------------------------- |
| S1      | Fondations (00, 01) et composants         | Captures web de référence (ci-dessous)       |
| S2      | Carnet et détail (1x, 2x)                 | Captures web + **toutes les captures de S1** |
| S3      | Formulaire et suppression (3x)            | Captures de S1, et de S2 : 10, 20            |
| S4      | Synchronisation, conflits, sites (6x, 4x) | Captures de S1, et de S2 : 10, 20            |
| S5      | Accès, démarrage, compte (5x, 7x)         | Captures de S1, et de S2 : 10                |
| S6      | Corrections de la critique finale         | Captures de S1 et celles à refaire (bloc S6) |

Pour chaque session : coller le **bloc A** (contexte commun, identique partout), puis le bloc de la
session. Joindre les captures indiquées : elles fixent l'identité. Si une session propose de
changer un composant de S1, refuser et le noter comme écart (le composant de S1 fait foi).

Captures web de référence (dans `apps/web/design/screenshots/`) : `00-visual-direction.png`,
`04-mobile-nominal.png`, `13-dives-mobile.png`, `14-dives-mobile-filters.png`,
`21-dive-detail-mobile.png`, `31-dive-form-mobile-errors.png`, `44-map-sites-mobile.png`,
`53-login-mobile-error.png`. Elles montrent l'identité du produit, pas des écrans natifs.

Au retour de chaque session : déposer les PNG dans `apps/mobile/design/screenshots/`, le code
exporté dans `apps/mobile/design/mockups/<session>/`, les notes (tokens proposés, ordres de
lecture, écarts) dans une conversation Claude Code pour la critique.

---

## Bloc A : contexte commun (à coller dans chaque session)

```markdown
# Contexte : app mobile native E-Deep

Tu conçois les maquettes de l'app mobile **native** (iOS et Android) d'E-Deep, un carnet de
plongée numérique pour plongeurs loisir (niveaux FFESSM/CMAS N1 à N4). L'app est le **compagnon
du site web** : elle sert sur le bateau et au bord de l'eau, **sans réseau**. Interface en
**français**, tutoiement. Nom du produit : **E-Deep**.

## Ce qu'il faut savoir du produit

- **Hors ligne d'abord** : tout le carnet est sur le téléphone. On lit, saisit, modifie et
  supprime sans réseau ; les modifications partent au serveur plus tard (« synchronisation »).
  L'app ne détecte pas le réseau : elle ne dit jamais « hors ligne » de façon permanente ; elle
  montre l'état de la synchronisation (à jour, N en attente, en cours, échec + Réessayer).
- **Données de santé** (profondeurs, durées, paliers) : chiffrées sur l'appareil. Ton sobre et
  rassurant, jamais alarmiste. Pas de gamification, pas de réseau social.
- **Compagnon** : l'inscription, le premier paramétrage du compte, les statistiques, la gestion
  des binômes et le détail des sites restent sur le web. L'app ne les montre pas.
- **Direction visuelle** reprise du web : « Bleu nuit lisible, turquoise rare : un carnet sérieux,
  pas un cockpit. » Les captures web jointes montrent l'identité ; elles ne sont **pas** des écrans
  natifs : ne copie ni leur sidebar, ni leur drawer, ni leur top bar, ni leurs tableaux.

## Identité visuelle (valeurs imposées)

Un seul thème, **sombre**. Aucune autre couleur que celles-ci. Si une valeur te manque (taille,
hauteur, couleur), **n'invente pas en silence** : utilise la plus proche et liste-la dans
« Tokens proposés » (voir Livraison).

Couleurs :

| Rôle                           | Nom                   | Valeur                           |
| ------------------------------ | --------------------- | -------------------------------- |
| Fond de l'app                  | abyss                 | #060C18                          |
| Surface en retrait             | surface0              | #0B1A2E                          |
| Carte                          | surface1              | #122544                          |
| Élevé, sheet, pressé           | surface2              | #1B3156                          |
| Puces, anneaux                 | surface3              | #24406D                          |
| Filet                          | line                  | rgba(154,186,224,0.10)           |
| Filet marqué                   | lineStrong            | rgba(154,186,224,0.18)           |
| Bord de champ                  | lineField             | rgba(154,186,224,0.6)            |
| Titres, valeurs clés           | textHigh              | #EAF2FB                          |
| Texte courant                  | textMed               | #AFC1D6                          |
| Méta, légendes                 | textLow               | #889BB2                          |
| Désactivé, décoratif seulement | textMuted             | #43556F                          |
| Accent (rare)                  | accent                | #4FD6C9                          |
| Fond d'accent                  | accentSoft            | rgba(79,214,201,0.14)            |
| Texte sur accent               | accentInk             | #062A27                          |
| Succès                         | success / successSoft | #5BD391 / rgba(91,211,145,0.12)  |
| Avertissement                  | warning / warningSoft | #E7B24A / rgba(231,178,74,0.12)  |
| Danger                         | danger / dangerSoft   | #E47C81 / rgba(228,124,129,0.12) |
| Voile sous une sheet           | scrim                 | rgba(6,12,24,0.6)                |

- **Accent turquoise avec parcimonie** : action principale, onglet actif, valeur culminante (la
  plongée la plus profonde du carnet, jamais la profondeur de chaque carte). Jamais en décoration. Le
  turquoise évoque l'eau par le contexte, pas par la quantité.
- Surfaces stratifiées bleu nuit, jamais de gris neutre. Pas de dégradé spectaculaire : fond
  `abyss` plat ou un halo très discret.
- Espacements sur une base 4 : 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Rayons : 6, 8, 10, 14 (cartes), 20 (sheets), pilule.
- Avatars des binômes : initiales blanches sur une teinte sourde (#3A5A82, #2A6A6A, #5A3A7A,
  #3A7A5A, #7A5A3A…).

Typographie : **polices système** (SF Pro sur iOS, Roboto sur Android), pas de Geist. Chiffres
(profondeurs, durées, dates, n°) en chiffres tabulaires (`tabular-nums`), **sans police
monospace**. Échelle native à proposer (le corps du web, 14, est trop petit) : grand titre ~34,
titre de barre 17 semi-gras, corps 17 (iOS) / 16 (Android), légende 13, libellé d'onglet 10–12.

## Conventions natives (obligatoires)

- **Navigation** : barre d'onglets en bas, **3 onglets** : Carnet, Sites, Réglages. iOS : barre
  d'onglets iOS, grand titre qui se replie au défilement, chevron « ‹ » + titre précédent pour le
  retour. Android : navigation bar Material 3, top app bar, flèche « ← » ; retour système.
- **« Nouvelle plongée »** : bouton « + » dans l'en-tête du Carnet sur iOS ; FAB (bouton flottant)
  sur Android.
- **Modales** plein écran pour saisir (Nouvelle plongée, Modifier) avec « Annuler » / « ✕ » et
  « Enregistrer ». **Sheets** (panneaux du bas avec poignée) pour filtrer, choisir, détailler.
- **Zones sûres** : Dynamic Island ou encoche, indicateur d'accueil ; barre de statut claire.
- **Cibles tactiles** : au moins 44 × 44 pt (iOS) et 48 × 48 dp (Android), espacées.
- **Clavier** : le champ actif n'est jamais caché ; clavier adapté (décimal pour les mesures,
  e-mail pour l'identifiant) ; touche Retour « Suivant » puis « OK » ; barre au-dessus du clavier
  (Précédent / Suivant / OK) dans le formulaire.
- **Gestes** : retour par glissement, tirer-pour-rafraîchir. **Aucune action uniquement par
  geste** : tout balayage a son équivalent dans un menu visible.
- **Composants système** (alertes, feuilles d'actions, sélecteurs de date et d'heure, clavier) :
  dessine-les à l'identique du système (iOS 26, Android 16) ; ce qui compte est leur **contenu** :
  titre, message, libellés, action destructive en rouge.
- Pas de survol, pas d'infobulle : états **pressé**, désactivé, en cours.
- Pas d'animation indispensable à la compréhension.

## Accessibilité (WCAG 2.2 AA, VoiceOver, TalkBack)

- Contraste AA : `textLow` pour les méta seulement, `textMuted` jamais pour une information.
- Une couleur n'est **jamais seule** à porter un état : icône ou texte en plus (sync, erreur).
- Valeurs et unités ensemble (« 32 m », lu « 32 mètres »).
- Une carte de plongée se lit d'un seul tenant.
- **Texte agrandi à 200 %** : pas de hauteur fixe, pas de troncature d'une information
  essentielle ; les mesures passent à la ligne, les libellés d'onglet restent lisibles.
- **Ordre de lecture** : sur chaque écran nominal, numérote les éléments dans l'ordre où VoiceOver
  et TalkBack les liront (calque d'annotation à part, ou liste dans les notes).

## Gabarits et captures

- **iOS** : iPhone 6,1" avec Dynamic Island (393 × 852 pt, zone sûre du haut 59 pt,
  indicateur d'accueil 34 pt). **Tous les états** listés dans la session.
- **Android** : 412 × 915 dp, **seulement** quand l'écran diffère d'iOS : barre d'onglets, en-tête
  et retour, sheets, clavier (la session dit lesquels).
- **Texte à 200 %** : seulement les écrans que la session marque « 200 % » (variante iOS).
- Un artboard = une capture, nommé exactement par son nom de fichier :
  `NN-ecran[-etat]-<ios|android>[-200].png`, minuscules ASCII, tirets.
  Exemples : `10-dives-ios.png`, `10-dives-pending-ios.png`, `10-dives-android.png`,
  `10-dives-ios-200.png`, `12-dives-filters-android.png`.

## Données fictives (les mêmes dans toutes les sessions)

Aucune donnée réelle. Plongeuse : **Camille Durand**, N2, e-mail `camille.durand@example.com`,
**127 plongées**, 84 h 23 sous l'eau. Dernière plongée : **n° 127, jeudi 9 avril 2026**, Pointe de la
Revellata (Corse, Calvi), bateau, jour, immersion 10:12, sortie 11:00, 48 min, 32,4 m, eau 17 °C
au fond / 19 °C en surface, visibilité 18 m, Nitrox 32, bloc 12 L acier, 200 → 60 bar,
combinaison 7 mm humide, lest 6 kg, palier de sécurité 3 min à 5 m, structure « Calvi Plongée ».
Palanquée : Camille (toi), Lucas Bernard (N3), Inès Moreau (N2). Autres sites : La Bibliothèque
(Corse), Les Moines (Bretagne), Sec de la Lune (Var), Tombant des Américains (Port-Cros),
Épave du Donator (Var). Autres binômes : Hugo Petit, Sarah Lefèvre, Nadia Benali.
Plongées précédentes (S1) : n° 126, mer. 8 avril 2026, La Bibliothèque, 18,6 m, 52 min, Camille et Inès,
en attente ; n° 125, dim. 22 mars 2026, Épave du Donator, 30,8 m, 41 min, Camille, Lucas et Hugo ; n° 124,
sam. 21 mars 2026, Tombant des Américains, 27,2 m, 45 min, Camille et Sarah.

## Livraison (à la fin de la session)

1. Les **captures** PNG nommées comme ci-dessus, une par état demandé.
2. Le **code exporté** de la session.
3. Une note **« Tokens proposés »** : chaque valeur absente de la table des couleurs et des
   échelles (tailles de texte, hauteurs, icônes, opacités), avec son usage.
4. Une note **« Ordre de lecture »** par écran nominal, si elle n'est pas dans les captures.
5. Une note **« Écarts et questions »** : ce que tu as interprété, ce qui manque, ce qui contredit
   ce brief.
```

---

## Bloc S1 : fondations et composants

```markdown
# Session 1 : fondations

Objectif : fixer la direction native et les composants que toutes les autres sessions
réutiliseront. Pas encore d'écran métier complet.

## Artboards

- `00-visual-direction-ios.png` : planche de la direction native. Couleurs appliquées, échelle
  typographique native (avec tailles), espacements, rayons. Composants, chacun avec ses états
  (normal, pressé, désactivé, en cours ; erreur et avertissement pour les champs) :
  - boutons : principal (accent), secondaire, discret, destructif ; bouton icône ;
  - champ texte avec libellé au-dessus, aide sous le champ, suffixe d'unité (m, min, bar, L, °C,
    kg, %), icône ; champ de recherche ;
  - contrôle segmenté, interrupteur, case à cocher, puce de filtre (inactive, active avec compteur),
    étiquette supprimable ;
  - cellule de liste (une et deux lignes, avec chevron, avec valeur à droite) ; en-tête de groupe ;
  - **carte de plongée** du carnet (n°, date, site, région, profondeur max, durée, avatars de la
    palanquée) et ses variantes : en attente de synchronisation, à corriger ;
  - **badge de synchronisation** : à jour, en attente, en cours, échec (icône + texte, jamais
    couleur seule) ;
  - bandeau d'information, d'avertissement, d'erreur ; toast ;
  - sheet (poignée, titre, fermer) ; avatar ; état vide (icône, titre, texte, un bouton) ;
    squelette de chargement.
- `00-visual-direction-android.png` : les mêmes composants **là où Android diffère** : boutons et
  ondulation Material, champ, sheet, snackbar au lieu du toast, FAB.
- `01-shell-ios.png` : la coquille : barre de statut, grand titre « Carnet » avec le bouton « + »,
  contenu factice, barre d'onglets Carnet (actif) · Sites · Réglages, indicateur d'accueil.
- `01-shell-android.png` : la même en Material 3 : top app bar, FAB « Nouvelle plongée »,
  navigation bar.

Liste dans « Tokens proposés » l'échelle typographique native et toutes les hauteurs retenues
(cellules, barre d'onglets si dessinée à la main, champs, boutons, FAB, sheet).
```

---

## Bloc S2 : carnet et détail

```markdown
# Session 2 : carnet et détail

Réutilise **exactement** les composants des captures de la session 1 jointes.

## 10 · Carnet (onglet Carnet) — Android : onglets, en-tête, FAB — 200 %

Grand titre « Carnet » ; sous lui, une **ligne de synchronisation** compacte (« À jour · il y a
2 min ») qui ouvre le détail de la sync. Champ de recherche (« Site, plongeur, note… »). Rangée de
puces qui défile : « Filtres », Période, Région, Profondeur, Gaz. Ligne « 127 plongées · 84 h 23 »
et tri (« Plus récentes »). Liste groupée par mois (« Avril 2026 · 6 plongées »), cartes de
plongée. Les numéros de plongée sont calculés sur l'appareil.

- `10-dives-ios.png`, `10-dives-android.png`, `10-dives-ios-200.png` : nominal.
- `10-dives-pending-ios.png` : deux plongées « En attente » en haut, ligne de sync « 2 en
  attente », une plongée « À corriger » (refusée par le serveur).
- `10-dives-refresh-ios.png` : tirer-pour-rafraîchir en cours.

## 11 · Recherche — Android : en-tête de recherche, clavier

- `11-dives-search-ios.png`, `11-dives-search-android.png` : « revel » saisi, clavier ouvert,
  résultats avec le texte trouvé surligné, nombre de résultats.

## 12 · Filtres et tri (sheet) — Android : sheet

Période (12 mois · 2026 · 2025 · Tout), Région (puces multi-choix avec compteur), Profondeur max
(curseur à deux poignées 0–60 m), Gaz (Air · Nitrox · Autre), Plongé avec (avatars + compteur,
« + N autres »), Tri (plus récentes, plus anciennes, profondeur, durée). « Réinitialiser », fermer,
bouton collant « Afficher 23 plongées » recalculé en direct.

- `12-dives-filters-ios.png`, `12-dives-filters-android.png`.

## 13 · Aucun résultat

- `13-dives-no-results-ios.png` : puces actives conservées et supprimables, message, bouton qui
  retire le filtre le plus restrictif en annonçant le nombre obtenu, « Tout réinitialiser ».

## 14 · Carnet vide

- `14-dives-empty-ios.png` : 0 plongée, un seul appel « Enregistrer ma première plongée ».

## 15 · Premier chargement

Après la connexion, l'app télécharge tout le carnet avant de l'afficher.

- `15-dives-first-sync-ios.png` : progression lisible (« Téléchargement de ton carnet… »),
  squelette.
- `15-dives-first-sync-error-ios.png` : échec, explication courte, « Réessayer ».

## 20 · Détail d'une plongée — Android : en-tête, retour, menu — 200 %

En-tête natif : retour « ‹ Carnet », menu « … » (Modifier, Supprimer). Puis : « Plongée n° 127 » ·
date longue et heure ; nom du site (lien vers sa fiche) ; région ; étiquettes (Palier OK, Nitrox
32, Bateau). Quatre mesures clés en 2 × 2 : **profondeur max**, en accent seulement si c'est la plus profonde du carnet (« Ton record
personnel » si c'est le cas), durée (« Sortie à 11:00 »), eau au fond (« Surface 19 °C »),
visibilité (« Bonne · 18 m »). Cartes dans cet ordre : **Déroulé** (immersion → durée → sortie
sur une barre de temps, palier de sécurité, paliers de décompression, successive ; aucune courbe
de profil) → **Palanquée** (toi d'abord, puis niveau et « N plongées ensemble ») → **Équipement
et gaz** (gaz, bloc, pressions et bar consommés, combinaison, lest) → **Conditions** (bateau ou
bord, jour ou nuit, météo et air, mer, courant, eau surface → fond, structure) → **Notes et
observations** (texte, étiquettes d'espèces) → **Site** (mini-carte si en ligne, sinon « Carte
indisponible sans réseau » ; « Tes plongées ici »). Mention : « Site, date et palanquée sont
partagés entre les plongeurs. Tes mesures, ton équipement et tes notes n'appartiennent qu'à
toi. » En bas : tuiles plongée précédente / suivante.

- `20-dive-detail-ios.png` (et sa suite défilée `20-dive-detail-scrolled-ios.png` si l'écran ne
  tient pas), `20-dive-detail-android.png`, `20-dive-detail-ios-200.png`.
- `20-dive-detail-menu-ios.png`, `20-dive-detail-menu-android.png` : menu ouvert.

## 21 · Détail partiel

- `21-dive-detail-partial-ios.png` : champs vides affichés « — » avec « Compléter » ; une carte
  entièrement vide garde son titre (« Rien de renseigné · Compléter »).

## 22 · Plongée introuvable

- `22-dive-not-found-ios.png` : « Cette plongée n'existe plus : elle a été supprimée, ici ou sur
  le web. » + « Retour au carnet ».

## 23 · Plongée en attente ou à corriger

- `23-dive-detail-pending-ios.png` : bandeau « En attente de synchronisation ».
- `23-dive-detail-invalid-ios.png` : bandeau « À corriger : le serveur a refusé cette
  modification » + « Corriger ».
```

---

## Bloc S3 : formulaire et suppression

```markdown
# Session 3 : formulaire de plongée et suppression

Réutilise les composants de la session 1. Modale plein écran : « Annuler » à gauche, titre
« Nouvelle plongée » et « n° 128 », « Enregistrer » à droite. **Une seule page**, pas d'assistant
par étapes. Section 1 ouverte et seule obligatoire (`*`, légende « * obligatoire ») ; sections 2 à
6 **repliées**, chacune avec son résumé (« Nitrox 32 · 12 L · 200 bar · 7 mm » ou « Rien pour
l'instant ») et une pastille d'état (complète, partielle, vide). Libellés au-dessus des champs,
jamais de placeholder qui sert de libellé. Unités en suffixe. Barre collante en bas : « Enregistrer
la plongée » + « Brouillon enregistré sur l'appareil · 10:42 ». Enregistrer reste toujours actif.

Sections :

1. **L'essentiel** : Site * (choix dans mes sites ou création par son nom), N° de plongée
   (prérempli à 128), Date *, Immersion * / Sortie *, Durée (liée aux heures dans les deux sens,
   aide « Calculée depuis les heures, modifiable »), Profondeur max *.
2. **Déroulé** : palier de sécurité (interrupteur → durée, profondeur), paliers de décompression
   (interrupteur → lignes profondeur · durée, « Ajouter un palier »), plongée successive
   (interrupteur → intervalle de surface).
3. **Palanquée** (partagée) : toi d'abord (non retirable), membres avec niveau et « Retirer »,
   « Ajouter un plongeur », suggestions fréquentes en puces, compteur.
4. **Équipement et gaz** : gaz (Air · Nitrox 32 · Nitrox 36 · Autre, avec % O₂ pour Autre),
   bloc (L) et matériau (Acier · Alu), pressions début / fin (bar), combinaison (mm, Humide ·
   Semi-étanche · Étanche), lest (kg).
5. **Conditions** : mise à l'eau (Bateau · Bord), moment (Jour · Nuit), structure, météo, air
   (°C), mer (Calme · Belle · Agitée · Forte), courant (Nul · Faible · Moyen · Fort), eau surface /
   fond (°C), visibilité (m).
6. **Notes et observations** : notes (zone qui s'agrandit), espèces en étiquettes.

## Artboards

- **30** Nouvelle plongée — Android : en-tête de modale — 200 % :
  `30-dive-form-ios.png`, `30-dive-form-android.png`, `30-dive-form-ios-200.png` (vide : n° et
  date du jour préremplis) ; `30-dive-form-sections-ios.png` (sections 2 à 6 ouvertes, remplies,
  vue défilée).
- **31** Saisie — Android : clavier : `31-dive-form-keyboard-ios.png`,
  `31-dive-form-keyboard-android.png` : « Profondeur max » active, pavé décimal (virgule), barre
  Précédent / Suivant / OK au-dessus du clavier, champ visible.
- **32** Choix du site — Android : sheet : `32-site-picker-ios.png`, `32-site-picker-android.png` :
  « revel » saisi, résultats surlignés avec le nombre de plongées, dernière option « Créer le site
  « Revel » ».
- **33** Création express — Android : clavier : `33-site-quick-create-ios.png`,
  `33-site-quick-create-android.png` : nom, région, type facultatif ; mention « Position à
  préciser sur le web ».
- **34** Palanquée — Android : sheet : `34-team-picker-ios.png`, `34-team-picker-android.png` :
  recherche parmi les binômes déjà rencontrés, ajout d'un nouveau par son nom.
- **35** Date et heures — Android : sélecteurs Material : `35-dive-form-datetime-ios.png`,
  `35-dive-form-datetime-android.png` : sélecteur d'heure système ouvert sur « Sortie » ; la durée
  se recalcule.
- **36** Erreurs — 200 % : `36-dive-form-errors-ios.png`, `36-dive-form-errors-ios-200.png` :
  après « Enregistrer » avec 2 erreurs : résumé en haut (« 2 champs à corriger », un lien par
  champ), champ en erreur avec message sous le champ qui dit quoi faire, section repliée ouverte
  si elle contient une erreur. `36-dive-form-server-errors-ios.png` : même rendu pour une
  plongée renvoyée par le serveur (« Le serveur a refusé ces valeurs »).
- **37** Avertissements : `37-dive-form-warnings-ios.png` : « Au-delà de 40 m, limite d'un N2
  encadré. Vérifie la valeur. » et « Le n° 127 existe déjà dans ton carnet », non bloquants.
- **38** Modifier et quitter : `38-dive-form-edit-ios.png` (« Modifier la plongée n° 127 », valeurs
  remplies, « Enregistrer les modifications ») ; `38-dive-form-discard-ios.png` (alerte « Quitter
  sans enregistrer ? Ton brouillon reste sur cet appareil. » : Rester / Quitter) ;
  `38-dive-saved-toast-ios.png` (retour au détail, toast « Plongée n° 128 enregistrée · en attente
  de synchronisation »).
- **39** Suppression : `39-dive-delete-ios.png` (feuille d'actions : « Supprimer la plongée n° 127 ?
  Seule ta participation est supprimée, pas celle des autres membres de la palanquée. »,
  Supprimer en rouge, Annuler) ; `39-dive-deleted-ios.png` (carnet + toast « Plongée n° 127
  supprimée »).
```

---

## Bloc S4 : synchronisation, conflits et sites

```markdown
# Session 4 : synchronisation, conflits, carte et sites

Réutilise les composants de la session 1 (badge de synchronisation, sheet, cellules).

## Synchronisation

La sync part au retour au premier plan, après chaque enregistrement et au tirer-pour-rafraîchir.
Elle ne bloque jamais la lecture.

- **60** Indicateur (ligne sous le grand titre du Carnet), une capture par état, en contexte :
  `60-sync-up-to-date-ios.png` (« À jour · il y a 2 min »), `60-sync-pending-ios.png` (« 3 en
  attente »), `60-sync-running-ios.png` (« Synchronisation… »), `60-sync-full-ios.png`
  (« Resynchronisation complète… », rare, plus longue), `60-sync-failed-ios.png` (« Échec de la
  synchronisation · Réessayer », tes modifications restent sur l'appareil).
- **61** Détail de la sync (sheet) — Android : sheet : `61-sync-details-ios.png`,
  `61-sync-details-android.png` : dernière synchronisation, éléments en attente (liste), éléments
  **bloqués** (refusés par le serveur : « Corriger » ; en échec répété : « Réessayer » ou
  « Abandonner cette modification »), bouton « Synchroniser maintenant ».
- **62** Conflit (modale) : `62-sync-conflict-ios.png` : la plongée n° 125 a été modifiée sur le web
  pendant que tu la modifiais ici. Deux colonnes ou deux blocs « Version du serveur » / « Ma
  version », seuls les champs qui diffèrent (ex. profondeur 28,0 m / 28,6 m ; notes). Actions :
  « Réappliquer ma version », « Garder la version du serveur ». Rien n'est perdu tant que tu n'as
  pas choisi.
- **63** Cas expliqués : `63-sync-deleted-elsewhere-ios.png` (« Cette plongée a été supprimée
  ailleurs : ta modification n'a pas été appliquée »), `63-sync-site-merged-ios.png` (« Le site
  Revellata a été fusionné avec Pointe de la Revellata sur le web »),
  `63-sync-change-dropped-ios.png` (« Une modification a été abandonnée »).
- **64** Mise à jour requise (bloquant, sans fermeture) : `64-update-required-ios.png` : « Cette
  version de l'app est trop ancienne pour synchroniser. Tes N modifications sont gardées sur
  l'appareil. » + « Mettre à jour » (store).

## Carte et sites (onglet Sites)

La carte n'existe **qu'en ligne** ; la liste marche sans réseau. Pas de géolocalisation de
l'utilisateur. Bascule « Carte · Liste » dans l'en-tête.

- **40** Carte — Android : onglets, en-tête : `40-sites-map-ios.png`, `40-sites-map-android.png` :
  fond de carte sombre (eau `surface0`, terre `surface1`), marqueurs ronds avec le nombre de
  plongées, site actif en accent, attribution de la carte visible.
- **41** Aperçu d'un site (sheet) — Android : sheet : `41-site-preview-ios.png` (repliée : nom,
  région, nombre de plongées), `41-site-preview-expanded-ios.png`, `41-site-preview-android.png`.
- **42** Carte hors ligne : `42-sites-map-offline-ios.png` : « La carte a besoin du réseau. Tes
  sites restent dans la liste. » + « Voir la liste ».
- **43** Liste des sites : `43-sites-list-ios.png` (sites par région, nombre de plongées,
  « Position à préciser » pour un site sans coordonnées), `43-sites-list-search-ios.png`,
  `43-sites-list-empty-ios.png`.
- **44** Fiche de site — Android : en-tête, retour : `44-site-detail-ios.png`,
  `44-site-detail-android.png` : nom, région, type, mini-carte ou « Position à préciser », « Tes
  plongées ici » (liste qui mène au détail), ta profondeur max ici. Lecture seule : la gestion des
  sites se fait sur le web.
```

---

## Bloc S5 : accès, démarrage et compte

```markdown
# Session 5 : accès, démarrage, compte et réglages

Réutilise les composants de la session 1. Écrans sobres : la connexion est le premier contact.

## Accès et démarrage

- **50** Démarrage : `50-startup-ios.png` (logo E-Deep sur `abyss`, rien d'autre),
  `50-startup-failed-ios.png` (« Démarrage impossible » + explication courte + « Réessayer »).
- **51** Connexion — Android : clavier — 200 % : logo, titre, e-mail, mot de passe (afficher /
  masquer), « Se connecter ». Sous le formulaire : « Pas encore de compte ? L'inscription se fait
  sur edeep-diving.com » (lien sortant) et, discret mais toujours présent, « Effacer les données
  de cet appareil ». « Mot de passe oublié ? » est un simple lien vers le web (pas de parcours dans
  l'app).
  `51-login-ios.png`, `51-login-ios-200.png`, `51-login-keyboard-ios.png`,
  `51-login-keyboard-android.png`, `51-login-busy-ios.png`, `51-login-error-ios.png` (« E-mail ou
  mot de passe incorrect »), `51-login-rate-limited-ios.png` (« Trop de tentatives. Réessaie dans
  0:42 », bouton désactivé avec compte à rebours), `51-login-network-ios.png` (« Impossible de
  joindre E-Deep. Vérifie ta connexion. »), `51-login-server-ios.png` (« E-Deep est
  momentanément indisponible »).
- **52** Session expirée : `52-session-expired-ios.png` : connexion avec un bandeau « Ta session
  a expiré. Reconnecte-toi : tes 3 modifications sont gardées sur l'appareil. »
- **53** Autre compte : `53-other-diver-ios.png` : alerte après connexion d'un autre compte que
  le précédent : « Effacer les données de l'ancien compte ? » ; variante
  `53-other-diver-pending-ios.png` avec « 3 modifications non synchronisées seront perdues ».
- **54** Premier paramétrage sur le web : `54-onboarding-required-ios.png` : « Termine la création
  de ton compte sur le web » + « Ouvrir edeep-diving.com » + « Se déconnecter ».
- **55** Connexion impossible au démarrage : `55-session-unavailable-ios.png` : « Ton compte n'a
  pas pu être chargé. Vérifie ta connexion et réessaie. » + « Réessayer », « Se déconnecter ».
- **56** Données illisibles : `56-data-unreadable-ios.png` : « Les données de l'app sur cet
  appareil sont illisibles. » + « Réessayer », « Se déconnecter » (qui efface les données de
  l'appareil : le dire).

## Compte et réglages (onglet Réglages)

- **70** Réglages — Android : onglets, en-tête : `70-settings-ios.png`, `70-settings-android.png` :
  groupes **Compte** (Camille Durand, e-mail, niveau), **Synchronisation** (état, dernière sync,
  « Synchroniser maintenant »), **Appareil** (« Effacer les données de cet appareil »), **Session**
  (« Se déconnecter », « Déconnecter tous les appareils »), **Zone sensible** (« Supprimer mon
  compte », en rouge), **À propos** (version, mentions, attributions).
- **71** Re-consentement (modale bloquante, sans fermeture) : `71-consent-ios.png`,
  `71-consent-checked-ios.png` : explication courte (la politique a changé), texte exact de la
  case, **non cochée** par défaut : « J'accepte que E-Deep enregistre mes données de plongée, dont
  certaines sont des données de santé (profondeurs, durées, paliers, incidents), pour tenir mon
  carnet. Elles ne sont visibles que par moi. Je peux retirer cet accord à tout moment en
  supprimant mon compte. » ; lien vers la politique de confidentialité ; « Accepter et
  continuer » (actif une fois coché) ; « Refuser » qui explique que refuser revient à supprimer le
  compte. La synchronisation est suspendue tant que ce n'est pas accepté.
- **72** Déconnexion : `72-sign-out-ios.png` (alerte simple « Se déconnecter ? Les données de cet
  appareil seront effacées. ») ; `72-sign-out-pending-ios.png` (« 3 modifications non
  synchronisées seront perdues » : Synchroniser d'abord · Se déconnecter quand même · Annuler).
- **73** Tous les appareils : `73-sign-out-all-ios.png` (confirmation : toutes les sessions,
  web compris, sont fermées), `73-sign-out-all-done-ios.png`.
- **74** Suppression du compte (modale) — Android : clavier : `74-delete-account-ios.png`
  (ce qui est supprimé, définitif, mot de passe ressaisi, bouton danger),
  `74-delete-account-keyboard-android.png`, `74-delete-account-error-ios.png` (« Mot de passe
  incorrect »), `74-delete-account-busy-ios.png`, `74-delete-account-done-ios.png` (« Compte
  supprimé », retour à la connexion).
- **75** Effacer les données de cet appareil : `75-wipe-device-ios.png` (alerte : le compte reste
  intact sur le serveur, tout ce qui est sur l'appareil est effacé) ;
  `75-wipe-device-pending-ios.png` (avec « 3 modifications non synchronisées seront perdues »).
- **76** À propos — Android : en-tête, retour : `76-about-ios.png`, `76-about-android.png` :
  version et build, politique de confidentialité, mentions légales, attributions (MapLibre,
  fournisseur de la carte), licences open source.
```

---

## Bloc S6 : corrections de la critique finale

Ajouté après la critique ([`../critique.md`](../critique.md)). Coller le bloc A puis celui-ci, et
joindre les captures de S1 ainsi que chaque capture à refaire.

```markdown
# Session 6 : corrections de la critique finale

Ne crée aucun écran nouveau sauf `23-dive-detail-refused-ios`. Garde les composants de S1, les
données fictives des sessions précédentes et les noms de fichier existants (une capture refaite
remplace l'ancienne). Lis `apps/mobile/design/critique.md` et les § 5 et § 8 du README : leurs
règles priment.

## 1. Un seul vocabulaire pour la synchronisation

Données : en attente n° 127, 126 et 125 ; bloquées n° 124 (« À corriger ») et n° 122
(« Refusée »).

- `10-dives-pending-ios.png` et `60-sync-pending-ios.png` : ligne « 3 en attente · 2 bloquées »,
  la seconde partie en `warning` avec l'icône. Sur les cartes visibles : n° 124 « À corriger ».
- `23-dive-detail-invalid-ios.png` (n° 124) : bandeau « À corriger », message « Un membre de la
  palanquée n'existe plus : retire-le ou choisis-en un autre. Ta saisie est gardée. »,
  lien « Corriger ». Visibilité 12 m : « Moyenne » (échelle du README § 9).
- Nouveau : `23-dive-detail-refused-ios.png` (n° 122, Les Moines) : bandeau « Refusée », message
  « Le serveur a refusé cette modification. L'abandonner remet la version du serveur. », lien
  « Abandonner cette modification » (confirmation de `61`).

## 2. Réglages sans « Effacer les données de cet appareil »

- `70-settings-ios.png`, `70-settings-android.png` : retirer le groupe « Appareil ». La
  déconnexion efface déjà l'appareil ; l'action reste sur la connexion (`51`, `52`).
- `75-wipe-device-ios.png` : l'alerte part de la connexion (`51-login-ios`), comme
  `75-wipe-device-pending-ios`.

## 3. Formulaire et détail

- `30-dive-form-ios.png`, `30-dive-form-android.png`, `30-dive-form-ios-200.png` : le n° de
  plongée n'est plus un champ ; à sa place, un texte « n° 128 · calculé selon la date » en
  `caption`, sans cadre ni cadenas.
- `38-dive-saved-toast-ios.png` : toast « Plongée n° 128 enregistrée » ; le bandeau dit déjà
  qu'elle attend la synchronisation.
- `21-dive-detail-partial-ios.png` : un seul « Compléter » par section, dans son en-tête, qui
  ouvre le formulaire sur cette section ; « — » pour chaque valeur absente.

## Livraison

Mets à jour les ordres de lecture des écrans refaits dans `pages/*.md`, le § 7 du README pour
`23-dive-detail-refused-ios`, et ajoute une entrée « S6 » au § 9. Commits et PR sans attribution :
pas de Co-Authored-By, pas de lien de session, pas de « Generated by Claude Code » ; sujet de
commit et titre de PR en anglais.
```
