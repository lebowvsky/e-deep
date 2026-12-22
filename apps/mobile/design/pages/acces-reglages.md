# 50 à 56 et 70 à 76 · Accès, démarrage, compte et réglages (S5)

Les composants viennent de S1. Le code exporté est dans `mockups/s5/`. Points à trancher : § 3.

Canevas : https://claude.ai/artifact/66PPqHawLTQyM3rXvtVLpH

Toutes les captures sont en @3x. iOS en pt, Android en dp.

| Capture                                  | Taille logique          |
| ---------------------------------------- | ----------------------- |
| `50-startup-ios.png`                     | 393 × 852               |
| `50-startup-failed-ios.png`              | 393 × 852               |
| `51-login-ios.png`                       | 393 × 852               |
| `51-login-ios-200.png`                   | 393 × 913 (cadre haut)  |
| `51-login-keyboard-ios.png`              | 393 × 852               |
| `51-login-keyboard-android.png`          | 412 × 915               |
| `51-login-busy-ios.png`                  | 393 × 852               |
| `51-login-error-ios.png`                 | 393 × 852               |
| `51-login-rate-limited-ios.png`          | 393 × 852               |
| `51-login-network-ios.png`               | 393 × 852               |
| `51-login-server-ios.png`                | 393 × 852               |
| `52-session-expired-ios.png`             | 393 × 852               |
| `53-other-diver-ios.png`                 | 393 × 852               |
| `53-other-diver-pending-ios.png`         | 393 × 852               |
| `54-onboarding-required-ios.png`         | 393 × 852               |
| `55-session-unavailable-ios.png`         | 393 × 852               |
| `56-data-unreadable-ios.png`             | 393 × 852               |
| `70-settings-ios.png`                    | 393 × 1068 (cadre haut) |
| `70-settings-android.png`                | 412 × 1086 (cadre haut) |
| `71-consent-ios.png`                     | 393 × 852               |
| `71-consent-checked-ios.png`             | 393 × 852               |
| `72-sign-out-ios.png`                    | 393 × 852               |
| `72-sign-out-pending-ios.png`            | 393 × 852               |
| `73-sign-out-all-ios.png`                | 393 × 852               |
| `73-sign-out-all-done-ios.png`           | 393 × 852               |
| `74-delete-account-ios.png`              | 393 × 852               |
| `74-delete-account-keyboard-android.png` | 412 × 915               |
| `74-delete-account-error-ios.png`        | 393 × 852               |
| `74-delete-account-busy-ios.png`         | 393 × 852               |
| `74-delete-account-done-ios.png`         | 393 × 852               |
| `75-wipe-device-ios.png`                 | 393 × 852               |
| `75-wipe-device-pending-ios.png`         | 393 × 852               |
| `76-about-ios.png`                       | 393 × 852               |
| `76-about-android.png`                   | 412 × 915               |

## 1. Tokens proposés

Aucune couleur nouvelle. S'ajoute aux listes de S1 à S4.

| Valeur                                                                              | Usage                                                             |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Symbole : 120                                                                       | Démarrage                                                         |
| Logo complet : 208 de large                                                         | Connexion, À propos                                               |
| Titre d'écran sans barre : 28 / 34 · 700                                            | Nouvel accord, Supprimer mon compte (iOS)                         |
| Bandeau : rayon 14, marges 14 × 16, icône 20                                        | Refus, session expirée, confirmation                              |
| Bouton afficher le mot de passe : cible 44 (Android 48), icône 22                   | Champs de mot de passe                                            |
| Bouton en attente : fond `surface1`, texte `textMed`                                | « Se connecter · 0:42 », car le temps restant est une information |
| Groupe de réglages : titre 8 au-dessus, 24 entre groupes, lignes de 52 (Android 56) | Réglages, À propos                                                |
| Case de l'accord : 24, carte entière cliquable, bord `accent` une fois cochée       | Nouvel accord                                                     |
| Alerte iOS : largeur 301, rayon 32                                                  | Dessinée par le système                                           |

## 2. Ordre de lecture

### `50-startup-ios`

« E-Deep », image. Rien n’est annoncé si l’écran dure moins d’une seconde.

### `50-startup-failed-ios`

1. « Démarrage impossible », titre (le focus y entre), puis le message
2. « Réessayer », bouton

### `51-login-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « E-mail », champ
4. « Mot de passe », champ masqué
5. « Afficher le mot de passe », bouton
6. « Se connecter », bouton
7. « Mot de passe oublié ? », lien, ouvre le navigateur
8. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
9. « Effacer les données de cet appareil », bouton

### `51-login-ios-200`

Identique à `51-login-ios`.

### `51-login-keyboard-ios`

1. Le focus est sur « E-mail, camille.durand@ex », champ, en cours de saisie
2. « Mot de passe » et la suite se lisent après le champ actif
3. Clavier, touche « Suivant »

