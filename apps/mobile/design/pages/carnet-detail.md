# 10 à 15, 20 à 23 · Carnet et détail (S2)

Deux décisions du porteur le 2026-12-22 (§ 3). Les composants viennent de S1. Le code exporté est dans `../mockups/s2/`.

Canevas : https://claude.ai/artifact/8Wco37bj7wPh3n9N95vF2f

Toutes les captures sont en @3x. iOS en pt, Android en dp.

| Capture                             | Taille logique          |
| ----------------------------------- | ----------------------- |
| `10-dives-ios.png`                  | 393 × 852               |
| `10-dives-pending-ios.png`          | 393 × 1246 (cadre haut) |
| `10-dives-refresh-ios.png`          | 393 × 852               |
| `10-dives-ios-200.png`              | 393 × 1133 (cadre haut) |
| `10-dives-android.png`              | 412 × 915               |
| `11-dives-search-ios.png`           | 393 × 852               |
| `11-dives-search-android.png`       | 412 × 915               |
| `12-dives-filters-ios.png`          | 393 × 852               |
| `12-dives-filters-android.png`      | 412 × 915               |
| `13-dives-no-results-ios.png`       | 393 × 852               |
| `14-dives-empty-ios.png`            | 393 × 852               |
| `15-dives-first-sync-ios.png`       | 393 × 852               |
| `15-dives-first-sync-error-ios.png` | 393 × 852               |
| `20-dive-detail-ios.png`            | 393 × 852               |
| `20-dive-detail-scrolled-ios.png`   | 393 × 1924 (cadre haut) |
| `20-dive-detail-ios-200.png`        | 393 × 5872 (cadre haut) |
| `20-dive-detail-android.png`        | 412 × 915               |
| `20-dive-detail-menu-ios.png`       | 393 × 852               |
| `20-dive-detail-menu-android.png`   | 412 × 915               |
| `21-dive-detail-partial-ios.png`    | 393 × 2302 (cadre haut) |
| `22-dive-not-found-ios.png`         | 393 × 852               |
| `23-dive-detail-pending-ios.png`    | 393 × 852               |
| `23-dive-detail-invalid-ios.png`    | 393 × 852               |
| `23-dive-detail-refused-ios.png`    | 393 × 852               |

## 1. Tokens proposés

Aucune couleur nouvelle. S'ajoute à la liste de S1.

| Valeur                                           | Usage                                                     |
| ------------------------------------------------ | --------------------------------------------------------- |
| `siteTitle` 28 / 34 · 700 (Android 500) · -0,3   | Nom du site en tête du détail                             |
| Bouton retour iOS 44 de haut, fond `surface2`    | « ‹ Carnet » ; dessiné par le système sur iOS 26          |
| Tuile de mesure : marge 14 × 16, écart 12        | Les quatre mesures du détail                              |
| Ligne libellé / valeur : 44 minimum              | Cartes du détail                                          |
| Étiquette 28 de haut                             | Palier OK, Nitrox 32, espèces (même gabarit que le badge) |
| Barre de temps : 10 de haut, palier en `success` | Déroulé                                                   |
| Barre de progression : 6 de haut                 | Premier chargement                                        |
| Curseur iOS : rail 6, poignée 38 × 24            | Profondeur max                                            |
| Curseur Android : rail 16, poignée 4 × 44        | Profondeur max                                            |
| Menu iOS : rayon 20, largeur 240                 | Menu « … » ; dessiné par le système                       |
| Menu Android : rayon 6, largeur 200              | Material demande 4 ; 6 est le plus proche de l'échelle    |
| Mini-carte : 150 de haut, rayon 10               | Carte « Site »                                            |
| Pastille d'état vide : 64                        | États vide, sans résultat, erreur, introuvable            |

## 2. Ordre de lecture

### `10-dives-ios`

1. « Carnet », titre
2. « Nouvelle plongée », bouton
3. « À jour, synchronisé il y a 2 minutes », bouton, ouvre le détail
4. « Rechercher : site, plongeur, note », champ
5. « Filtres », puis Période, Région, Profondeur, Gaz, boutons
6. « 127 plongées, 84 heures 23 minutes »
7. « Trier : plus récentes », bouton
8. « Avril 2026, 2 plongées, 1 heure 40 », titre
9. « Plongée 127, jeudi 9 avril, Pointe de la Revellata, Calvi, Corse, 32,4 mètres, plongée la plus profonde, 48 minutes, avec Lucas Bernard et Inès Moreau », bouton
10. « Plongée 126… », puis « Mars 2026 », titre, et ses plongées
11. Onglets : « Carnet, sélectionné, 1 sur 3 », « Sites », « Réglages »

