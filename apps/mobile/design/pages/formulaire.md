# 30 à 39 · Formulaire et suppression (S3)

Les composants viennent de S1. Le code exporté est dans `mockups/s3/`. Points à trancher : § 3.

Canevas : https://claude.ai/artifact/GcSUTGZ45i6jzSE3JMqwqN

Toutes les captures sont en @3x. iOS en pt, Android en dp.

| Capture                              | Taille logique          |
| ------------------------------------ | ----------------------- |
| `30-dive-form-ios.png`               | 393 × 1153 (cadre haut) |
| `30-dive-form-sections-ios.png`      | 393 × 3058 (cadre haut) |
| `30-dive-form-ios-200.png`           | 393 × 2179 (cadre haut) |
| `30-dive-form-android.png`           | 412 × 915               |
| `31-dive-form-keyboard-ios.png`      | 393 × 852               |
| `31-dive-form-keyboard-android.png`  | 412 × 915               |
| `32-site-picker-ios.png`             | 393 × 852               |
| `32-site-picker-android.png`         | 412 × 915               |
| `33-site-quick-create-ios.png`       | 393 × 852               |
| `33-site-quick-create-android.png`   | 412 × 915               |
| `34-team-picker-ios.png`             | 393 × 852               |
| `34-team-picker-android.png`         | 412 × 915               |
| `35-dive-form-datetime-ios.png`      | 393 × 852               |
| `35-dive-form-datetime-android.png`  | 412 × 915               |
| `36-dive-form-errors-ios.png`        | 393 × 2075 (cadre haut) |
| `36-dive-form-errors-ios-200.png`    | 393 × 4165 (cadre haut) |
| `36-dive-form-server-errors-ios.png` | 393 × 1620 (cadre haut) |
| `37-dive-form-warnings-ios.png`      | 393 × 1215 (cadre haut) |
| `38-dive-form-edit-ios.png`          | 393 × 1179 (cadre haut) |
| `38-dive-form-discard-ios.png`       | 393 × 852               |
| `38-dive-saved-toast-ios.png`        | 393 × 852               |
| `39-dive-delete-ios.png`             | 393 × 852               |
| `39-dive-deleted-ios.png`            | 393 × 852               |

## 1. Tokens proposés

Aucune couleur nouvelle. S'ajoute aux listes de S1 et S2.

| Valeur                                                                                              | Usage                                                                           |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `modalTitle` 15 / 20 · 600 (Android 20 / 26 · 400)                                                  | Titre de la modale, avec « n° 128 » dessous en 13 / 18                          |
| En-tête de modale : 111 pt (iOS), 104 dp (Android), zone sûre comprise                              | Formulaire                                                                      |
| Section repliée : 68 minimum, marge 12 × 16, rayon 14                                               | Sections 2 à 6                                                                  |
| Pastille de numéro : 28                                                                             | Numéro de section                                                               |
| Pastille d'état : icône 22                                                                          | Complète `success`, partielle `textMedium`, vide `textLow`, à corriger `danger` |
| Barre collante : bouton 50 (Android 48) et ligne de brouillon, fond `surface0`, bord `borderStrong` | Enregistrer                                                                     |
| Barre au-dessus du clavier : 44 (Android 48), fond `surface2`                                       | Précédent, Suivant, OK                                                          |
| Zone de notes : 120 minimum                                                                         | S'agrandit avec le texte                                                        |
| Alerte et feuille d'actions iOS : rayon 32, largeur d'alerte 301                                    | Dessinées par le système                                                        |
| Boîte de l'heure Android : 328 de large, cadran 256                                                 | Dessinée par le système                                                         |

## 2. Ordre de lecture

### `30-dive-form-ios`

1. « Annuler », bouton
2. « Nouvelle plongée, numéro 128 », titre (le focus y entre)
3. « Enregistrer », bouton
4. « L’essentiel, section 1 sur 6 », titre, puis « les champs marqués d’une étoile sont obligatoires »
5. « Site, obligatoire, aucun choix », bouton
6. « Numéro de plongée, 128, calculé selon la date », texte (pas un champ)
7. « Date, obligatoire, jeudi 9 avril 2026 », bouton
8. « Immersion, obligatoire, à remplir », puis « Sortie », boutons
9. « Durée, en minutes, calculée depuis les heures, modifiable », champ
10. « Profondeur max, en mètres, obligatoire », champ
11. Sections 2 à 6 : « Déroulé, section 2 sur 6, vide, réduite », bouton, et ainsi de suite
12. « Enregistrer la plongée », bouton
13. « Brouillon enregistré sur l’appareil à 10 heures 42 », texte, jamais annoncé tout seul

