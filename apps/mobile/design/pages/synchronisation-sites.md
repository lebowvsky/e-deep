# 60 à 64 et 40 à 44 · Synchronisation, conflits, carte et sites (S4)

Les composants viennent de S1. Le code exporté est dans `mockups/s4/`. Points à trancher : § 3.

Canevas : https://claude.ai/artifact/PpUckW4EpfeNMnzwznMqEN

Toutes les captures sont en @3x. iOS en pt, Android en dp.

| Capture                              | Taille logique          |
| ------------------------------------ | ----------------------- |
| `60-sync-up-to-date-ios.png`         | 393 × 852               |
| `60-sync-pending-ios.png`            | 393 × 852               |
| `60-sync-running-ios.png`            | 393 × 852               |
| `60-sync-full-ios.png`               | 393 × 852               |
| `60-sync-failed-ios.png`             | 393 × 852               |
| `61-sync-details-ios.png`            | 393 × 852               |
| `61-sync-details-android.png`        | 412 × 915               |
| `62-sync-conflict-ios.png`           | 393 × 852               |
| `63-sync-deleted-elsewhere-ios.png`  | 393 × 852               |
| `63-sync-site-merged-ios.png`        | 393 × 852               |
| `63-sync-change-dropped-ios.png`     | 393 × 852               |
| `64-update-required-ios.png`         | 393 × 852               |
| `40-sites-map-ios.png`               | 393 × 852               |
| `40-sites-map-android.png`           | 412 × 915               |
| `41-site-preview-ios.png`            | 393 × 852               |
| `41-site-preview-expanded-ios.png`   | 393 × 852               |
| `41-site-preview-android.png`        | 412 × 915               |
| `42-sites-map-offline-ios.png`       | 393 × 852               |
| `43-sites-list-ios.png`              | 393 × 852               |
| `43-sites-list-search-ios.png`       | 393 × 852               |
| `43-sites-list-empty-ios.png`        | 393 × 852               |
| `44-site-detail-ios.png`             | 393 × 1711 (cadre haut) |
| `44-site-detail-android.png`         | 412 × 1737 (cadre haut) |
| `44-site-detail-no-position-ios.png` | 393 × 852               |

## 1. Tokens proposés

Aucune couleur nouvelle. S'ajoute aux listes de S1 à S3.