### `10-dives-pending-ios`

Comme `10-dives-ios`, avec « 3 modifications en attente, 2 bloquées, voir le détail de la synchronisation », bouton, à la place de « À jour », et, à la fin de chaque carte, « en attente de synchronisation », « à corriger » ou « refusée ».

### `10-dives-refresh-ios`

Comme `10-dives-ios`. « Synchronisation en cours » est annoncé sans déplacer le focus, puis « À jour ».

### `10-dives-ios-200`

Identique à `10-dives-ios`.

### `10-dives-android`

1. « Carnet », titre
2. « Nouvelle plongée », bouton flottant, remonté avant la liste
3. « À jour, synchronisé il y a 2 minutes », bouton, ouvre le détail
4. « Rechercher : site, plongeur, note », champ
5. « Filtres », puis Période, Région, Profondeur, Gaz, boutons
6. « 127 plongées, 84 heures 23 minutes »
7. « Trier : plus récentes », bouton
8. « Avril 2026, 2 plongées, 1 heure 40 », titre
9. « Plongée 127, jeudi 9 avril, Pointe de la Revellata, Calvi, Corse, 32,4 mètres, plongée la plus profonde, 48 minutes, avec Lucas Bernard et Inès Moreau », bouton
10. « Plongée 126… », puis « Mars 2026 », titre, et ses plongées
11. Onglets : « Carnet, sélectionné, 1 sur 3 », « Sites », « Réglages »

### `11-dives-search-ios`

1. « Rechercher, revel », champ, en cours de saisie
2. « Effacer la recherche », bouton
3. « Fermer la recherche », bouton
4. « 8 plongées trouvées » (annoncé après une pause de saisie)
5. « Trier : plus récentes », bouton
6. Résultats par mois ; le surlignage n’est pas annoncé
7. Clavier

### `11-dives-search-android`

1. « Fermer la recherche », bouton
2. « Rechercher, revel », champ
3. « Effacer la recherche », bouton
4. « 8 plongées trouvées »
5. « Trier : plus récentes », bouton
6. Résultats par mois
7. Clavier

### `12-dives-filters-ios`

1. « Filtres et tri », titre de la sheet (le focus y entre)
2. « Réinitialiser », bouton
3. « Fermer », bouton
4. Période : « Tout, sélectionné, 4 sur 4 »
5. Région : « Corse, 31 plongées, sélectionné », etc.
6. « Profondeur max, minimum, 20 mètres », réglable, puis « maximum, 40 mètres », réglable
7. Gaz, Plongé avec (« Lucas Bernard, 24 plongées »), Trier par
8. « Afficher 23 plongées », bouton ; le nouveau nombre est annoncé après chaque changement

### `12-dives-filters-android`

1. « Filtres et tri », titre de la sheet (le focus y entre)
2. « Réinitialiser », bouton
3. « Fermer », bouton
4. Période : « Tout, sélectionné, 4 sur 4 »
5. Région : « Corse, 31 plongées, sélectionné », etc.
6. « Profondeur max, minimum, 20 mètres », réglable, puis « maximum, 40 mètres », réglable
7. Gaz, Plongé avec (« Lucas Bernard, 24 plongées »), Trier par
8. « Afficher 23 plongées », bouton ; le nouveau nombre est annoncé après chaque changement

### `13-dives-no-results-ios`

1. « Carnet », titre
2. « Nouvelle plongée », bouton
3. Ligne de synchronisation, recherche
4. « Filtres, 3 actifs », bouton
5. « Retirer le filtre Région : Bretagne », puis Profondeur, puis Gaz, boutons
6. « 0 plongée », tri
7. « Aucune plongée trouvée », titre, puis le message
8. « Retirer ce filtre, 6 plongées », bouton
9. « Tout réinitialiser », bouton
10. Onglets

### `14-dives-empty-ios`

1. « Carnet », titre
2. Ligne de synchronisation, bouton
3. « Ton carnet est vide », titre, puis le message
4. « Enregistrer ma première plongée », bouton
5. Onglets

### `15-dives-first-sync-ios`