### `30-dive-form-sections-ios`

1. Suite de `30-dive-form-ios`. Chaque section ouverte se lit « Déroulé, section 2 sur 6, complète, développée », puis ses champs de haut en bas.
2. « Palier de sécurité, fait pendant la remontée, activé », interrupteur, puis sa durée et sa profondeur
3. « Paliers de décompression, imposés par ton ordinateur ou tes tables, activé », puis « Paliers respectés », interrupteurs
4. « Plongée successive, activé, proposé : 3 heures 30 après la plongée 127 », interrupteur
5. « Lucas Bernard », puis « Niveau, N3 », bouton, puis « Retirer Lucas Bernard », bouton
6. « Gaz, Nitrox 32, sélectionné, 2 sur 4 », et de même pour chaque choix
7. « Pression fin, en bars, 70, 130 bars consommés », champ
8. « Mérou brun, 2, retirer », bouton

### `30-dive-form-ios-200`

Identique à `30-dive-form-ios`.

### `30-dive-form-android`

1. « Annuler », bouton (croix)
2. « Nouvelle plongée, numéro 128 », titre (le focus y entre)
3. « Enregistrer », bouton
4. « L’essentiel, section 1 sur 6 », titre, puis « les champs marqués d’une étoile sont obligatoires »
5. « Site, obligatoire, aucun choix », bouton
6. « Numéro de plongée, 128, calculé selon la date », texte (pas un champ)
7. « Date, obligatoire, jeudi 9 avril 2026 », bouton
8. « Immersion, obligatoire, à remplir », puis « Sortie », boutons
9. « Durée, en minutes, calculée depuis les heures, modifiable », champ
10. « Profondeur max, en mètres, obligatoire », champ
11. Sections 2 à 6 : « Déroulé, section 2 sur 6, vide, réduite », bouton, et ainsi de suite
12. « Enregistrer la plongée », bouton
13. « Brouillon enregistré sur l’appareil à 10 heures 42 », texte, jamais annoncé tout seul

### `31-dive-form-keyboard-ios`

1. Le focus est sur « Profondeur max, en mètres, obligatoire, 28,5 », champ
2. « Champ précédent », bouton
3. « Champ suivant », bouton
4. « OK, fermer le clavier », bouton
5. Pavé décimal

### `31-dive-form-keyboard-android`

1. Le focus est sur « Profondeur max, en mètres, obligatoire, 28,5 », champ
2. « Champ précédent », bouton
3. « Champ suivant », bouton
4. « OK, fermer le clavier », bouton
5. Pavé décimal

### `32-site-picker-ios`

1. « Choisir un site », titre de la sheet
2. « Fermer », bouton
3. « Rechercher, revel », champ, en cours de saisie
4. « Effacer la recherche », bouton
5. « 2 sites trouvés » (annoncé après une pause)
6. « Pointe de la Revellata, Calvi, Corse, 8 plongées », bouton
7. « Grotte de la Revellata, Calvi, Corse, aucune plongée », bouton
8. « Créer le site Revel », bouton
9. Clavier

### `32-site-picker-android`

1. « Choisir un site », titre de la sheet
2. « Fermer », bouton
3. « Rechercher, revel », champ, en cours de saisie
4. « Effacer la recherche », bouton
5. « 2 sites trouvés » (annoncé après une pause)
6. « Pointe de la Revellata, Calvi, Corse, 8 plongées », bouton
7. « Grotte de la Revellata, Calvi, Corse, aucune plongée », bouton
8. « Créer le site Revel », bouton
9. Clavier

### `33-site-quick-create-ios`