### `51-login-keyboard-android`

1. Le focus est sur « E-mail, camille.durand@ex », champ, en cours de saisie
2. « Mot de passe » et la suite se lisent après le champ actif
3. Clavier, touche « Suivant »

### `51-login-busy-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « E-mail », champ
4. « Mot de passe », champ masqué
5. « Afficher le mot de passe », bouton
6. « Connexion en cours », bouton occupé, annoncé
7. « Mot de passe oublié ? », lien, ouvre le navigateur
8. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
9. « Effacer les données de cet appareil », bouton

### `51-login-error-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « E-mail ou mot de passe incorrect », annoncé (le focus y va)
4. « E-mail », champ
5. « Mot de passe », champ masqué
6. « Afficher le mot de passe », bouton
7. « Se connecter », bouton
8. « Mot de passe oublié ? », lien, ouvre le navigateur
9. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
10. « Effacer les données de cet appareil », bouton

### `51-login-rate-limited-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « Trop de tentatives. Réessaie dans 42 secondes », annoncé une seule fois : le compte à rebours n’est pas relu
4. « E-mail », champ
5. « Mot de passe », champ masqué
6. « Afficher le mot de passe », bouton
7. « Se connecter », bouton désactivé. « Tu peux réessayer » est annoncé à la fin
8. « Mot de passe oublié ? », lien, ouvre le navigateur
9. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
10. « Effacer les données de cet appareil », bouton

### `51-login-network-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « Impossible de joindre E-Deep. Vérifie ta connexion », annoncé (le focus y va)
4. « E-mail », champ
5. « Mot de passe », champ masqué
6. « Afficher le mot de passe », bouton
7. « Se connecter », bouton
8. « Mot de passe oublié ? », lien, ouvre le navigateur
9. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
10. « Effacer les données de cet appareil », bouton

### `51-login-server-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « E-Deep est momentanément indisponible… », annoncé (le focus y va)
4. « E-mail », champ
5. « Mot de passe », champ masqué
6. « Afficher le mot de passe », bouton
7. « Se connecter », bouton
8. « Mot de passe oublié ? », lien, ouvre le navigateur
9. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
10. « Effacer les données de cet appareil », bouton

### `52-session-expired-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « Ta session a expiré. Reconnecte-toi : tes 3 modifications sont gardées sur l’appareil », annoncé
4. « E-mail », champ
5. « Mot de passe », champ masqué
6. « Afficher le mot de passe », bouton
7. « Se connecter », bouton
8. « Mot de passe oublié ? », lien, ouvre le navigateur
9. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
10. « Effacer les données de cet appareil », bouton

### `53-other-diver-ios`

1. « Effacer les données de l’ancien compte ? », titre de l’alerte (le focus y entre), puis le message
2. « Effacer et continuer », bouton
3. « Annuler », bouton
4. Le reste de l’écran est ignoré

### `53-other-diver-pending-ios`

1. « Effacer les données de l’ancien compte ? », titre de l’alerte (le focus y entre), puis le message
2. « Effacer et continuer », bouton
3. « Annuler », bouton
4. Le reste de l’écran est ignoré

### `54-onboarding-required-ios`

1. « Termine la création de ton compte sur le web », titre (le focus y entre), puis le message
2. « Ouvrir edeep-diving.com », bouton
3. « Se déconnecter », bouton

### `55-session-unavailable-ios`

1. « Connexion impossible », titre (le focus y entre), puis le message
2. « Réessayer », bouton
3. « Se déconnecter », bouton

### `56-data-unreadable-ios`

1. « Données illisibles », titre (le focus y entre), puis le message
2. « Réessayer », bouton
3. « Se déconnecter », bouton
4. « Se déconnecter efface les données de cet appareil… », lu aussi comme indication du bouton

### `70-settings-ios`

1. « Réglages », titre
2. « Compte », titre, puis « Camille Durand, camille.durand@example.com, niveau N2 »
3. « Synchronisation », titre, puis « À jour, dernière synchronisation il y a 2 minutes, voir le détail », bouton, et « Synchroniser maintenant », bouton
4. « Appareil », titre, puis « Effacer les données de cet appareil », bouton
5. « Session », titre, puis « Se déconnecter » et « Déconnecter tous les appareils », boutons
6. « Zone sensible », titre, puis « Supprimer mon compte », bouton, action destructive
7. « À propos », titre, puis « Version 1.0.0, build 42 » et « Mentions, attributions et licences », bouton
8. Onglets, « Réglages » sélectionné

### `70-settings-android`

