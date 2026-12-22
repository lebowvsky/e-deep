# 00, 01 · Fondations, composants et coquille (S1)

Validé par le porteur le 2026-12-22. Les composants de S1 font foi pour S2 à S5. Le code exporté est
dans `../mockups/s1/`.

Canevas : https://claude.ai/artifact/7c7VZcHPyNn3Trrh7UpFFE

| Capture                           | Taille logique      | Échelle |
| --------------------------------- | ------------------- | ------- |
| `00-visual-direction-ios.png`     | planche 1640 × 4869 | @2x     |
| `00-visual-direction-android.png` | planche 1728 × 3106 | @2x     |
| `01-shell-ios.png`                | 390 × 844 pt        | @3x     |
| `01-shell-android.png`            | 412 × 915 dp        | @3x     |

## 1. Tokens proposés

Aucune couleur nouvelle. Tout ce qui suit manque dans `tokens.ts` ou dans les échelles du brief.
**Rien n'est encore dans `tokens.ts`** : la forme (groupe distinct ou entrées de `type`) se tranche
avant M1 (`../README.md` § 3).

### Échelle typographique (taille / interligne · graisse · approche)

| Rôle         | iOS (SF Pro)              | Android (Roboto)    | Usage                                     |
| ------------ | ------------------------- | ------------------- | ----------------------------------------- |
| `largeTitle` | 34 / 41 · 700 · -0,4      | —                   | Grand titre replié au défilement          |
| `barTitle`   | 17 / 22 · 600 · -0,2      | 22 / 28 · 400       | Titre de barre                            |
| `title`      | 22 / 28 · 700 · -0,2      | 22 / 28 · 500       | Titre de sheet, état vide                 |
| `body`       | 17 / 22 · 400 · -0,2      | 16 / 24 · 400       | Corps, valeur de champ, cellule           |
| `bodyStrong` | 17 / 22 · 600 · -0,2      | 16 / 24 · 500       | Nom de site, bouton, en-tête de groupe    |
| `secondary`  | 15 / 20 · 400 · -0,1      | 14 / 20 · 400 · 0,1 | Région, texte de bandeau, unité de mesure |
| `label`      | 15 / 20 · 500 · -0,1      | 14 / 20 · 500 · 0,1 | Libellé de champ, puce, segment           |
| `caption`    | 13 / 18 · 400             | 13 / 18 · 400 · 0,1 | N° et date, aide de champ                 |
| `badge`      | 13 / 18 · 500             | 13 / 18 · 500 · 0,1 | Badge de synchronisation, compteur        |
| `tabLabel`   | 11 / 13 · 500 (actif 600) | 12 / 16 · 500 · 0,2 | Libellé d'onglet                          |
| `metric`     | 20 / 25 · 600 · -0,2      | 20 / 26 · 500       | Mesure de carte                           |
| `metricLg`   | 28 / 34 · 600 · -0,4      | 28 / 36 · 500       | Mesure de détail (S2)                     |

Chiffres en `tabular-nums` partout où il y a une mesure, une date ou un n°. Initiales d'avatar :
11, 12, 15, 20 (graisse 600) pour des avatars de 28, 32, 40, 56.

### Hauteurs (toujours des minimums, jamais des hauteurs fixes)

| Élément                 | iOS                         | Android             |
| ----------------------- | --------------------------- | ------------------- |
| Bouton                  | 50                          | 48                  |
| Bouton icône            | 44                          | 48                  |
| Champ                   | 48                          | 56                  |
| Recherche               | 44                          | 56                  |
| Cellule, une ligne      | 52                          | 56                  |
| Cellule, deux lignes    | 68                          | 72                  |
| Contrôle segmenté       | 44 (segment 38, marge 3)    | idem                |
| Interrupteur            | 64 × 28, cible 44           | 52 × 32, cible 48   |
| Case à cocher           | 24, cible 44                | 24, cible 48        |
| Puce de filtre          | 36, cible 44                | 32, cible 48        |
| Étiquette supprimable   | 36, croix 44 × 44           | croix à porter à 48 |
| Badge                   | 28                          | 28                  |
| Toast / snackbar        | 48                          | 48                  |
| Bouton flottant         | —                           | 56 (réduit 56 × 56) |
| Barre du haut           | rangée 44, puis grand titre | 64                  |
| Barre d'onglets         | 62, à 21 des bords          | 80 + zone sûre (24) |
| Poignée de sheet        | 36 × 5                      | 32 × 4              |
| Ligne d'option de sheet | 52                          | 56                  |

### Autres valeurs

| Valeur                                 | Usage                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------- |
| Cible tactile 48                       | Android ; `layout.hitTarget` = 44 ne couvre qu'iOS                     |
| Icônes 24, 26, 28                      | bouton icône et onglet Android 24, onglet iOS 26, état vide 28         |
| Opacité 0,75 (`opacity.pressed`)       | bouton principal pressé, iOS seulement                                 |
| Ondulation = `lineStrong`              | état pressé Android ; aucun nouveau jeton de couleur                   |
| Marge intérieure 14                    | puce, recherche, bandeau (hors base 4 ; `layout.tilePad` vaut déjà 14) |
| Chevauchement d'avatars 5, anneau 2    | palanquée sur une carte                                                |
| Rayon 14 pour le bouton flottant       | Material 3 demande 16 ; 14 est le plus proche de l'échelle             |
| Rayon 6 pour champ et snackbar Android | Material 3 demande 4 ; 6 est le plus proche de l'échelle               |