| Valeur                                                                              | Usage                                                          |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Marqueur de site : 36, fond `surface3`, contour 1,5 `accent`, cible 44 (Android 48) | Un site                                                        |
| Marqueur de groupe : 40, second anneau `accent` à 3                                 | Plusieurs sites trop proches                                   |
| Marqueur actif : 36, fond `accent`, texte `accentInk`, halo 6 `accentSoft`          | Site sélectionné                                               |
| Trait de côte 1,25 `surface3`                                                       | Eau `surface0` et terre `surface1` se distinguent peu sans lui |
| Texte de carte 11 / 16 (`textLow` pour les lieux, `textMedium` pour l'attribution)  | Carte                                                          |
| En-tête Sites : 115 pt (iOS), 104 dp (Android), zone sûre comprise ; bascule de 184 | Carte et Liste                                                 |
| Boutons de carte : colonne de 44 (Android 48), fond `surface2`, bord `borderStrong` | Agrandir, réduire, tout voir                                   |
| Aperçu replié : 214 pt (iOS), 226 dp (Android) ; déplié : 520 pt                    | Sheet sans voile, carte utilisable                             |
| Mini-carte : 180 de haut, rayon 10                                                  | Fiche de site                                                  |
| Ligne de plongée compacte : 60 minimum                                              | Aperçu et fiche de site                                        |
| Avis de synchronisation : rayon 14, `surface1`, marges 14 × 16                      | Cas 63                                                         |

## 2. Ordre de lecture

Un état qui change est annoncé sans déplacer le focus. Les marqueurs de la carte doublent la liste, qui reste l'accès complet pour un lecteur d'écran.

### `60-sync-up-to-date-ios`

1. « Nouvelle plongée », bouton
2. « Carnet », titre
3. « À jour, il y a 2 minutes, voir le détail de la synchronisation », bouton
4. La suite comme `10-dives-ios`

### `60-sync-pending-ios`

1. « Nouvelle plongée », bouton
2. « Carnet », titre
3. « 3 en attente, voir le détail de la synchronisation », bouton
4. La suite comme `10-dives-ios`

### `60-sync-running-ios`

1. « Nouvelle plongée », bouton
2. « Carnet », titre
3. « Synchronisation en cours, voir le détail », bouton. Annoncé seulement si la synchronisation a été demandée
4. La suite comme `10-dives-ios`

### `60-sync-full-ios`

1. « Nouvelle plongée », bouton
2. « Carnet », titre
3. « Resynchronisation complète en cours, voir le détail », bouton, annoncé
4. « Plus longue que d’habitude. Tu peux lire ton carnet pendant ce temps. »
5. La suite comme `10-dives-ios`

### `60-sync-failed-ios`

1. « Nouvelle plongée », bouton
2. « Carnet », titre
3. « Échec de la synchronisation, voir le détail », bouton, annoncé
4. « Réessayer la synchronisation », bouton
5. « Tes 3 modifications restent sur l’appareil »
6. La suite comme `10-dives-ios`

### `61-sync-details-ios`

1. « Synchronisation », titre de la sheet (le focus y entre)
2. « Fermer », bouton
3. « Dernière synchronisation : il y a 12 minutes »
4. « Bloquées, 2 », titre
5. « Plongée 124, Tombant des Américains, à corriger, un membre de la palanquée n’existe plus… », puis « Corriger la plongée 124 », bouton
6. « Plongée 122, Les Moines, refusée plusieurs fois par le serveur… », puis « Réessayer la plongée 122 » et « Abandonner cette modification, plongée 122 », boutons
7. « En attente, 3 », titre, puis « Plongée 127, Pointe de la Revellata, nouvelle plongée », et de même pour les deux autres
8. « Synchroniser maintenant », bouton

### `61-sync-details-android`

1. « Synchronisation », titre de la sheet (le focus y entre)
2. « Fermer », bouton
3. « Dernière synchronisation : il y a 12 minutes »
4. « Bloquées, 2 », titre
5. « Plongée 124, Tombant des Américains, à corriger, un membre de la palanquée n’existe plus… », puis « Corriger la plongée 124 », bouton
6. « Plongée 122, Les Moines, refusée plusieurs fois par le serveur… », puis « Réessayer la plongée 122 » et « Abandonner cette modification, plongée 122 », boutons
7. « En attente, 3 », titre, puis « Plongée 127, Pointe de la Revellata, nouvelle plongée », et de même pour les deux autres
8. « Synchroniser maintenant », bouton

### `62-sync-conflict-ios`

1. « Deux versions différentes », titre de la modale (le focus y entre)
2. « Fermer, décider plus tard », bouton
3. « La plongée 125, Épave du Donator, a été modifiée sur le web… »
4. « Version du serveur, modifiée aujourd’hui à 9 heures 12 », titre, puis « Profondeur max, 28 mètres » et « Notes, … »
5. « Ma version, modifiée aujourd’hui à 9 heures 30 », titre, puis « Profondeur max, 28,6 mètres » et « Notes, … »
6. « Rien n’est perdu tant que tu n’as pas choisi »
7. « Réappliquer ma version », bouton
8. « Garder la version du serveur », bouton

### `63-sync-deleted-elsewhere-ios`

1. « Nouvelle plongée », bouton
2. « Carnet », titre
3. « À jour, à l’instant », bouton
4. « Plongée supprimée ailleurs », puis le message, annoncé
5. « J’ai compris », bouton
6. La suite comme `10-dives-ios`

### `63-sync-site-merged-ios`

1. « Nouvelle plongée », bouton
2. « Carnet », titre
3. « À jour, à l’instant », bouton
4. « Site fusionné », puis le message, annoncé
5. « Voir le site, Pointe de la Revellata », bouton
6. « J’ai compris », bouton
7. La suite comme `10-dives-ios`

### `63-sync-change-dropped-ios`

1. « Nouvelle plongée », bouton
2. « Carnet », titre
3. « À jour, à l’instant », bouton
4. « Une modification a été abandonnée », puis le message, annoncé
5. « J’ai compris », bouton
6. La suite comme `10-dives-ios`

### `64-update-required-ios`

1. « Mets l’app à jour », titre (le focus y entre)
2. « Cette version de l’app est trop ancienne pour synchroniser. Tes 3 modifications sont gardées sur l’appareil. »
3. « Mettre à jour, ouvre l’App Store », bouton

### `40-sites-map-ios`

1. « Sites », titre
2. « Carte, sélectionné, 1 sur 2 », puis « Liste, 2 sur 2 », boutons
3. « Agrandir la carte », « Réduire la carte », « Voir tous mes sites », boutons
4. « Pointe de la Revellata, 8 plongées, sélectionné », bouton
5. Les autres marqueurs, du nord au sud : « Sec de Centuri, 7 plongées », ou « Var, 48 plongées, agrandir » pour un groupe
6. « OpenStreetMap », attribution
7. Onglets, « Sites » sélectionné

### `40-sites-map-android`

1. « Sites », titre
2. « Carte, sélectionné, 1 sur 2 », puis « Liste, 2 sur 2 », boutons
3. « Agrandir la carte », « Réduire la carte », « Voir tous mes sites », boutons
4. « Pointe de la Revellata, 8 plongées, sélectionné », bouton
5. Les autres marqueurs, du nord au sud : « Sec de Centuri, 7 plongées », ou « Var, 48 plongées, agrandir » pour un groupe
6. « OpenStreetMap », attribution
7. Onglets, « Sites » sélectionné

### `41-site-preview-ios`

1. « Pointe de la Revellata », titre de la sheet (le focus y entre)
2. « Calvi, Corse »
3. « Fermer l’aperçu », bouton
4. « 8 plongées ici »
5. « Voir la fiche », bouton
6. Puis la carte, qui reste utilisable

### `41-site-preview-expanded-ios`

1. « Pointe de la Revellata », titre, « Calvi, Corse »
2. « Fermer l’aperçu », bouton
3. « Plongées ici, 8, depuis juin 2025 »
4. « Ta profondeur max ici, 32,4 mètres, 9 avril 2026 »
5. « Dernières plongées ici », titre, puis « Plongée 127, 9 avril 2026, 32,4 mètres, 48 minutes », lien, et de même pour les deux autres
6. « Voir la fiche », bouton

### `41-site-preview-android`

1. « Pointe de la Revellata », titre de la sheet (le focus y entre)
2. « Calvi, Corse »
3. « Fermer l’aperçu », bouton
4. « 8 plongées ici »
5. « Voir la fiche », bouton
6. Puis la carte, qui reste utilisable

### `42-sites-map-offline-ios`

1. « Sites », titre
2. « Carte, sélectionné », puis « Liste », boutons
3. « Carte indisponible », titre, puis le message
4. « Voir la liste », bouton
5. Onglets

### `43-sites-list-ios`

1. « Sites », titre
2. « Carte », puis « Liste, sélectionné », boutons
3. « Nom du site ou région », champ de recherche
4. « 21 sites, 127 plongées »
5. « Bretagne, 3 sites, 17 plongées », titre
6. « Les Glénan, Fouesnant, 9 plongées », lien
7. « La Basse Jaune, position à préciser, 7 plongées », lien, et ainsi de suite
8. Onglets

### `43-sites-list-search-ios`

1. « Rechercher, revel », champ, en cours de saisie
2. « Effacer la recherche », puis « Fermer la recherche », boutons
3. « 2 sites trouvés » (annoncé après une pause)
4. « Pointe de la Revellata, Calvi, Corse, 8 plongées », lien
5. « Grotte de la Revellata, position à préciser, aucune plongée », lien
6. Clavier

### `43-sites-list-empty-ios`

1. « Sites », titre
2. « Carte », puis « Liste, sélectionné », boutons
3. « Aucun site pour l’instant », titre, puis le message
4. « Enregistrer ma première plongée », bouton
5. Onglets

### `44-site-detail-ios`

1. « Retour aux sites », bouton
2. « Pointe de la Revellata », titre
3. « Calvi, Corse », « Tombant »
4. « Plongées ici, 8, depuis juin 2025 »
5. « Ta profondeur max ici, 32,4 mètres, ton record personnel »
6. « Position », titre, puis « Carte, position du site », image, et les coordonnées
7. « Tes plongées ici, 8 », titre
8. « Plongée 127, 9 avril 2026, 32,4 mètres, 48 minutes », lien, et de même pour les autres
9. « Infos du site », puis « Accès et conseils », titres et contenu
10. « Pour modifier ce site, passe par le web »

### `44-site-detail-android`

1. « Retour », bouton
2. « Pointe de la Revellata », titre
3. « Calvi, Corse », « Tombant »
4. « Plongées ici, 8, depuis juin 2025 »
5. « Ta profondeur max ici, 32,4 mètres, ton record personnel »
6. « Position », titre, puis « Carte, position du site », image, et les coordonnées
7. « Tes plongées ici, 8 », titre
8. « Plongée 127, 9 avril 2026, 32,4 mètres, 48 minutes », lien, et de même pour les autres
9. « Infos du site », puis « Accès et conseils », titres et contenu
10. « Pour modifier ce site, passe par le web »

### `44-site-detail-no-position-ios`

1. « Retour aux sites », bouton
2. « Grotte de la Revellata », titre
3. « Calvi, Corse », « Grotte »
4. « Position », titre, puis « Position à préciser, ajoute les coordonnées sur le web… »
5. « Tes plongées ici », titre, puis « Aucune plongée ici pour l’instant »
6. « Infos du site », titre et contenu
7. « Pour modifier ce site, passe par le web »

## 3. Écarts et questions

### À trancher

1. **« Réessayer » sur un élément bloqué** (61) : le protocole ne connaît pas l'échec répété d'un seul élément. Une panne de réseau ou du serveur arrête toute la synchronisation, et un élément refusé (`failed`) reçoit la même réponse s'il repart inchangé. Dessiné comme le brief le demande, sur la n° 122. Recommandation : ne garder que « Abandonner cette modification » pour ces refus, et « Réessayer » sur l'échec global (60).
2. **Fond de carte** (40, 41, 44) : le fournisseur de tuiles n'est pas choisi (plan, § 8.5). « © OpenStreetMap » est provisoire : la mention exacte dépend de ce choix.
3. **Groupes de sites** (40) : le brief ne prévoit que des marqueurs par site. À l'échelle d'une côte, ils se recouvrent. Proposition : un marqueur à double anneau additionne les plongées des sites proches, un appui agrandit la carte.

### Écarts au brief

- **Capture en plus** : `44-site-detail-no-position-ios`, pour montrer « Position à préciser » et un site sans plongée.
- **`44-site-detail-*`** : cadres plus hauts que l'écran.
- **Conflit** : deux blocs l'un sous l'autre, car les notes sont trop longues pour deux colonnes.
- **Agrandir, réduire, tout voir** : boutons ajoutés, pour ne pas dépendre du pincement. Pas de bouton de géolocalisation.

### Choix d'interprétation

- **62** : l'app affiche déjà la version du serveur, la tienne est gardée en brouillon. Fermer la modale repousse le choix sans rien perdre. La n° 125 est à 30,8 m dans S2 : ici, les deux versions ont corrigé cette valeur.
- **62, « sur le web »** : le serveur ne dit pas d'où vient la modification. Si l'app ne peut pas le savoir, écrire « ailleurs ».
- **63** : un avis en haut du Carnet, gardé jusqu'à « J'ai compris ». La plongée est nommée par son site et sa date, jamais par son numéro : il est calculé et change après une suppression.
- **63, modification abandonnée** : cas d'un appareil resté trop longtemps hors ligne, après une resynchronisation complète.
- **61, « Abandonner cette modification »** : demande une confirmation (alerte de `38-dive-form-discard-ios`), non redessinée.
- **60, resynchronisation complète** : pas de pourcentage, le total n'est pas connu.
- **64** : sur Android, « Ouvre Google Play ».
- **43** : les régions sont par ordre alphabétique, les sites par nombre de plongées.
- **44** : aucune action de modification. Le turquoise de la profondeur reste réservé au record du carnet : sur un autre site, la valeur est blanche.

### Limites des captures

- La carte est un dessin simplifié : côtes, lieux et positions sont approximatifs. Le style réel viendra de MapLibre et des tuiles choisies.
- iOS est rendu avec Inter à la place de SF Pro, non redistribuable. Android utilise Roboto.

### Données ajoutées, à reprendre dans S5

- 21 sites : Bretagne 3, Corse 6, Esterel 2, Marseille 4, Var 6. Sans position : La Basse Jaune, Grotte de la Revellata.
- Pointe de la Revellata : 8 plongées depuis juin 2025 (n° 127, 121, 120, 112, 111, 98, 97, 91). La n° 128 de S3 n'est pas comptée.
- En attente : n° 127, 126 et 125. Bloquées : n° 124 et 122.