1. « Réglages », titre
2. « Compte », titre, puis « Camille Durand, camille.durand@example.com, niveau N2 »
3. « Synchronisation », titre, puis « À jour, dernière synchronisation il y a 2 minutes, voir le détail », bouton, et « Synchroniser maintenant », bouton
4. « Appareil », titre, puis « Effacer les données de cet appareil », bouton
5. « Session », titre, puis « Se déconnecter » et « Déconnecter tous les appareils », boutons
6. « Zone sensible », titre, puis « Supprimer mon compte », bouton, action destructive
7. « À propos », titre, puis « Version 1.0.0, build 42 » et « Mentions, attributions et licences », bouton
8. Onglets, « Réglages » sélectionné

### `71-consent-ios`

1. « Notre politique a changé », titre (le focus y entre), puis le message
2. « Lire la politique de confidentialité », lien, ouvre le navigateur
3. Le texte complet de l’accord, case à cocher, non cochée
4. « Accepter et continuer, coche d’abord la case », bouton désactivé (critique, A7)
5. « Refuser », bouton
6. « Sans ton accord, ton carnet ne peut pas être conservé : refuser revient à supprimer ton compte »
7. « Se déconnecter », bouton

### `71-consent-checked-ios`

1. « Notre politique a changé », titre (le focus y entre), puis le message
2. « Lire la politique de confidentialité », lien, ouvre le navigateur
3. Le texte complet de l’accord, case à cocher, cochée
4. « Accepter et continuer », bouton
5. « Refuser », bouton
6. « Sans ton accord, ton carnet ne peut pas être conservé : refuser revient à supprimer ton compte »
7. « Se déconnecter », bouton

### `72-sign-out-ios`

1. « Se déconnecter ? », titre de l’alerte (le focus y entre), puis le message
2. « Se déconnecter », bouton
3. « Annuler », bouton
4. Le reste de l’écran est ignoré

### `72-sign-out-pending-ios`

1. « Se déconnecter ? », titre de l’alerte (le focus y entre), puis le message
2. « Synchroniser d’abord », bouton
3. « Se déconnecter quand même », bouton
4. « Annuler », bouton
5. Le reste de l’écran est ignoré

### `73-sign-out-all-ios`

1. « Déconnecter tous les appareils ? », titre de l’alerte (le focus y entre), puis le message
2. « Tout déconnecter », bouton
3. « Annuler », bouton
4. Le reste de l’écran est ignoré

### `73-sign-out-all-done-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « Tous tes appareils sont déconnectés. Reconnecte-toi pour continuer sur cet appareil », annoncé
4. « E-mail », champ
5. « Mot de passe », champ masqué
6. « Afficher le mot de passe », bouton
7. « Se connecter », bouton
8. « Mot de passe oublié ? », lien, ouvre le navigateur
9. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
10. « Effacer les données de cet appareil », bouton

### `74-delete-account-ios`

1. « Annuler », bouton
2. « Supprimer mon compte », titre, puis le message
3. « Effacés définitivement », titre, puis les quatre éléments
4. « Mot de passe, saisis-le pour confirmer », champ masqué
5. « Afficher le mot de passe », bouton
6. « Supprimer définitivement », bouton désactivé

### `74-delete-account-keyboard-android`

1. « Annuler », bouton
2. « Supprimer mon compte », titre, puis le message
3. « Effacés définitivement », titre, puis les quatre éléments
4. « Mot de passe, saisis-le pour confirmer », champ masqué, en cours de saisie
5. « Afficher le mot de passe », bouton
6. « Supprimer définitivement », bouton, action destructive
7. Clavier

### `74-delete-account-error-ios`

1. « Annuler », bouton
2. « Supprimer mon compte », titre, puis le message
3. « Effacés définitivement », titre, puis les quatre éléments
4. « Mot de passe, erreur, mot de passe incorrect », champ vidé, annoncé (le focus y va)
5. « Afficher le mot de passe », bouton
6. « Supprimer définitivement », bouton désactivé

### `74-delete-account-busy-ios`

1. « Annuler », bouton
2. « Supprimer mon compte », titre, puis le message
3. « Effacés définitivement », titre, puis les quatre éléments
4. « Mot de passe », champ désactivé
5. « Afficher le mot de passe », bouton
6. « Suppression en cours », bouton occupé, annoncé

### `74-delete-account-done-ios`

1. « edeep-diving », image
2. « Connexion », titre
3. « Compte supprimé. Ton compte et ton carnet ont été effacés, ainsi que les données de cet appareil », annoncé
4. « E-mail », champ
5. « Mot de passe », champ masqué
6. « Afficher le mot de passe », bouton
7. « Se connecter », bouton
8. « Mot de passe oublié ? », lien, ouvre le navigateur
9. « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com », texte, sans lien
10. « Effacer les données de cet appareil », bouton

### `75-wipe-device-ios`

1. « Effacer les données de cet appareil ? », titre de l’alerte (le focus y entre), puis le message
2. « Effacer », bouton
3. « Annuler », bouton
4. Le reste de l’écran est ignoré