1. « Carnet », titre
2. « Téléchargement de ton carnet, 84 plongées reçues », annoncé par paliers
3. L’explication
4. Onglets (les squelettes sont ignorés)

### `15-dives-first-sync-error-ios`

1. « Carnet », titre
2. « Le téléchargement n’a pas abouti », titre, annoncé à l’apparition
3. L’explication
4. « Réessayer », bouton
5. Onglets

### `20-dive-detail-ios`

1. « Retour au carnet », bouton
2. « Plus d’actions », bouton
3. « Plongée 127, Pointe de la Revellata », titre ; « ouvre la fiche du site »
4. « jeudi 9 avril 2026 à 10 heures 12 »
5. « Calvi, Corse »
6. « Palier de sécurité fait, Nitrox 32, bateau »
7. « Profondeur max, 32,4 mètres, ton record personnel »
8. « Durée, 48 minutes, sortie à 11 heures », puis eau au fond et visibilité, une mesure = un élément
9. « Déroulé », titre, puis chaque ligne « libellé, valeur » ; la barre de temps est ignorée
10. Palanquée, Équipement et gaz, Conditions, Notes et observations, Site : un titre par carte
11. Mention de partage
12. « Plongée précédente, 126, La Bibliothèque », bouton ; « Plongée suivante, aucune », désactivé
13. Onglets

### `20-dive-detail-scrolled-ios`

Suite de `20-dive-detail-ios`, à partir de « Palanquée ».

### `20-dive-detail-ios-200`

Identique à `20-dive-detail-ios`.

### `20-dive-detail-android`

1. « Retour au carnet », bouton
2. « Plus d’actions », bouton
3. « Plongée 127, Pointe de la Revellata », titre ; « ouvre la fiche du site »
4. « jeudi 9 avril 2026 à 10 heures 12 »
5. « Calvi, Corse »
6. « Palier de sécurité fait, Nitrox 32, bateau »
7. « Profondeur max, 32,4 mètres, ton record personnel »
8. « Durée, 48 minutes, sortie à 11 heures », puis eau au fond et visibilité, une mesure = un élément
9. « Déroulé », titre, puis chaque ligne « libellé, valeur » ; la barre de temps est ignorée
10. Palanquée, Équipement et gaz, Conditions, Notes et observations, Site : un titre par carte
11. Mention de partage
12. « Plongée précédente, 126, La Bibliothèque », bouton ; « Plongée suivante, aucune », désactivé
13. Onglets

### `20-dive-detail-menu-ios`

1. « Modifier », bouton (le focus entre dans le menu)
2. « Supprimer », bouton, action destructive
3. Le reste de l’écran est ignoré tant que le menu est ouvert

### `20-dive-detail-menu-android`

1. « Modifier », bouton
2. « Supprimer », bouton
3. Le reste de l’écran est ignoré

### `21-dive-detail-partial-ios`

Comme `20-dive-detail-ios`. Une section incomplète se lit « Conditions », titre, puis « Compléter les conditions », bouton, puis ses lignes. Une valeur absente se lit « Lest, non renseigné » : le tiret n’est jamais lu.

### `22-dive-not-found-ios`

1. « Retour au carnet », bouton (barre)
2. « Plongée introuvable », titre, puis le message
3. « Retour au carnet », bouton
4. Onglets

### `23-dive-detail-pending-ios`

Comme `20-dive-detail-ios`, avec le bandeau « En attente de synchronisation » lu entre les étiquettes et les mesures.

### `23-dive-detail-invalid-ios`

Comme `20-dive-detail-ios`, avec, entre les étiquettes et les mesures, le bandeau « À corriger. Un membre de la palanquée n’existe plus : retire-le ou choisis-en un autre. Ta saisie est gardée. », puis « Corriger », bouton.

### `23-dive-detail-refused-ios`

Comme `21-dive-detail-partial-ios`, sans « Compléter », avec, entre les étiquettes et les mesures, le bandeau « Refusée. Le serveur a refusé cette modification. L’abandonner remet la version du serveur. », puis « Abandonner cette modification », bouton, qui ouvre la confirmation de `61`.

## 3. Décisions et écarts

### Décidé (2026-12-22)