## 2. Ordre de lecture

### `01-shell-ios` (VoiceOver)

1. « Carnet », titre
2. « Nouvelle plongée », bouton
3. « 127 plongées, 84 heures 23 minutes »
4. « 1 modification en attente de synchronisation »
5. « Avril 2026, 2 plongées, 1 heure 40 », titre
6. « Plongée 127, jeudi 9 avril, Pointe de la Revellata, Calvi, Corse, 32,4 mètres, 48 minutes, avec Lucas Bernard et Inès Moreau », bouton
7. « Plongée 126, mercredi 8 avril, La Bibliothèque, Corse, 18,6 mètres, 52 minutes, avec Inès Moreau, en attente de synchronisation », bouton
8. « Mars 2026, 2 plongées, 1 heure 26 », titre, puis ses plongées
9. Onglets : « Carnet, sélectionné, 1 sur 3 », « Sites », « Réglages »

Le « + » est au-dessus du titre à l'écran ; le titre passe d'abord pour annoncer où l'on est.

### `01-shell-android` (TalkBack)

Même ordre. Le bouton flottant est lu en 2, juste après le titre : sinon il faudrait parcourir
127 plongées pour l'atteindre. Son ordre de lecture diffère donc de l'ordre visuel.

Les planches `00` ne sont pas des écrans : pas d'ordre de lecture.

## 3. Décisions et écarts

### Décidé (2026-12-22)

1. **Turquoise sur la profondeur** : seule la plongée la plus profonde du carnet le porte ; les
   autres mesures sont en `textHigh`.
2. **Barre d'onglets** : onglets natifs d'Expo Router (D91). Sur iOS 26, le système dessine le fond de
   la barre (`backgroundColor` et `blurEffect` n'agissent que jusqu'à iOS 18) : le fond et les 62 pt
   de `01-shell-ios.png` sont indicatifs.
   Source : https://docs.expo.dev/router/advanced/native-tabs/

### Ouvert

1. **Icônes** : dessinées avec Lucide. Les onglets natifs prennent des SF Symbols (iOS) et des
   Material Symbols (Android) : équivalents à choisir avant M1.
2. **Barre de navigation Android** : 80 dp dessinés ; hauteur réellement rendue par Expo à constater
   sur appareil.

### Interprété

- Accent aussi sur : interrupteur activé, case cochée, puce active, option choisie d'une sheet,
  curseur de saisie. C'est l'« état actif » du README. Le champ actif a un contour `textHigh`, pas
  turquoise ; les actions de bandeau sont soulignées, pas turquoise.
- « Pressé » d'un champ = le doigt posé ; « Actif » = en cours de saisie. J'ai ajouté « Actif ».
- « En attente » est neutre (bleu), pas orange : ce n'est pas un problème. L'orange est réservé à
  « À corriger », le rouge à l'échec. Les deux ensemble : « 2 en attente · 1 à corriger », la seconde
  partie en `warning` avec l'icône d'avertissement (ajouté avec S2).
- Libellé au-dessus du champ aussi sur Android, comme demandé, au lieu du libellé flottant Material.
- Boutons en pilule sur les deux plateformes (le web est à 10).
- Pas d'état « en cours » pour segment, interrupteur, case, puce, étiquette et recherche : tout est
  local, donc immédiat. Pas d'état désactivé pour la carte de plongée.
- Bord des bandeaux, puces et boutons : aucun. `accentLine`, `dangerLine` et `warningLine` existent
  dans `tokens.ts` mais pas dans la table du brief, donc non utilisés.
- Sur Android, j'ai ajouté interrupteur, puces et recherche, qui diffèrent aussi. Segment, case,
  étiquette, bandeau, avatar, état vide et squelette reprennent iOS.
- Un fondu vers `abyss` passe sous la barre d'onglets iOS, comme l'effet de bord du système.

### Limites des captures

- **SF Pro n'est pas dans les PNG** : Apple ne permet pas de l'embarquer. Le rendu iOS utilise
  Inter, un peu plus large. Sur un Mac, le canevas prend SF Pro. Android utilise bien Roboto.
- Le noir de la Dynamic Island et de la caméra (#000) est du matériel, pas une couleur de l'app.
- Pas de rendu à 200 % (non demandé en S1). À vérifier en S2 sur la carte de plongée.

### Contrastes calculés

`textLow` sur `surface1` 5,4 et sur `surface2` 4,55 ; danger sur `surface2` 4,6 ; onglet actif 5,8 ;
initiales d'avatar ≥ 5,1 ; bord de champ 3,95 (minimum 3). Sous l'ondulation Android, `textLow`
descend à 3,7 pendant l'appui. `textMuted` est à 2 environ, réservé au désactivé.

### Données ajoutées, à reprendre telles quelles dans S2 à S5

| N°  | Date              | Site                                   | Profondeur | Durée  | Palanquée            | État                           |
| --- | ----------------- | -------------------------------------- | ---------- | ------ | -------------------- | ------------------------------ |
| 126 | mer. 8 avril 2026 | La Bibliothèque, Corse                 | 18,6 m     | 52 min | Camille, Inès        | en attente                     |
| 125 | dim. 22 mars 2026 | Épave du Donator, Var                  | 30,8 m     | 41 min | Camille, Lucas, Hugo | —                              |
| 124 | sam. 21 mars 2026 | Tombant des Américains, Port-Cros, Var | 27,2 m     | 45 min | Camille, Sarah       | à corriger (planche seulement) |