### `75-wipe-device-pending-ios`

1. « Effacer les données de cet appareil ? », titre de l’alerte (le focus y entre), puis le message
2. « Effacer quand même », bouton
3. « Annuler », bouton
4. Le reste de l’écran est ignoré

### `76-about-ios`

1. « Retour aux réglages », bouton
2. « À propos », titre
3. « edeep-diving », image, puis « Version 1.0.0, build 42 »
4. « Informations », titre, puis « Politique de confidentialité » et « Mentions légales », liens, ouvrent le navigateur
5. « Carte », titre, puis « MapLibre Native, affichage de la carte » et « OpenStreetMap, données de la carte », liens
6. « Logiciels », titre, puis « Licences open source », bouton
7. Onglets

### `76-about-android`

1. « Retour », bouton
2. « À propos », titre
3. « edeep-diving », image, puis « Version 1.0.0, build 42 »
4. « Informations », titre, puis « Politique de confidentialité » et « Mentions légales », liens, ouvrent le navigateur
5. « Carte », titre, puis « MapLibre Native, affichage de la carte » et « OpenStreetMap, données de la carte », liens
6. « Logiciels », titre, puis « Licences open source », bouton
7. Onglets

## 3. Écarts et questions

### Tranché (Brice, 2026-12-22)

- **Quitter l'écran du nouvel accord** (71) : « Se déconnecter », en lien discret sous « Refuser » et son explication, comme sur le web. Le brief ne laissait que « Accepter et continuer » et « Refuser ».
- **Inscription** (51) : tant qu'elle est fermée (D39, D75), « Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com. », sans lien. À l'ouverture, le texte redevient un lien vers le web, comme dans le brief.

### À trancher

1. **Pages légales** (71, 76) : sur le web, la politique de confidentialité et les mentions légales sont encore des pages provisoires. Leur texte doit exister avant de demander un nouvel accord et avant les stores.
2. **Fond de carte** (76) : « © OpenStreetMap » reste provisoire, comme dans S4.

### Écarts au code de M0

- **Session expirée** (52) : aujourd'hui, un 401 efface tout. La maquette suit le plan (fondations, § 2.5) : données et file gardées, masquées jusqu'à la reconnexion. À changer dans l'app avec la synchronisation (M3).
- **Autre compte** (53) : aujourd'hui, l'app efface l'ancien compte sans demander. L'alerte demande un accord avant.
- **Messages de connexion** (51) : « Impossible de joindre E-Deep. Vérifie ta connexion. » remplace « Connexion impossible… ». Le serveur indisponible a son propre message.

### Choix d'interprétation

- **Logo** : le brief dit « logo E-Deep ». Les captures utilisent le logo retenu le 2026-12-21, qui écrit « edeep-diving ». Le symbole seul au démarrage, le logo complet à la connexion.
- **50** : l'échec n'accuse pas le réseau, car cette étape se passe sur l'appareil.
- **52** : l'e-mail n'est pas prérempli, car l'app ne garde aucune identité hors de la base chiffrée.
- **53** : l'ancien compte n'est jamais nommé. « Annuler » déconnecte le nouveau compte et garde les données de l'ancien.
- **56** : le nombre de modifications perdues n'est pas connu, donc le message n'en donne pas.
- **70** : une icône à la place de l'avatar de Camille. Profil et mot de passe se modifient sur le web. Ajouté : l'état de synchronisation ouvre la sheet `61`.
- **71** : « Refuser » ouvre l'écran `74`, il ne supprime rien tout seul. Le texte de l'accord vient de `@e-deep/client/consent`. « Se déconnecter » ouvre la confirmation de `72`. Avec des modifications en attente, elle n'a pas « Synchroniser d'abord », car la synchronisation est en pause tant que l'accord n'est pas donné : seulement « Se déconnecter quand même » et « Annuler ».
- **72, 73** : avec des modifications en attente, « Tout déconnecter » passe par les mêmes choix que `72-sign-out-pending-ios`. Pendant l'envoi, le bouton est occupé, comme sur `74-delete-account-busy-ios`.
- **73, 74** : l'app revient à la connexion, avec un bandeau. Celui-ci disparaît à la première saisie.
- **74** : demande du réseau. Sans réseau, même message que `51-login-network-ios`, et rien n'est supprimé.
- **75** : la première capture part des réglages, la seconde de la connexion après une session expirée.
- **Bouton destructif des alertes** : fond `surface1` et non `dangerSoft` comme en S3, pour un contraste d'au moins 4,5:1 sur le fond de l'alerte.

### Limites des captures

- iOS est rendu avec Inter à la place de SF Pro, non redistribuable. Android utilise Roboto.
- Claviers et alertes sont des éléments du système, redessinés pour situer l'écran : leur contenu fait foi, pas leur dessin.
- « Version 1.0.0 (42) » est un exemple.