1. **Numéro de plongée** : « n° 127 » partout, cartes et détail. Le brief S2 écrivait « #127 ».
2. **Profondeur en turquoise** : dans le détail aussi, seulement sur la plongée la plus profonde du carnet, avec « Ton record personnel ». Les autres détails affichent la profondeur en `textHigh`.
3. **Ligne de synchronisation avec un élément bloqué** : « 3 en attente · 2 bloquées » (S6, remplace « 2 en attente · 1 à corriger »), la seconde partie en `warning` avec l'icône d'avertissement, jamais la couleur seule. État ajouté au badge des planches S1.
4. **Élément bloqué** (S6) : « À corriger » avec « Corriger », ou « Refusée » avec « Abandonner cette modification » seulement. Les deux en `warning`, avec une icône différente.
5. **Détail partiel** (S6) : un seul « Compléter » par section incomplète, dans son en-tête, qui ouvre le formulaire sur cette section. « Eau au fond » et « Visibilité » se complètent dans « Conditions ».

### Écarts au brief

- **Captures plus hautes que l'écran** : `10-dives-pending-ios` (sinon « À corriger » est hors champ), les deux `-200`, `20-dive-detail-scrolled-ios` et `21-dive-detail-partial-ios`. Le contenu est déroulé d'un seul tenant, la barre d'onglets est posée en bas.
- **« Avril 2026 · 6 plongées »** : les données fictives n'en ont que 2 en avril. J'affiche « 2 plongées · 1 h 40 ».
- **Premier chargement sans total** : le contrat de synchronisation (`packages/shared/src/sync.ts`) ne donne pas le nombre total. J'affiche les plongées reçues et une barre indéterminée, pas un pourcentage.
- **« À corriger »** : motif « Un membre de la palanquée n’existe plus : retire-le ou choisis-en un autre. » (texte de S3, repris en S6), un refus que seul le serveur peut faire. Les erreurs que le formulaire détecte déjà ne servent pas d'exemple. Le bandeau de S1 parlait d'un numéro en double, mais S3 ne traite pas le doublon comme bloquant.
- **« + » absent** du carnet vide (un seul appel demandé) et du premier chargement.
- **Carte « Site »** : elle montre aussi « Ta profondeur max ici », ajout de ma part.
- **« Plongé avec »** : 3 avatars puis « + 11 autres », pour que toute la sheet tienne sans défiler.
- **Camille dans la palanquée** : le brief la met en tête de liste. Icône neutre au lieu de « CD », selon la règle d'avatar de S1.

### Choix d'interprétation

- Texte trouvé : fond `surface3` et soulignement, pas de turquoise.
- Recherche Android : la barre de recherche remplace l'en-tête, sans bouton flottant ni onglets.
- Texte à 200 % : tout le contenu double, sauf le grand titre (× 1,5) et les noms de site du détail (× 1,7). Barres, onglets, avatars et icônes ne grandissent pas. Mesures sur une colonne, libellé au-dessus de la valeur, « Rechercher » à la place du texte d'aide long.
- La mini-carte est une illustration, pas un vrai fond de carte.

### Limites des captures

- iOS est rendu avec Inter à la place de SF Pro, non redistribuable. Android utilise Roboto.
- Le clavier et la Dynamic Island ont leurs propres couleurs : ce sont des éléments du système.

### Données ajoutées, à reprendre dans S3 à S5

| N°  | Date              | Site                                 | Profondeur | Durée  | Palanquée            |
| --- | ----------------- | ------------------------------------ | ---------- | ------ | -------------------- |
| 122 | sam. 15 nov. 2025 | Les Moines, Bretagne                 | 22 m       | 38 min | Camille, Nadia       |
| 121 | sam. 18 oct. 2025 | Pointe de la Revellata, Calvi, Corse | 28,1 m     | 44 min | Camille, Lucas       |
| 120 | ven. 17 oct. 2025 | Pointe de la Revellata, Calvi, Corse | 24,5 m     | 46 min | Camille, Lucas, Inès |

- 123 : Sec de la Lune (nom seul, tuile « suivante » du n° 122).
- Immersion et sortie : n° 126 14:30 à 15:22 ; n° 124 14:05 à 14:50.
- N° 127 : air 18 °C, ensoleillé, mer calme, courant faible, structure Calvi Plongée, espèces Mérou brun · 2, Barracudas, Gorgones rouges, Murène.
- Régions : Var 48, Corse 31, Marseille 22, Bretagne 17, Esterel 9 (127 au total). Compteurs : Lucas 24, Inès 18, Hugo 11.
