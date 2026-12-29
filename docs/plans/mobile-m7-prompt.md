# Reprise : préparation des stores (M7)

État au 2026-12-30. À coller dans une nouvelle session ouverte dans `e-deep-m0` :

> Reprends le M7 selon `docs/plans/mobile-m7-prompt.md`. Commence par la phase 0, puis attends mon OK.

## Où on en est

- M0 à M6 terminés et mergés ; M7 pas encore découpé en lots.
- `/privacy` est rédigée et validée par le porteur (PR #115, mergée). Responsable et adresse de contact : `DATA_CONTROLLER`
  dans `apps/web/src/shared/config/publicPages.ts`. 15 ans minimum, non vérifié à l'inscription.
- `contact@edeep-diving.com` existe (Zimbra Starter chez OVH) ; envoi et réception testés.
- `/legal`, `/terms` et `/contact` sont encore provisoires.
- Pas de compte Apple Developer ni Google Play Console, pas d'iPhone ; un Pixel 6 disponible.

## À faire par le porteur

- [ ] Ouvrir les comptes Apple Developer et Google Play Console, après avoir répondu à la question 1.
- [ ] Réunir au moins 12 testeurs Android : un compte Play personnel récent exige un test fermé avec
      [12 testeurs inscrits pendant 14 jours d'affilée](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
      avant la production.
- [ ] Trouver un testeur avec un iPhone, pour les contrôles VoiceOver reportés du M6.
- [ ] Chez OVH, « Gérer mes services » : vérifier si le second compte Zimbra Starter est facturé (échéance affichée : 1er janvier 2027).

## Questions à poser au porteur

1. E-Deep est-il édité à titre personnel et non professionnel, ou avec un statut (micro-entreprise, association) ? La réponse
   change les mentions légales et le type de compte des stores.
2. Quelles coordonnées publier dans les mentions légales ? Un éditeur non professionnel peut, sous conditions, ne pas afficher
   son adresse personnelle : vérifier la règle à la source avant de rédiger.
3. SDK Expo 59 : le monter avant les builds signés s'il est stable, ou rester sur le 58 ? (Plan, §8.4 ; le 2026-12-30, 59.0.7
   était encore dans `next`.)

## Phase 0 : état des lieux (aucun code)

- Lire `CLAUDE.md`, `ARCHITECTURE.md`, `apps/mobile/CLAUDE.md` et `docs/plans/mobile-app.md` (M6, M7, §8, §9).
- Vérifier les sessions parallèles (`git fetch`, `gh pr list`, `git worktree list`), la CI de `main` et la version stable d'Expo.
- Poser les questions ci-dessus. **Stop.**

## Phase 1 : pages Contact, Mentions légales, Conditions d'utilisation (PR web)

- `/contact` : afficher `contact@edeep-diving.com`. Revoir les autres usages de `BETA_CONTACT_MESSAGE` (mot de passe oublié).
- `/legal` : éditeur, hébergeur, contact, selon les réponses 1 et 2.
- `/terms` : première version, qui dit clairement que l'app est un carnet, pas un outil de décompression ni de sécurité.
- Même forme que `PrivacyPage` (route chargée à la demande). Un merge publie : PR en brouillon jusqu'à la relecture du porteur.
- Ces textes ne sont pas un avis juridique : le dire au porteur. **Stop.**

## Phase 2 : découpage du M7 en lots (aucun code)

Proposer les lots à partir de la section M7 du plan. Y placer aussi ce qui a été reporté :

- skill projet `mobile-release` (plan, §9) ;
- écran 76 : version, mentions, attributions, licences des dépendances ;
- icônes teintées et icônes des stores ;
- adresse du fond de carte modifiable sans publier l'app ;
- compte de démonstration pour la revue ; fiches App Privacy et Data safety, conformes à `/privacy` ;
- contrôles reportés à la bêta Android et à la bêta TestFlight (listes à la fin du M6).

À signaler, à trancher par le porteur : le bouton « Exporter » n'est pas branché, et le nom et l'e-mail ne se modifient pas dans
l'app. `/privacy` promet donc une réponse à la main, sous un mois. **Stop.**

## Règles

- Réponses en français ; code, commits et PR en anglais. Un arrêt et un OK après chaque phase ou lot.
- Branche neuve depuis `origin/main` ; commits conventionnels, sans attribution ; jamais de `git add -A` ni de merge.
- Prettier sur ses seuls fichiers. Avant chaque commit, les commandes du `CLAUDE.md` racine.
- `eas build` et `eas submit` : lancés par le porteur seulement (D87).
- Tout changement des données, durées, destinataires ou tiers met à jour `/privacy` dans la même PR.
- Mot de passe du compte de démonstration : jamais dans le dépôt.