1. « Retour au choix du site », bouton
2. « Nouveau site », titre de la sheet
3. « Nom, obligatoire, Revel », champ, en cours de saisie
4. « Région, Calvi, Corse, comme ta dernière plongée, modifiable », champ
5. « Type, facultatif » : six boutons, « Tombant, non sélectionné », etc.
6. « Position à préciser sur le web »
7. « Créer », bouton, lu en dernier
8. Clavier

### `33-site-quick-create-android`

1. « Retour au choix du site », bouton
2. « Nouveau site », titre de la sheet
3. « Nom, obligatoire, Revel », champ, en cours de saisie
4. « Région, Calvi, Corse, comme ta dernière plongée, modifiable », champ
5. « Type, facultatif » : six boutons, « Tombant, non sélectionné », etc.
6. « Position à préciser sur le web »
7. « Créer », bouton, lu en dernier
8. Clavier

### `34-team-picker-ios`

1. « Ajouter un plongeur », titre de la sheet
2. « Fermer », bouton
3. « Rechercher, nadia », champ, en cours de saisie
4. « Effacer la recherche », bouton
5. « Nadia Benali, 1 plongée ensemble, ajouter », bouton
6. « Ajouter Nadia, nouveau plongeur », bouton
7. « Fréquents », titre
8. « Lucas Bernard, 24 plongées ensemble, déjà ajouté »
9. « Inès Moreau, 18 plongées ensemble, ajouter », bouton
10. Clavier

### `34-team-picker-android`

1. « Ajouter un plongeur », titre de la sheet
2. « Fermer », bouton
3. « Rechercher, nadia », champ, en cours de saisie
4. « Effacer la recherche », bouton
5. « Nadia Benali, 1 plongée ensemble, ajouter », bouton
6. « Ajouter Nadia, nouveau plongeur », bouton
7. « Fréquents », titre
8. « Lucas Bernard, 24 plongées ensemble, déjà ajouté »
9. « Inès Moreau, 18 plongées ensemble, ajouter », bouton
10. Clavier

### `35-dive-form-datetime-ios`

1. « Heure de sortie », titre du panneau (le focus y entre)
2. « Heures, 15 », réglable
3. « Minutes, 14 », réglable
4. « OK », bouton
5. À la fermeture, le focus revient sur « Sortie, 15 heures 14 » et « Durée, 44 minutes » est annoncé

### `35-dive-form-datetime-android`

1. « Heure de sortie », titre de la boîte
2. « 15, heures, sélectionné », puis « 14, minutes », boutons
3. Cadran
4. « Saisir au clavier », « Annuler », « OK », boutons
5. À la fermeture, comme sur iOS

### `36-dive-form-errors-ios`

1. « 2 champs à corriger », annoncé ; le focus y va
2. « Sortie », puis « Pression fin », boutons qui mènent au champ
3. En-tête et formulaire comme `30-dive-form-ios`
4. « Sortie, 14 heures 12, erreur, la sortie doit être après l’immersion… », bouton
5. « Équipement et gaz, section 4 sur 6, à corriger, développée », bouton
6. « Pression fin, 210 bars, erreur, la pression de fin doit être inférieure… », champ

### `36-dive-form-errors-ios-200`

Identique à `36-dive-form-errors-ios`.

### `36-dive-form-server-errors-ios`

1. « Le serveur a refusé ces valeurs, 1 champ à corriger, ta saisie est gardée », annoncé ; le focus y va
2. « Palanquée », bouton qui mène à la section
3. « Palanquée, section 3 sur 6, à corriger, développée », bouton
4. « Membre introuvable », puis « Retirer le membre introuvable », bouton
5. « Erreur, un membre de la palanquée n’existe plus : retire-le ou choisis-en un autre »

### `37-dive-form-warnings-ios`

Comme `30-dive-form-ios`. « Profondeur max, 41 mètres, attention, au-delà de 40 mètres, limite d’un N2 encadré, vérifie la valeur » est annoncé en quittant le champ, sans déplacer le focus.

### `38-dive-form-edit-ios`

Comme `30-dive-form-ios`, avec « Modifier la plongée, numéro 127 » et « Enregistrer les modifications ».

### `38-dive-form-discard-ios`

1. « Quitter sans enregistrer ? », titre de l’alerte, puis le message
2. « Quitter », bouton
3. « Rester », bouton
4. Le reste de l’écran est ignoré

