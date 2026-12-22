---
name: implement-native-screen
description: Implémente ou corrige un écran ou un composant de l'app mobile Expo (apps/mobile) à partir des maquettes natives de apps/mobile/design/ (captures iOS et Android, pages de spec, critique), avec vérification sur simulateur. À utiliser pour « implémente le carnet sur mobile », « fais l'écran 20 », « aligne la ligne de sync sur la maquette ».
---

# Implémenter un écran natif depuis la maquette

Contexte : `ARCHITECTURE.md` (racine) puis `apps/mobile/CLAUDE.md`. En cas de conflit entre ce skill
et ces documents : s'arrêter et signaler. Pour le code : agent `frontend-toolkit:react-native-developer`.

1. **Cadrer** : lis `apps/mobile/design/README.md` (§ 1 ordre de priorité, § 5 conventions natives,
   § 7 écrans, § 8 accessibilité, § 9 écarts) et `apps/mobile/design/critique.md`. Ordre de priorité
   : § 9 et critique > captures > code des maquettes. Repère l'écran par son numéro (§ 7) et ouvre
   toutes ses captures dans `apps/mobile/design/screenshots/` : `-ios`, `-android` s'il existe,
   `-ios-200` s'il existe, et chaque état (`-error`, `-pending`…). Sans maquette pour un écran ou
   un état : demander, ne jamais deviner (règle 8 d'`apps/mobile/CLAUDE.md`).
2. **Relever la spec** dans la page de `apps/mobile/design/pages/` (§ 7 du README la donne) : ordre
   de lecture VoiceOver et TalkBack, annonces, focus, textes exacts. Le code des maquettes
   (`mockups/<session>/*.dc.html`, lecture seule) sert pour les textes et les dimensions ; ses
   couleurs hexadécimales ne se recopient jamais.
3. **Traduire en tokens** : chaque valeur vient de `@/theme/theme` (`theme`, `textVariant`), qui
   convertit `@e-deep/design-tokens` (groupe `native` pour la typographie et les tailles propres
   au natif, critique § 3). Une valeur absente : **s'arrêter** et la proposer pour
   `packages/design-tokens/src/tokens.ts` (validation du porteur), jamais en dur.
4. **Plateformes** : une différence iOS / Android seulement là où une capture Android la montre
   (onglets, en-tête et retour, sheets, clavier). Barres, onglets natifs (D91), alertes, feuilles
   d'actions, menus, sélecteurs de date et clavier sont dessinés par le système : n'en reprendre
   que le contenu (titre, message, libellés, style `destructive`). Icônes : table de la critique §
   3.4 (SF Symbols, Material Symbols) ; une dépendance d'icônes demande l'accord du porteur.
5. **Annoncer le plan** en quelques lignes : route mince dans `src/app/`, écran dans
   `src/features/<domaine>/`, composants à créer ou réutiliser dans `src/shared/ui/`, états à couvrir.
6. **Implémenter** selon `apps/mobile/CLAUDE.md` : `StyleSheet.create`, aucun `style={{…}}`, aucune
   couleur ni taille en dur ; hauteurs en minimum (`minHeight`), jamais fixes ; `allowFontScaling`
   actif. Accessibilité : rôle, nom et état sur chaque élément interactif, ordre de lecture de la
   spec, cartes regroupées, valeur et unité lues ensemble, cible `theme.hitTarget` (ou `hitSlop`),
   annonces de la spec (`AccessibilityInfo.announceForAccessibility`), raison d'un bouton
   désactivé dans son nom (README § 8). Textes en français, exactement ceux de la spec.
7. **Tester** (Jest 30, `jest-expo`, RNTL, à côté du code) : chaque état de la maquette, rôles et noms
   accessibles, textes exacts, actions. Puis `pnpm --filter @e-deep/mobile run lint`, `typecheck`,
   `test`.
8. **Vérifier sur simulateur** : `pnpm --filter @e-deep/mobile run ios` (dev build), capture par
   `xcrun simctl io booted screenshot <fichier>` (dans le scratchpad, jamais dans le dépôt),
   comparaison avec la capture iOS ; puis texte agrandi (`xcrun simctl ui booted content_size
accessibility-large`, environ 200 % du corps) face à la capture `-200`. Au plus 3 passes, puis lister
   les écarts restants. Android : `pnpm --filter @e-deep/mobile run android` si un émulateur est
   disponible, sinon le dire.
9. **Rendre compte** : composants créés, écarts volontaires (avec leur raison, à ajouter au § 9 du
   README), points ouverts, « nouveau build natif nécessaire : oui / non » et pourquoi, contrôles
   restants sur appareil (VoiceOver, TalkBack, texte agrandi sur Android, « Réduire les
   animations »).