### `38-dive-saved-toast-ios`

1. « Plongée 128 enregistrée, en attente de synchronisation », annoncé sans déplacer le focus
2. Le détail, comme `23-dive-detail-pending-ios`

### `39-dive-delete-ios`

1. « Supprimer la plongée 127 ? », titre, puis le message
2. « Supprimer », bouton, action destructive
3. « Annuler », bouton
4. Le reste de l’écran est ignoré

### `39-dive-deleted-ios`

1. « Plongée 127 supprimée », annoncé
2. « Carnet », titre : le focus y revient
3. La suite comme `10-dives-ios`

## 3. Écarts et questions

### Tranché (2026-12-22)

1. **N° de plongée** : ARCHITECTURE (D26) le calcule selon la date et ne le stocke jamais. Le champ est en lecture seule, avec un cadenas et « Calculé selon la date », et l'avertissement « Le n° 127 existe déjà dans ton carnet » n'est pas dessiné. `37-dive-form-warnings-ios` ne montre que la profondeur.
2. **Paliers de décompression** : un interrupteur seul. Le détail (profondeur, durée) n'est pas enregistré (D-16), donc pas de champs ni de « Ajouter un palier ».
3. **Plongée successive** : un interrupteur seul, avec dessous une proposition en texte (« Proposé : 3 h 30 après la n° 127 »). L'intervalle n'est pas enregistré (D-17), donc pas de champ.
4. **« Paliers respectés »** : gardé dans « Déroulé », car le modèle le requiert et le web l'affiche.
5. **Refus du serveur sur la palanquée** : `422 invalid-reference` ne dit pas quel membre manque. Message générique « Un membre de la palanquée n'existe plus : retire-le ou choisis-en un autre. », et la ligne du membre disparu porte « Introuvable », sans nom.

### Écarts au brief

- **Captures plus hautes que l'écran** : tous les cadres marqués « cadre haut ». À l'écran, le contenu défile sous la barre collante. `30-dive-form-sections-ios` commence à la section 2.
- **Barre collante masquée** quand le clavier ou la roue de l'heure est ouvert.
- **Une seule action en turquoise** : la barre collante. « Enregistrer » dans l'en-tête reste neutre.
- **Section à corriger** : quatrième état de la pastille, en plus de complète, partielle et vide.

### Choix d'interprétation

- Site, date et heures sont des boutons qui ouvrent un sélecteur, pas des champs de texte.
- `37` : 41 m est l'exemple qui déclenche le message, tel qu'il existe sur le web.
- `36` serveur : la plongée n° 124, celle qui porte « À corriger » dans S2.
- Plongeur déjà rencontré : aucun niveau dans la recherche, il se choisit ensuite dans la palanquée.
- `39-dive-deleted-ios` : la n° 127 était la plus profonde ; après sa suppression, la n° 125 (30,8 m) prend le turquoise. Avec un numéro calculé (D26), supprimer une plongée plus ancienne décalerait les numéros suivants.
- Texte à 200 % : une colonne, choix segmentés empilés, numéros de section masqués. En-tête et icônes ne grandissent pas.

### À prévoir au codage

- Le pavé décimal d'iOS n'a pas de signe moins : il faut une autre saisie pour une température négative.
- Les choix segmentés facultatifs n'ont pas de retour à « non renseigné » sur la maquette. Un second appui sur le choix actif peut l'effacer.

### Limites des captures

- iOS est rendu avec Inter à la place de SF Pro, non redistribuable. Android utilise Roboto.
- Claviers et sélecteurs d'heure sont des éléments du système, redessinés pour situer l'écran : leur contenu fait foi, pas leur dessin.

### Données ajoutées, à reprendre dans S4 et S5

- N° 128 : jeudi 9 avril 2026, Pointe de la Revellata, 14:30 à 15:14, 44 min, 28,5 m, Nitrox 32, successive (3 h 30 après la n° 127), palanquée Lucas et Inès.
- Site sans plongée : Grotte de la Revellata, Calvi, Corse.
- Binômes : Lucas Bernard, Inès Moreau, Hugo Petit, Sarah Lefèvre, Nadia Benali.
