# Plan : app mobile, des fondations à la publication sur les stores

Statut : **validé le 2026-12-12, en cours** (fondations F1 à F4 et M0 terminés le 2026-12-22 ;
phase D terminée le 2026-12-22 ; M1 terminé avec le lot 5 le 2026-12-29, sur le SDK 58, D93 ;
lot 1f, formulaire pur dans le paquet, le 2026-12-29, D89 ; M2 terminé avec le lot 5 le 2026-12-29 ; M3, M5, M4 et M6 terminés le 2026-12-29).
Feuille de route et phases validées ; décisions validées : **D89 et D90**, **D85 et D-54**
(2026-12-15, au début de F3), **D87 et D88** (2026-12-15, M0), **D86** (2026-12-22, avant la
phase D), **D91** (2026-12-22, session S1 de la phase D), **D92** (2026-12-22, tokens natifs), **D93** (2026-12-22, M1 sur le SDK 58). Ce plan reprend le plan fondations
(`docs/plans/mobile-foundations.md`, validé le 2026-11-27, non commencé) et le prolonge jusqu'aux
stores. Il est subordonné à `CLAUDE.md`, puis à `ARCHITECTURE.md`, puis au plan fondations : un
conflit se signale, il ne se tranche pas en silence (§8). Les décisions D46 à D60 et D-39 à D-45
sont acquises et ne sont pas rediscutées ici. Les décisions nouvelles portent les numéros **D85 et
suivants** (et **D-54 et suivants** pour le modèle de données, voir §8.1). Une décision
reste **proposée** tant que le porteur ne l'a pas validée ; une décision validée entre au §10
d'`ARCHITECTURE.md` avec la phase qui l'applique.

> **Plugin** : `frontend-toolkit` 0.8.0. L'agent `frontend-toolkit:react-native-developer` prend
> tout ce qui touche `apps/mobile`. **Skills** transverses : `writing-clean-code` et
> `developing-typescript` (remplaçants de `design-patterns-pro` et `typescript-excellence`, comme
> dans `docs/plans/auth.md`).

## 0. État des lieux (commit `aafc20c`, 2026-12-12)

### 0.1 Le dépôt depuis le plan fondations

| Zone                   | Constat                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fondations             | Aucun lot commencé : ni `packages/client`, ni `packages/design-tokens`, ni `apps/mobile`. Le code dupliqué entre web et admin a grossi (connexions, propositions), ce qui alourdit le lot 1 sans le changer.                                                                                                                                                            |
| Limitation de débit    | `apps/api/src/common/rate-limit/token-buckets.ts` existe déjà (livré par `buddy-connections`) : la généralisation des seaux prévue au lot 3a est faite. Il reste à brancher les clés par session de D54.                                                                                                                                                                |
| Écriture d'une plongée | `DiveWriteService.create` et `replace` appellent `reconcileSharesIn` (`modules/dive-shares/share-reconciliation.ts`, D80) dans la transaction : une plongée enregistrée crée ou retire les propositions faites aux connexions de sa palanquée. Le `writeIn` de la sync (D-39) doit faire de même, sinon une plongée saisie sur le mobile ne proposerait rien (§1, D85). |
| Contacts               | `buddies.linked_diver_id` est désormais écrit (D-53, `PUT /api/buddies/:id/link`). Le pull de D-40 sert les binômes sans ce champ : sans effet en V1, puisque le mobile ne gère ni connexions ni propositions (`buddy-connections.md` §2, hors périmètre).                                                                                                              |
| Numérotation           | D76 à D84 et **D-46 à D-53** sont prises par `buddy-connections`. Prochains numéros libres : **D85** et **D-54**.                                                                                                                                                                                                                                                       |
| Confidentialité        | La page `/privacy` est un placeholder (`ARCHITECTURE.md` §9.11). Apple et Google exigent une URL de politique de confidentialité à la soumission : c'est un prérequis de la phase M7.                                                                                                                                                                                   |
| Inscription            | Fermée pendant la bêta (D39, D75). La revue Apple et Google demande un compte de démonstration, et une app publique dont on ne peut pas créer de compte est mal reçue (§8, point 8).                                                                                                                                                                                    |
| Maquettes              | `apps/web/design/` ne contient que des maquettes web (desktop 1440 et mobile web 375). **Aucune maquette native** : barre d'onglets, en-têtes natifs, sheets, gestes, états de sync et de conflit n'existent nulle part (phase D).                                                                                                                                      |
| Domaine de l'API       | Le domaine admin retire l'en-tête `Authorization` (§12, basic auth D69) : l'app vise le domaine web (`ARCHITECTURE.md` §11, « Auth mobile »).                                                                                                                                                                                                                           |

### 0.2 Versions revérifiées le 2026-12-12

| Élément                                                   | Figé le 2026-11-27                          | Constaté le 2026-12-12                                                                                                                      | Conséquence                                                                                                                 |
| --------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Expo SDK                                                  | 58                                          | 58, toujours la dernière stable (sortie le 2026-10-15) ; ni SDK 59 ni bêta annoncés                                                         | Aucune                                                                                                                      |
| `react` / `react-native`                                  | 19.3.0 / 0.88.1                             | 19.3.0 / **0.88.2** (`bundledNativeModules.json` de la branche `sdk-58`)                                                                    | Patch : `expo install --fix` l'aligne                                                                                       |
| React Native                                              | 0.88                                        | **0.89 sorti le 2026-12-09** (`structuredClone`, retrait de l'ancienne architecture poursuivi)                                              | SDK 59 probable pendant le projet (§8, point 4)                                                                             |
| `expo-sqlite`                                             | SDK 58                                      | `~58.0.19`, option `useSQLCipher` toujours documentée ; sans SQLCipher, `PRAGMA key` reste sans effet ni erreur                             | Contrôle `cipher_version` de D57 confirmé                                                                                   |
| `expo-router`                                             | SDK 58                                      | `~58.1.0`                                                                                                                                   | Aucune                                                                                                                      |
| `expo-secure-store`, `expo-crypto`, `expo-screen-capture` | SDK 58                                      | `~58.0.4`, `~58.0.9`, `~58.0.6`                                                                                                             | Aucune                                                                                                                      |
| `jest-expo` / Jest                                        | 58 / 30                                     | `~58.0.16`, « jest-expo requires Jest 30 » depuis SDK 58                                                                                    | Aucune (D60)                                                                                                                |
| RNTL                                                      | ≥ 14                                        | ≥ 14 exigé pour tester Expo Router ; `react-test-renderer` déprécié                                                                         | Aucune                                                                                                                      |
| TypeScript                                                | `~6.0.3` (D2), compatibilité non documentée | Le template `expo-template-default` du SDK 58 épingle **`typescript ~6.0.3`**                                                               | **Conflit 12 du plan fondations soldé** ; reste l'API TS stricte de RN 0.87 (opt-out `customConditions`, retiré après 0.89) |
| MapLibre React Native                                     | compatibilité à vérifier                    | v11.5.2 (2026-12-01), plugin `@maplibre/maplibre-react-native`, absent d'Expo Go ; **aucune déclaration de compatibilité SDK 58 / RN 0.88** | Toujours « à vérifier au lot 0 » (M0)                                                                                       |

Les autres points « à vérifier au lot 0 » du plan fondations (§8.4) restent ouverts et passent dans
les critères de M0.

### 0.3 Outillage : inventaire de `frontend-toolkit` 0.8.0

Installé le 2026-11-27 (portée utilisateur). Agents : `react-developer`, `react-native-developer`,
`vue-developer`. Skills : `developing-react-native` (13 références : projet et architecture, styles,
navigation, formulaires et clavier, listes et performance, données et hors ligne, sécurité et
stockage, accessibilité, plateformes et permissions, tests, build et publication, monorepo,
anti-patterns), `developing-react`, `developing-typescript`, `writing-clean-code`,
`designing-ui-ux`, `auditing-accessibility`, `auditing-architecture`, `auditing-performance` (Web
Vitals), `reviewing-code`, `setting-up-cicd`, `developing-scss`, `developing-javascript`,
`containerizing-with-docker`, `auditing-seo`, `developing-vue`, `developing-with-nextjs`,
`developing-with-nuxt4`.

| Besoin                               | Prévu par                          | Couvert par                                                                                       | Manque                                                                                                                                         |
| ------------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Code de `apps/mobile`                | fondations §5.4                    | agent `frontend-toolkit:react-native-developer` (Expo SDK 58, Expo Router, StyleSheet, jest-expo) | —                                                                                                                                              |
| Conventions React Native             | fondations §5.4                    | skill `developing-react-native`, préchargé par l'agent                                            | Conventions du dépôt (tokens, sombre seul, D56 à D60) : `apps/mobile/CLAUDE.md`, créé en M0                                                    |
| Protocole de sync                    | fondations §5.4 `offline-sync`     | partiel : référence `data-and-offline.md` (outbox générique, cache persisté)                      | **Skill projet `offline-sync`** (§9)                                                                                                           |
| Publication sur les stores           | fondations §5.4 `mobile-release`   | partiel : référence `build-and-release.md` (profils EAS, Submit, OTA)                             | **Skill projet `mobile-release`** (§9)                                                                                                         |
| Écran natif depuis une maquette      | —                                  | aucun : `implement-screen` est propre à `apps/web`                                                | **Skill projet `implement-native-screen`** (§9)                                                                                                |
| Web et admin (lot 1, préalables web) | plans précédents `react-developer` | agent `frontend-toolkit:react-developer`                                                          | —                                                                                                                                              |
| API NestJS                           | `Backend NestJS Expert`            | agent utilisateur `Backend NestJS Expert` (hors plugin)                                           | —                                                                                                                                              |
| TypeScript pur de `packages/client`  | `typescript-pro`                   | **non installé**                                                                                  | Remplacé par l'agent `general-purpose` avec les skills `developing-typescript` et `writing-clean-code`                                         |
| Revue en contexte neuf               | `code-reviewer`                    | **non installé** (la commande utilisateur `/review` y renvoie)                                    | Remplacé par le skill `frontend-toolkit:reviewing-code` (dossier local ou PR, `--no-post`) lancé dans un agent neuf, ou le skill `code-review` |
| Correction des tests                 | `test-runner-fixer`                | **non installé**                                                                                  | Aucun équivalent : chaque agent développeur lance et corrige ses tests (sa _definition of done_)                                               |
| Revue sécurité                       | fondations §5.2                    | skill `security-review` (intégré à Claude Code)                                                   | La checklist du §6.2 est passée dans le prompt                                                                                                 |
| Accessibilité                        | fondations §5.3                    | skill `auditing-accessibility` (barème) et référence `accessibility.md`                           | VoiceOver et TalkBack restent manuels                                                                                                          |
| Performance mobile                   | —                                  | aucun : `auditing-performance` ne couvre que le web                                               | Mesure manuelle sur un build de release (M6)                                                                                                   |
| CI                                   | D60                                | skill `setting-up-cicd`                                                                           | —                                                                                                                                              |
| UX des écrans natifs                 | —                                  | skill `designing-ui-ux`                                                                           | —                                                                                                                                              |

### 0.4 `react-native-developer` face à `ARCHITECTURE.md`

L'agent lit `CLAUDE.md` avant d'écrire et le fait primer (« ce qui est propre au projet vient de
là ») : les écarts se règlent donc dans `apps/mobile/CLAUDE.md` (M0) et dans chaque prompt.

Compatible : `StyleSheet` et thème typé, aucune valeur visuelle en dur, ni CSS ni SCSS ni DOM (D58) ;
Jest 30, `jest-expo`, RNTL ≥ 14 (D60) ; Expo Router (D56) ; CNG sans retouche de `ios/` et
`android/` ; secrets dans SecureStore seulement, données hors ligne chiffrées, purge au logout
(D57) ; aucune donnée personnelle dans les logs (§9) ; aucune dépendance, permission ni changement
de config sans validation ; jamais d'`eas build`, `eas submit` ni `eas update` lancé par l'agent ;
exports nommés (§4).

Écarts à neutraliser :

| #   | L'agent ou sa skill                                        | `ARCHITECTURE.md` et plan fondations                                                             | Règle pour `apps/mobile/CLAUDE.md`                                                         |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 1   | Thèmes clair et sombre selon `useColorScheme`              | Thème sombre seul (§5, D17)                                                                      | Un seul thème, sombre ; `userInterfaceStyle: 'dark'`                                       |
| 2   | Cache TanStack persisté par `createAsyncStoragePersister`  | TanStack Query **au-dessus de SQLite**, `networkMode: 'always'` (D56) ; AsyncStorage non chiffré | Aucun persister ; la vérité locale est la base SQLCipher                                   |
| 3   | `onlineManager` branché sur expo-network ou NetInfo        | Pas de NetInfo ; sync au premier plan, après chaque écriture, au tirer-pour-rafraîchir (D56)     | Pas de détection réseau ; `focusManager` sur `AppState` seulement                          |
| 4   | Paramètres et réponses « validés par schéma »              | Pas de zod ; guards de `@e-deep/client/contracts` (§6, fondations §4.1)                          | Validation par les guards du paquet                                                        |
| 5   | Tokens d'exemple (`fontSize`, `palette`) écrits dans l'app | Tokens de `@e-deep/design-tokens` (D50, D58)                                                     | `src/theme/` ne fait que convertir les tokens du paquet                                    |
| 6   | Routes dans `src/app/` (template SDK 55+)                  | Esquisse du lot 0 : `app/_layout.tsx`                                                            | Point à trancher (§8, point 3)                                                             |
| 7   | Maestro ou Detox évoqués                                   | Pas de test natif automatisé en V1 (fondations §4)                                               | Point à trancher (§8, point 9)                                                             |
| 8   | Maquettes par le MCP Figma                                 | Maquettes Claude Design, handoff dans le dépôt (phase D)                                         | Lire `apps/mobile/design/`, ne jamais deviner le visuel                                    |
| 9   | Logique de données dans l'app (services, outbox)           | Protocole de sync pur dans `packages/client/src/sync`, testé en Vitest (D60)                     | L'app ne fait que l'adaptateur `LocalStore` et l'orchestration                             |
| 10  | Ne dit rien de `apps/web` ni `apps/admin`                  | Le mobile ne les modifie pas                                                                     | Interdiction explicite ; un besoin côté web passe par `react-developer`, dans une autre PR |

## 1. Résumé et décisions

Treize phases, des fondations aux stores. Les quatre lots du plan fondations deviennent les phases
**F1 à F4** (référencées, pas recopiées). L'app avance en **M0 à M8**. Une phase **D** produit les
maquettes natives en parallèle des fondations. Le lot 0 de l'app (M0) démarre après F1 et F2, **en
parallèle de F3**, parce qu'il n'a besoin que du client HTTP, des tokens et du login Bearer.

### 1.1 Décisions d'architecture (à reporter au §10 avec la phase qui les applique)

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Raison                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D85 | **Validée (2026-12-15).** **Le push de sync rapproche les propositions comme le web.** `DiveWriteService.writeIn(manager, diverId, request, mode)` (D-39) appelle `reconcileSharesIn` dans la même transaction, en modes `create`, `replace` et `sync` ; un `dive-delete` poussé traite les propositions de l'événement comme `DELETE /api/dives/:id` (D-43, F3a). Le push n'accepte pas `fromShareId` (pas d'acceptation de proposition depuis le mobile en V1) ni `linkedDiverId` sur un nouveau contact. Modèle : D-54.                                                                                                                                                                                                      | Sans cela, une plongée saisie sur le bateau ne proposerait rien à la palanquée connectée, et une modification faite sur le mobile laisserait des propositions périmées. Un seul chemin d'écriture (D-39) garde une seule règle de rapprochement.       |
| D86 | **Validée (2026-12-22).** **Maquettes natives dans `apps/mobile/design/`**, même forme que le web : `README.md` (spec, mapping maquette → composants), `pages/*.md` (spec par écran), `screenshots/*.png`, `mockups/` (code exporté par Claude Design, **lecture seule**, jamais importé). Ordre de priorité en cas de conflit : `README.md` § écarts > captures > code. **Captures** : tous les états sur iPhone 6,1" ; sur Android 412 dp, seulement ce qui diffère (onglets, en-tête et retour, sheets, clavier) ; texte à 200 % sur les écrans clés (connexion, carnet, détail, formulaire). **Tous les écrans de la V1 avant M1** (une seule campagne). Un skill projet `implement-native-screen` (§9) en tire les écrans. | Le web a montré que le handoff dans le dépôt, avec une spec qui prime, évite les allers-retours ; l'agent RN refuse de deviner un visuel. Les maquettes web 375 px ne valent pas spec native (onglets, en-têtes, sheets, gestes).                      |
| D87 | **Validée (2026-12-15).** **Build et distribution.** Dev builds locaux (`npx expo run:ios`, `npx expo run:android`) ; builds de release locaux (`eas build --local`) ; soumission par EAS Submit, lancée par le porteur. Bêta : **TestFlight** (testeurs internes puis externes) et **test interne Google Play**, puis test fermé. Publication publique seulement quand l'inscription ouvre (D39). Version marketing `x.y.z` dans `app.config.ts`, numéro de build incrémenté par EAS (`autoIncrement`, source distante). Pas d'EAS Update (D56).                                                                                                                                                                               | Une personne seule, sans Mac en CI : les builds natifs restent sur le poste. TestFlight et le test interne ne demandent pas d'ouvrir l'inscription. Un numéro de build géré par EAS évite les collisions de soumission.                                |
| D88 | **Validée (2026-12-15).** **Configuration de l'app.** `EXPO_PUBLIC_API_BASE_URL` par profil (`development` : API du poste sur le réseau local, en http ; `preview` et `production` : `https://edeep-diving.com/api`, domaine web seul). Le trafic en clair n'est autorisé que dans le profil `development` (exception ATS et `usesCleartextTraffic` posées par `app.config.ts` selon le profil). Aucun secret dans `EXPO_PUBLIC_*` ni dans le bundle.                                                                                                                                                                                                                                                                           | Le Bearer ne doit jamais circuler en clair hors du poste de dev ; le domaine admin retire `Authorization` (§11).                                                                                                                                       |
| D89 | **Validée (2026-12-12).** **Formulaire de plongée pur dans `@e-deep/client/dive-form`** : `form/{model,validation,convert,derived,prefill,sources,timeLink,diveFormReducer}` et `fieldErrorMapping` quittent `apps/web/src/features/dives/` pour le paquet, sans réécriture (règle du lot 1). `useDiveForm`, `draftStore` et `draftPurge` restent dans le web. Nouveau sous-chemin, qui complète D47.                                                                                                                                                                                                                                                                                                                           | Le lot 1c ne déplace que les contrats, `selectDives`, les sites et le format. Sans ce déplacement, M2 réécrirait les règles de validation et de conversion du formulaire : deux sources pour la même règle métier.                                     |
| D90 | **Validée (2026-12-12).** **Ordre et documentation progressive.** M0 démarre après F1 et F2, en parallèle de F3. Les décisions qui encadrent le code de l'app (D56, D57, D58, D60) entrent au §10, `CLAUDE.md` et §5 **avec M0**, avant la première ligne de `apps/mobile` ; le reste de D46 à D60 et D-39 à D-45 suit F4 comme prévu. Amende le calendrier documentaire du plan fondations (§9).                                                                                                                                                                                                                                                                                                                               | `ARCHITECTURE.md` est la source de vérité : une app en `StyleSheet` mergée avant l'exception D58 violerait §5 pendant tout F3. Paralléliser M0 et F3 gagne le temps des dev builds et de SQLCipher, qui ne dépendent pas de la sync.                   |
| D91 | **Validée (2026-12-22, session S1 de la phase D).** **Barre d'onglets native** : les 3 onglets (Carnet, Sites, Réglages) passent par les onglets natifs d'Expo Router (`expo-router/native-tabs`, stable dans `expo-router` 58.1), pas par une barre dessinée par l'app. L'app ne fixe que l'ordre, les libellés, les icônes (SF Symbols sur iOS, Material Symbols sur Android, à choisir avant M1) et la teinte `accent` ; sur iOS 26, le système dessine le fond et la hauteur. Détail : `ARCHITECTURE.md` §10.                                                                                                                                                                                                               | Comportement, accessibilité (VoiceOver, TalkBack, texte agrandi) et apparence du système sans code à maintenir. Coût accepté : fond et hauteur non réglables sur iOS 26, icônes Lucide des maquettes à remplacer (`apps/mobile/design/README.md` § 9). |
| D92 | **Validée (2026-12-22, après la critique des maquettes).** **Tokens natifs** : groupe `native` de `tokens.ts` (branches `ios` et `android`), lu par `apps/mobile/src/theme/` selon `Platform.OS`. Détail : `ARCHITECTURE.md` §10.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Le SCSS du web ne le lit pas ; cible tactile Android portée à 48 dp.                                                                                                                                                                                   |
| D93 | **Validée (2026-12-22).** **M1 démarre sur le SDK 58.** La montée au SDK 59 se fait dans une PR dédiée dès sa sortie stable, entre deux lots de M1 au besoin, après vérification de MapLibre RN et de SQLCipher (`/_dev/db`). Amende le §8.4 et D56 (« avant M1 »).                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `expo@59` est encore sous le tag `next` (59.0.6) et `latest` vaut 58.1.5 : attendre bloquerait M1 sans date connue.                                                                                                                                    |

Précisions du porteur à la validation de D87 et D88 (2026-12-15, M0) : D87, le compte Expo et le
`projectId` ne sont nécessaires qu'à partir de M7 ; D88, (1) la variante est lue dans `APP_VARIANT`,
absente ou inconnue = `production`, (2) la variante `development` a son propre identifiant (suffixe
`.dev`) et son nom, (3) l'URL de dev est dans `apps/mobile/.env.local` (ignoré par git), avec un
`.env.example` commité, (4) le client HTTP refuse une base non HTTPS hors `development`. Amendement
à la revue de M0 (2026-12-18) : sur Android, le trafic en clair n'est pas posé par `app.config.ts` ;
il est autorisé par le seul build debug (`expo run:android`) et interdit en release, la précision
(4) fermant le cas d'un build debug d'une autre variante. `eas.json` n'a pas de profil
`development` : les dev builds se font par `expo run` (D87), sans `expo-dev-client`.

### 1.2 Décisions du modèle de données (proposées, à reporter dans `docs/data-model/decisions.md`)

| #    | Décision                                                                                                                                                                                                                                                                                                                                                                                                       | Raison                                                                                                                                         |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| D-54 | **Validée (2026-12-15).** **Rapprochement des propositions sur le canal de sync** (amende D-39, complète D-51) : le `writeIn` en mode `sync` crée, met à jour et retire les `dive_shares` comme `create` et `replace`, dans la transaction de l'enregistrement. Un enregistrement `rejected` (conflit) ou `invalid` ne touche aucune proposition. `SyncChange` n'a pas de champ `fromShareId`. Sans migration. | Une transaction par enregistrement (D-39) borne le rapprochement au même périmètre que l'écriture : rien n'est fait pour une écriture refusée. |

## 2. Feuille de route

```
F1  paquets runtime (lot 1a-1e) ─────────┐
F2  audience mobile (lot 2) ─────────────┼──► M0  squelette, dev builds, SQLCipher, login ──┐
D   maquettes natives (Claude Design) ───┼───────────────────────────────────────────┐     │
                                         └──► F3  sync API + protocole (lot 3a-3c) ───┼──► F4 docs (lot 4)
                                                                                     │     │
                                              M1  carnet et détail hors ligne ◄──────┴─────┘ (F3b, M0, D)
                                              M2  saisie, édition, suppression ◄── F3c, M1, D89
                                              M3  état de la sync et conflits ◄── M2
                                              M4  carte et sites ◄── M1, tuiles tranchées      (parallèle de M2-M3)
                                              M5  compte et purge ◄── M3                        (parallèle de M4)
                                              M6  accessibilité, finitions ◄── M1-M5
                                              M7  préparation des stores ◄── M6, /privacy
                                              M8  publication publique ◄── M7, inscription ouverte
```

| Phase | Objectif                                                           | Prérequis                     | PR (indicatif) |
| ----- | ------------------------------------------------------------------ | ----------------------------- | -------------- |
| F1    | Paquets `@e-deep/client` et `@e-deep/design-tokens`, fin de D13    | —                             | 5 (1a à 1e)    |
| F2    | Audience `mobile` en Bearer opaque                                 | —                             | 1              |
| D     | Maquettes natives et spec                                          | —                             | 1 à 3 (docs)   |
| F3    | Sync : préalables, pull, push, rapprochement (D85)                 | F2                            | 3 (3a à 3c)    |
| M0    | Squelette de l'app, dev builds, SQLCipher, login Bearer, CI        | F1, F2                        | 2              |
| F4    | Report de D46 à D60 et D-39 à D-45                                 | F3, M0                        | 1              |
| M1    | Carnet et détail en lecture hors ligne                             | F3b, M0, D                    | 2              |
| M2    | Saisie, édition, suppression hors ligne, outbox                    | F3c, M1, D89                  | 3              |
| M3    | État de la sync, conflits, cas limites d'auth                      | M2                            | 1 à 2          |
| M4    | Carte (en ligne) et sites (hors ligne)                             | M1, point 5 du §8 tranché     | 1 à 2          |
| M5    | Compte, re-consentement, suppression, purge locale                 | M3                            | 2              |
| M6    | Accessibilité, Intl, performance, finitions                        | M1 à M5                       | 1 à 3          |
| M7    | Stores : politique, fiches, builds signés, bêta TestFlight et Play | M6, `/privacy`                | 2              |
| M8    | Publication publique                                               | M7, inscription ouverte (D39) | 0 à 1          |

F1 et F2 sont indépendants et peuvent avancer ensemble. M4 peut avancer en parallèle de M2 et M3
(autres fichiers, aucune écriture). M5 peut avancer en parallèle de M4.

## 3. Phases

Règles communes à toutes les phases :

- **Avant chaque commit** : `pnpm lint && pnpm typecheck && pnpm test && pnpm build`,
  `pnpm --filter web run check:public-bundle` si le web est touché, `pnpm format`. Commits
  conventionnels, sans attribution.
- **Chaque PR est mergeable seule** et ne casse pas le web. Toute PR qui touche l'API est
  rétrocompatible (D73, expand/contract) : un merge dans `main` la déploie en production (D72).
- **Revue** : après chaque phase, `frontend-toolkit:reviewing-code` sur le dossier ou la PR
  (`--no-post`), lancé dans un agent **qui n'a pas écrit le code**, avec la checklist du §6.1.
  Revue sécurité dédiée (`security-review`, checklist du §6.2) avant le merge des phases marquées 🔒.
- **Prompt de phase** : chaque phase de l'app a son prompt dans `apps/mobile/design/prompts/` (comme
  `apps/web/design/prompts/`), écrit au début de la phase, qui rappelle les fichiers à lire et les
  points d'arrêt.
- **Agent `react-native-developer`** : chaque prompt rappelle qu'il ne touche ni `apps/web` ni
  `apps/admin`, n'ajoute aucune dépendance sans validation, et indique si un nouveau build natif
  est nécessaire.

### F1 : paquets runtime (lot 1 du plan fondations)

- **Objectif** : `@e-deep/client` et `@e-deep/design-tokens` en sources TS, web et admin migrés
  (D47 à D50). Contenu, critères et tests : plan fondations §3, lot 1 (1a à 1e).
- **Prérequis** : aucun.
- **Périmètre** : `packages/client/**`, `packages/design-tokens/**`, `apps/{web,admin}/src/**`
  (imports), `eslint.config.js`, `CLAUDE.md` (tokens, au lot 1e).
- **Agents** : `frontend-toolkit:react-developer` pour web et admin ; `general-purpose` avec
  `developing-typescript` et `writing-clean-code` pour le code des paquets (pur TS, **hors du
  périmètre de `frontend-toolkit`** : ni React ni React Native). Skills : `developing-typescript`,
  `writing-clean-code`, `developing-react`.
- **Ajout à ce plan** (D89, validée) : un lot **1f** déplace les modules purs du formulaire de
  plongée dans `@e-deep/client/dive-form` (même règle : on déplace sans réécrire). Il peut aussi
  attendre le début de M2. Livré le 2026-12-29, avant M2 : tests déplacés avec les modules, sauf
  l'aller-retour formulaire → API → formulaire, qui passe par les adaptateurs du web et y reste
  (`form/diveFormRoundTrip.test.ts`).
- **Critères et tests** : ceux du lot 1 ; en plus, pour 1f, tests du formulaire déplacés et verts
  en `environment: 'node'`, aucun test web modifié hors imports.
- **Revue** : §6.1. Pas de revue sécurité dédiée.
- **Doc** : `CLAUDE.md` (tokens, lot 1e) ; D24 et `apps/web/CLAUDE.md` (query keys, lot 1c).
- **RGPD** : aucun changement de données.

### F2 🔒 : audience `mobile` (lot 2 du plan fondations)

- **Objectif** : Bearer opaque `edm_`, routes `POST /api/mobile/auth/{login,logout}`, audience
  déduite du crédit (D51 à D53). Contenu, critères et tests : plan fondations §3, lot 2.
- **Périmètre** : `apps/api/src/{modules/auth,common/auth}/**`, migration
  `AddMobileSessionAudience` (CHECK étendu : additive, D73), `packages/shared/src/auth.ts`.
- **Agent** : `Backend NestJS Expert` (**hors `frontend-toolkit`**). Skills :
  `developing-typescript`, `writing-clean-code`.
- **Livraison** : le login mobile et l'acceptation du Bearer sont des ajouts ; aucune route web ne
  change de comportement. La migration ne fait qu'élargir un CHECK et ajouter un index.
- **Tests** : unitaires et e2e du lot 2, `test:db` (`authorization-matrix.db-spec.ts` étendue).
- **Revue** : §6.1 puis **revue sécurité** §6.2 (contournement de l'`OriginGuard`, cookie + Bearer).
- **Doc** : `ARCHITECTURE.md` §1 (routes), §9.5 (Bearer) dans la PR ; D51 à D53 restent pour F4.
- **RGPD** : aucun token, email ni id dans les logs ; `auth_events` inchangé.

### D : maquettes natives

- **Objectif** : une spec native de chaque écran du périmètre V1 (D59), avant M1. Le porteur
  produit les maquettes avec Claude Design, puis fait un handoff vers Claude Code (D86).
- **Prérequis** : aucun ; **bloquant pour M1** (et pour chaque phase d'écran : M1 à M5).
- **Périmètre** : `apps/mobile/design/{README.md,pages/*.md,screenshots/*.png,mockups/**,prompts/*.md}`.
  Le dossier existe avant `apps/mobile` : la PR de design ne contient que de la doc.
- **Écrans à maquetter**, par ordre d'usage : connexion (et « Effacer les données de cet
  appareil ») ; onboarding absent (message et lien vers le web) ; carnet (recherche, filtres,
  groupage par mois, vide, chargement initial) ; détail ; formulaire (saisie, édition, site par son
  nom, binômes, erreurs, clavier) ; suppression ; état de la sync (en attente, en cours, à jour,
  échec, mise à jour requise) ; conflit (version serveur, ma version, réappliquer, abandonner) ;
  carte et liste des sites ; re-consentement ; réglages (déconnexion, tous les appareils,
  suppression du compte, effacer les données, version, mentions et attributions). Pour chacun (D86) :
  tous les états sur iPhone 6,1" ; sur Android 412 dp, ce qui diffère (onglets, en-tête et retour,
  sheets, clavier) ; texte à 200 % sur connexion, carnet, détail et formulaire ; VoiceOver et
  TalkBack (ordre de lecture annoté).
- **Agents** : le porteur (Claude Design). Critique par l'agent principal avec `designing-ui-ux` et
  `auditing-accessibility` (contrastes des tokens sombres, cibles de 44 pt / 48 dp).
- **Critères** : une capture par état et par plateforme ; chaque écran mappé à des composants
  (`README.md`) ; aucun token absent de `@e-deep/design-tokens` (sinon il s'y ajoute, en F1e ou
  plus tard, et se signale) ; navigation (onglets, piles, sheets) décrite.
- **Revue** : relecture du porteur ; pas de revue de code.
- **RGPD** : données fictives seulement dans les captures.

### F3 🔒 : synchronisation (lot 3 du plan fondations)

- **Objectif** : `DELETE /api/dives/:id`, purge planifiée, pull et push de sync, protocole client
  pur (D54, D55, D-39 à D-45). Contenu, critères et tests : plan fondations §3, lot 3 (3a à 3c).
- **Écarts avec le lot 3** :
  - 3a : `token-buckets.ts` existe déjà ; les clés par session et les seaux du push et du pull
    arrivent avec leurs routes (3b, 3c). `DELETE /api/dives/:id` retire les propositions en attente
    (`tombstoneDiveIn`, réutilisé par le `dive-delete` du 3c). La purge d'un événement source
    supprime ses propositions en `CASCADE`, acceptées comprises (« Proposée par » perdue, choix du
    porteur, `ARCHITECTURE.md` §11). Purge planifiée par un timer systemd (`deploy/purge/`) ;
    skill `offline-sync` écrit avec 3a ;
  - 3b : ids de niveau au lieu de `levelCode`, `mergedIntoId` sur la tombstone d'un site fusionné,
    `v` obligatoire, `SyncSettingsModule` (détail : plan fondations, lot 3b) ;
  - 3c : `writeIn` appelle `reconcileSharesIn` (D85, D-54) ; tests `dive-shares.db-spec.ts` étendus
    au push (création, mise à jour, `dive-delete`, conflit sans effet) ; `fromShareId` et `linkedDiverId`
    absents du contrat de push ; outbox prioritaire sur le pull, entrées `invalid`/`failed`
    bloquées, horizon contrôlé une fois par lot (détail : plan fondations, lot 3c).
- **Périmètre** : `apps/api/src/modules/{sync,dives,dive-sites,buddies,dive-shares}/**`,
  `apps/api/src/cli/` (purge), `packages/shared/src/sync.ts`, `packages/client/src/sync/**`.
- **Agents** : `Backend NestJS Expert` pour l'API ; `general-purpose` avec `developing-typescript`
  et `writing-clean-code` pour `packages/client/src/sync` (**hors `frontend-toolkit`**). Les deux
  suivent le skill projet `offline-sync` (§9), écrit au début de F3, avant 3b.
- **Livraison** : 3a, 3b et 3c sont des ajouts (nouvelles routes réservées à `mobile`, aucune
  migration) ; le PUT web reste en LWW (D-25). Les ids v7 côté web (D-45) ont été livrés en F1d.
- **Tests** : Vitest pour le protocole client (faux `LocalStore`) ; unitaires et e2e Jest pour
  l'API ; `test:db` : scénarios 1 à 11 du plan fondations §7.2 et matrice §7.1, plus le
  rapprochement (D85).
- **Revue** : §6.1 après 3a et 3b ; **revue sécurité** §6.2 avant le merge de 3c.
- **Doc** : `ARCHITECTURE.md` §1 (routes), §8 (tests de la sync) ; `docs/data-model/decisions.md`
  attend F4.
- **RGPD** : aucun log du push ni du pull (D54) ; tombstones sans donnée de santé (D-40) ;
  `current` d'un `rejected` jamais lu chez un autre plongeur.

### M0 🔒 : lot 0 de l'app

- **Objectif** : une app Expo qui démarre en dev build sur iOS et Android, ouvre sa base SQLCipher,
  se connecte en Bearer et passe la CI. Contenu de départ : plan fondations §4.
- **Prérequis** : F1 (client HTTP en mode bearer, tokens), F2 (login mobile). F3 n'est pas
  nécessaire (D90).
- **Périmètre** :
  - `apps/mobile/` : `package.json` (`@e-deep/mobile`), `app.config.ts` (D88 : profils, ATS, plugins
    `expo-sqlite` avec `useSQLCipher`, `@maplibre/maplibre-react-native`, exclusion des sauvegardes,
    `userInterfaceStyle: 'dark'`), `eas.json` (profils `preview` et `production`),
    `tsconfig.json`, `metro.config.js`, `jest.config.js`, routes (`_layout`, `(auth)/login`,
    `_dev/intl`), `src/theme/`, `src/shared/lib/{db,secureStore,apiClient}` ;
  - `apps/mobile/CLAUDE.md` (créé ici : conventions, interdits, écarts du §0.4, commandes) ;
  - `pnpm-workspace.yaml` (`allowBuilds`, exclusions `minimumReleaseAge` justifiées),
    `eslint.config.js` (bloc mobile, interdits croisés de D58), `.github/workflows/ci.yml` (job
    mobile) ;
  - doc de D90 : §5 (exception `StyleSheet`), §10 (D56, D57, D58, D60), `CLAUDE.md`.
- **Agent** : `frontend-toolkit:react-native-developer`. Skills : `developing-react-native`
  (références projet, sécurité et stockage, monorepo, tests), `developing-typescript`. La config
  CI : `setting-up-cicd`. Les changements de config (`app.config.ts`, `eas.json`, Metro, Jest,
  ESLint) et chaque dépendance sont validés par le porteur avant d'être écrits (règle de l'agent).
- **Critères d'acceptation** :
  - dev build iOS (simulateur et appareil) et Android (émulateur et appareil) qui démarrent et se
    connectent à l'API de dev ;
  - `pnpm why --depth=10 react-native` sans doublon ; `@e-deep/client` et `@e-deep/design-tokens`
    résolus par Metro ; `npx expo-doctor` vert ;
  - `PRAGMA cipher_version` non vide, base refusée sinon ; fichier de base illisible par `sqlite3`
    sans la clé ;
  - token et clé de base dans SecureStore (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), absents de tout
    autre stockage ;
  - écran `/_dev/intl` identique au web sur les deux plateformes, absent des builds `preview` et
    `production`. Constat du 2026-12-18 sur iOS : 1 cas sur 37 diffère, la jointure date-heure d'un
    même formateur fr-FR (« jeu. 09 avr. à 00:30 » sous Hermes, avec l'ICU du système comme Safari ;
    « jeu. 09 avr., 00:30 » sous Node). Le code partagé n'est pas touché : date et heure y viennent
    toujours de deux formateurs, **règle à garder** dans `@e-deep/client` et dans l'app ;
  - points « à vérifier au lot 0 » du plan fondations §8.4 consignés dans la PR, dont MapLibre RN
    avec SDK 58 (§0.2) ;
  - job CI mobile vert (`lint`, `typecheck`, `test`, `expo export`) ; jobs existants inchangés.
- **Tests** : Jest + `jest-expo` + RNTL : écran de connexion par rôles et libellés (succès, 401,
  429 avec `Retry-After`, réseau absent), enveloppes `secureStore` et `db` mockées ; Vitest
  inchangé dans les paquets.
- **Revue** : §6.1 puis **revue sécurité** (stockage du token, ouverture de la base, profils et
  trafic en clair, absence de secret dans le bundle).
- **RGPD** : rien de santé encore stocké ; la base est créée chiffrée dès cette phase.

### F4 : documentation des fondations (lot 4 du plan fondations)

- **Objectif** : D46 à D60 (sauf celles déjà reportées en M0) au §10, D-39 à D-45 dans
  `docs/data-model/decisions.md`, sections listées au lot 4 du plan fondations.
- **Prérequis** : F3 et M0. **Agent** : agent principal. Critère : chaque conflit du plan fondations
  §1.3 tranché ou reporté ; le plan fondations passe au statut « terminé ».
- **Fait le 2026-12-22**, avant la fin du M0 (connexion Bearer, base SQLCipher et SecureStore) : les décisions qui
  encadrent le code de l'app (D56 à D58, D60) étaient déjà au §10 (D90), et la fin du M0 n'en prend
  aucune nouvelle. Reportés au §10 : D46 à D55, D59 et D85, avec les amendements de D13, D22, D25,
  D33, D34, D37 et D42 ; dans `docs/data-model/decisions.md` : D-39 à D-45 et D-54, questions 19 et
  20 fermées. Conflit 9 (CARTO) reporté au §11, conflit 12 soldé au M0.

### M1 🔒 : carnet et détail en lecture hors ligne

- **Objectif** : premier pull complet, puis carnet et détail lisibles sans réseau.
- **Découpage** (validé le 2026-12-22, une PR par lot) : **1** base locale (migrations, adaptateur
  `LocalStore`) ; **2** session et sync (démarrage hors ligne, verrou entre purge et ouverture de la
  base, avancé de M2 parce que le pull écrit déjà, cycle, progression) ; **3** carnet (onglets,
  liste, ligne de sync, états 10, 14 et 15) ; **4** recherche et filtres (11 à 13) ; **5** détail
  (20 à 22), mesure sur 1 000 plongées, clôture.
- **Schéma local** (validé le 2026-12-22) : une ligne par enregistrement, colonnes clés et
  enregistrement complet en JSON. Le port lit et écrit des enregistrements entiers et `selectDives`
  filtre en mémoire ; une colonne par champ n'apporterait que du mapping.
- **Session hors ligne** (validé le 2026-12-22) : le profil minimal est gardé dans la base chiffrée,
  le carnet s'ouvre aussitôt et `GET /api/me` est vérifié en arrière-plan ; un 401 purge tout pendant
  M1 (masquage : M2) ; sur un 403 (consentement, onboarding), la sync s'arrête avec un message vers
  le web et le carnet déjà téléchargé reste lisible.
- **Interface du lot 3** (validé le 2026-12-28) : dépendances `@tanstack/react-query` (lecture de la
  base locale) et `expo-symbols` (icônes, build natif). Rien d'affiché qui ne marche pas encore :
  « + », Modifier, Supprimer, Compléter et le bouton du carnet vide attendent M2, le chevron de la
  ligne de sync M3, la mini-carte du détail M4. **Écart provisoire à D91** : deux onglets, Carnet et
  Réglages (réduits à la déconnexion), jusqu'à l'arrivée de Sites en M4. Le tri vient avec la feuille
  12 (lot 4), l'ouverture d'une plongée avec le détail (lot 5).
- **Lot 4** (2026-12-29) : recherche, filtres et tri calculés en mémoire par `@e-deep/client/dives`, comme
  sur le web ; aucune dépendance ajoutée (curseur de profondeur écrit dans l'app). Écarts : design § 9.
- **Lot 5** (2026-12-29) : détail en lecture seule, dans l'onglet Carnet (`(app)/(tabs)/dives/[id]`) et non
  au-dessus des onglets : les maquettes 20 à 22 gardent la barre. Écarts : design § 9.
- **Revue de sécurité** (2026-12-29, lecture du code) : aucun point critique, élevé ou moyen. Un point
  faible corrigé dans le lot 5 : une purge qui échouait tôt (lecture de l'id, fermeture de la base)
  laissait le carnet en mémoire. À vérifier sur appareil : sélecteur d'apps avec la feuille ouverte,
  aucun corps de `sync/pull` dans le cache HTTP d'iOS (`Library/Caches`).
- **Mesure à 1 000 plongées** (2026-12-29, build de release Android, émulateur API 35 avec le GPU du
  poste ; 127 plongées entre parenthèses) : image médiane 20 ms (20), 99e centile 44 à 48 ms (34),
  images en retard 5 à 6 % (1 à 2 %) ; lecture de la base 70 à 150 ms (15 à 35), conversion 60 à 85 ms
  (7 à 15), recherche 30 à 50 ms (3 à 8), ouverture d'un détail moins de 1 ms ; aucune zone vide en
  défilement rapide. Pas de pagination ni de requête par plongée à ajouter. À confirmer sur un
  téléphone réel d'entrée de gamme (M6).
- **Prérequis** : F3b (pull et `applyPage`), M0, maquettes D du carnet et du détail.
- **Périmètre** : `apps/mobile/src/shared/lib/localStore/` (adaptateur expo-sqlite du port
  `LocalStore`, migrations par `PRAGMA user_version`), `apps/mobile/src/features/{dives,sync}/`,
  routes `(app)/(tabs)/dives` et `(app)/(tabs)/dives/[id]`.
- **Agent** : `react-native-developer`. Skills : `developing-react-native` (données et hors ligne,
  listes et performance, accessibilité), `offline-sync`, `implement-native-screen`,
  `designing-ui-ux`.
- **Critères d'acceptation** :
  - après connexion, pull complet avant tout affichage du carnet (indicateur visible) ;
  - mode avion : carnet, recherche, filtres et détail fonctionnent après redémarrage de l'app ;
  - numéro de plongée calculé localement (plan fondations §2.4) et égal à celui du web sur le même
    carnet ;
  - liste virtualisée (`FlatList`), fluide sur un carnet de 1 000 plongées (build de release) ;
  - sync au retour au premier plan et au tirer-pour-rafraîchir ; `full-sync-required` traité.
- **Tests** : Jest + RNTL (carnet vide, chargement, résultats, recherche, détail introuvable) ;
  adaptateur `LocalStore` contre une base SQLite en mémoire si `jest-expo` le permet, sinon par le
  faux du paquet ; Vitest du protocole inchangé.
- **Revue** : §6.1 puis **revue sécurité** (données de santé sur l'appareil : base unique par
  plongeur, aucune donnée dans un cache non chiffré, rien dans les logs).
- **Doc** : `apps/mobile/CLAUDE.md` (structure des features), `ARCHITECTURE.md` §2 et §8.
- **RGPD** : stocké sur l'appareil = carnet complet (événements, participations, observations,
  sites, binômes, niveaux) dans la base SQLCipher ; rien dans AsyncStorage, ni dans le cache
  TanStack hors mémoire ; purge selon D57 (livrée complète en M5, la purge au logout dès M0).

### M2 🔒 : saisie, édition et suppression hors ligne

- **Objectif** : créer, modifier et supprimer une plongée sans réseau ; l'outbox part au cycle
  suivant (push puis pull).
- **Prérequis** : F3c (push), M1, D89 (formulaire pur dans le paquet, lot 1f), maquettes D du
  formulaire.
- **Périmètre** : `apps/mobile/src/features/dives/form/` (écrans, hooks, clavier),
  `apps/mobile/src/features/sync/outbox`, routes `(app)/dives/new`, `(app)/dives/[id]/edit`.
- **Agents** : `react-native-developer` ; `frontend-toolkit:react-developer` pour la PR préalable
  côté web si 1f n'est pas faite (hors périmètre RN). Skills : `developing-react-native`
  (formulaires et clavier, données et hors ligne), `offline-sync`, `implement-native-screen`,
  `designing-ui-ux`.
- **Critères d'acceptation** :
  - mode avion : saisie complète (site créé par son nom, binômes existants ou par nom), édition et
    suppression ; le carnet les montre aussitôt, marquées « en attente » ;
  - au retour du réseau, l'outbox part dans l'ordre (sites avant plongées), chaque résultat
    `applied`, `invalid` ou `failed` est rendu sur l'enregistrement concerné ;
  - `invalid` ramène au formulaire avec les erreurs par champ (`fieldErrorMapping`) ;
  - ids UUIDv7 tirés par `@e-deep/client/ids` avec `expo-crypto` ;
  - une plongée saisie sur le mobile avec un binôme connecté crée la proposition (D85, vérifié sur
    le web).
- **Tests** : Jest + RNTL (formulaire par rôles, erreurs, clavier numérique, suppression confirmée) ;
  Vitest (outbox, ordre, remplacement de l'entrée) ; `test:db` déjà couvert en F3.
- **Revue** : §6.1 puis **revue sécurité** (rejeu, idempotence, IDOR par id forgé côté client).
- **RGPD** : brouillons et outbox dans la base chiffrée (jamais dans AsyncStorage, au contraire du
  `localStorage` du web) ; l'outbox contient des données de santé et part avec la purge.
- **Découpage (validé 2026-12-29)**, une PR par lot : **1** 🔒 session (données gardées après un 401, accord
  avant d'effacer un autre compte, avertissements) ; **2** 🔒 écriture locale (plongée et outbox en une
  transaction), envoi, états, suppression ; **3** nouvelle plongée, l'essentiel ; **4** sections 2 à 6 ;
  **5** 🔒 modifier, corriger un refus, revue de sécurité.
- **Choix du porteur (2026-12-29)** : `@react-native-community/datetimepicker` (seule dépendance ajoutée,
  nouveau build natif au lot 3) ; un site créé pendant la saisie s'enregistre avec la plongée ;
  brouillons dans la base chiffrée (un pour une nouvelle plongée, un par plongée modifiée), « Quitter »
  les supprime après confirmation ; touche « ± » au-dessus du clavier pour les températures ; jusqu'à
  l'écran de conflit du M3, un message court quand la plongée a changé ailleurs.
- **Lot 1, choix** : un verrou dans SecureStore distingue une session expirée d'une purge interrompue ; tout
  échec de stockage garde les données. À faire au lot 2 : refuser une écriture locale pendant la
  déconnexion (elle serait perdue entre le compte et la purge).
- **Lot 2, choix** : une seule entrée d'outbox par plongée, un nouveau site voyage dedans (créés ensemble
  ou pas du tout) ; `NEVER_SERVED` marque une ligne que le serveur n'a jamais servie, jamais envoyé ; toute écriture est
  refusée dès que la déconnexion commence ; une app sans SQLCipher ne purge plus (« Données
  illisibles ») ; une suppression refusée car la plongée a changé ailleurs se voit (« Modifiée
  ailleurs ») ; un site supprimé sur le web reste en local tant qu'une plongée non envoyée le nomme.
- **Lot 3, choix** : seule la première section est affichée, les autres arrivent au lot 4 (une plongée qui
  finit après minuit ne se saisit donc pas encore) ; le brouillon (table `form_drafts`) s'écrit après
  500 ms sans changement et au passage en arrière-plan, et se reprend après une session expirée ; il
  part sans avertissement à la déconnexion, qui ne compte que les plongées enregistrées ; le
  niveau du plongeur vient du profil, et le serveur garde le dernier mot ; `localWrites` qui refuse garde
  la saisie et son brouillon.
- **Lot 4, choix** : le niveau d'un contact connu est affiché mais n'est envoyé que s'il est modifié (vide =
  gardé, D-21) ; le niveau donné à un contact créé hors ligne par deux plongées n'est plus perdu : le serveur
  garde celui de la dernière reçue (`createBuddy`, seul changement d'API du lot), et chaque plongée envoie
  le niveau local d'un contact que le serveur n'a pas encore servi (`saveDiveLocally`) ; une espèce encore dans
  le champ est ajoutée en le quittant et à l'enregistrement ; pas de suggestion de structure ni d'espèce.
- **Lot 5, choix** : le formulaire est le même pour une nouvelle plongée et une plongée modifiée
  (`form/formSubject.ts`) ; la plongée est lue une fois à l'ouverture, une sync n'y change rien, et l'envoi
  part de la version lue (gardée avec le brouillon, et son contenu) : une modification faite ailleurs entre-temps
  donne un conflit, jamais un écrasement ; si le contenu n'a pas bougé (envoi de sa propre saisie
  précédente), l'envoi part de la version actuelle. Un niveau de contact pas encore reçu par le serveur
  repart avec la saisie suivante ; l'abandonner demande une resynchronisation complète. Supprimer une création bloquée déjà envoyée demande au serveur s'il l'a
  (`dive-delete` sur `NEVER_SERVED`) : `not-found` = rien à supprimer, sinon le conflit donne la version à supprimer.
- **À faire, relevé par la revue du lot 2** : M3,
  annoncer ce qu'une resynchronisation complète a abandonné : livré au M3, lot 3 ; relancer l'envoi à la fin d'un 429 : livré au M3, lot 1.
- **Reporté du durcissement de la session (2026-12-22)**, livré au lot 1 (« aujourd'hui » : avant ce lot) : un 401 masque les données au lieu de les purger (plan fondations §2.5 ; aujourd'hui,
  le 401 purge tout) ; un échec passager pendant la reconnexion du même plongeur ne purge pas ; un
  fichier de base dont la clé et l'id du
  plongeur sont tous deux perdus (Keystore Android invalidé) n'est jamais purgé à un changement
  de plongeur : M2 liste les `diver-*.db` et supprime ceux qui ne sont pas du plongeur courant.

### M3 🔒 : état de la sync et conflits

- **Objectif** : rendre la sync lisible et ses échecs récupérables.
- **Prérequis** : M2, maquettes D de l'état et du conflit.
- **Périmètre** : `apps/mobile/src/features/sync/{status,conflicts}`, bandeau d'état, écran de
  conflit, écran « Mise à jour requise ».
- **Agent** : `react-native-developer`. Skills : `developing-react-native`, `offline-sync`,
  `implement-native-screen`.
- **Critères d'acceptation** :
  - états visibles et annoncés (`announceForAccessibility`) : à jour, N en attente, en cours,
    échec (avec « Réessayer ») ;
  - `rejected: conflict` : version serveur appliquée, version locale gardée en brouillon de conflit,
    choix « Réappliquer ma version » ou « Garder la version du serveur » ;
  - `stale-restore` et `merged` expliqués ; `409 client-outdated` : écran de mise à jour, file
    conservée ;
  - cas limites d'authentification du plan fondations §2.5 : 401 en cours de cycle, 403
    `consent-required` (renvoi vers M5), `onboarding-required`, changement de mot de passe sur le
    web, autre plongeur après reconnexion.
- **Tests** : Jest + RNTL de chaque état ; Vitest du rebase et de la reprise après 401.
- **Revue** : §6.1 puis **revue sécurité** (aucune donnée d'un autre plongeur après reconnexion,
  purge proposée).
- **RGPD** : un brouillon de conflit est une donnée de santé : base chiffrée, purgé avec le reste.
- **Lots** (validés par le porteur le 2026-12-29) : 1. détail de la sync (61), ligne d'état ouvrable, envoi
  relancé à la fin d'un 429 ; 2. 🔒 conflit (62) ; 3. 🔒 avis (63), app trop ancienne (64), revue sécurité,
  clôture.
- **Décidé le 2026-12-29** : une suppression en conflit prend le même écran que 62 (« Plongée supprimée »,
  « Supprimer quand même », « Garder la version du serveur ») ; l'heure de « Ma version » est enregistrée par une
  migration locale, absente des conflits déjà présents ; app trop ancienne : écran d'information qu'on peut
  fermer, carnet lisible et modifiable ; « Mettre à jour » masqué jusqu'à la publication sur les stores ;
  avis « Site fusionné » reporté au M4, avec la fiche de site.
- **Lot 1, choix** : la liste vient du carnet déjà lu (`unsent`) et de `logbook.readUnlistedChanges()` pour ce qui
  n'y est plus (suppressions, plongée supprimée ailleurs) : ses totaux sont ceux de la ligne d'état. Après un
  429, `SyncProvider` relance un cycle à la fin de l'attente (1 s au moins).
- **Lot 2, choix** : règles dans `packages/client/src/sync/conflicts.ts`. Un choix ne vaut que pour les deux
  versions affichées (`SeenVersions`) : la base du push est la version du serveur vue, donc une version arrivée
  depuis redonne un conflit, jamais un écrasement. Un contact ou un site supprimé ailleurs et nommé par ma version
  est restauré par le serveur, comme pour toute plongée enregistrée (D-12 b). Un pull en cours n'écrase plus une
  demande de resynchronisation complète. Reste au lot 3 : la plongée supprimée ailleurs.
- **Lot 3, choix** : une modification abandonnée par une resynchronisation complète devient un brouillon de
  conflit `purged`, écrit dans la même transaction (aucune migration) ; une suppression abandonnée n'annonce rien,
  son but est atteint. `logbook.readLostChanges()` lit les modifications perdues avec leur plongée,
  `dismissLostChange` (« J'ai compris ») les retire. Elles ne comptent plus comme bloquées dans la ligne d'état,
  mais comptent dans `countUnsynced` jusqu'à leur lecture : se déconnecter effacerait un avis jamais lu. L'écran 64
  prend la place du Carnet, sans fenêtre, une fois par lancement ; jamais par-dessus un formulaire ou une sheet.
  Après plusieurs 429 de suite, l'attente minimale double (1 s à 64 s).
- **M3 terminé avec le lot 3.** Les cas limites d'authentification étaient livrés avant lui (M1 lot 2, M2 lot 1) et
  testés : 401 en cours de cycle, 403, mot de passe changé sur le web, autre plongeur. Revue sécurité du M3 : aucun
  constat critique, élevé ni moyen. Restent : le lien vers les stores (64), l'avis « Site fusionné » (M4), le
  re-consentement dans l'app (M5).

### M4 : carte et sites

- **Objectif** : carte des sites en ligne (MapLibre), liste des sites hors ligne, fiche de site en
  lecture.
- **Prérequis** : M1 ; **point 5 du §8 tranché** (fournisseur de tuiles et clé) ; maquettes D.
- **Périmètre** : `apps/mobile/src/features/sites/`, `apps/mobile/src/shared/ui/MapView/`, route
  `(app)/(tabs)/sites`.
- **Agent** : `react-native-developer`. Skills : `developing-react-native` (plateformes et
  permissions, listes et performance), `implement-native-screen`.
- **Critères d'acceptation** : carte affichée en ligne avec l'attribution exigée ; hors ligne, la
  carte affiche un état explicite et la liste reste utilisable ; aucune permission de localisation
  en V1 (sinon validation et texte d'usage) ; cache de tuiles purgé avec le reste (D57).
- **Tests** : Jest + RNTL (liste, fiche, état hors ligne), MapLibre mocké par son enveloppe.
- **Revue** : §6.1. Pas de revue sécurité dédiée (aucune écriture).
- **RGPD** : les tuiles ne portent pas de donnée de santé, mais la position des sites est envoyée
  au fournisseur de tuiles par les requêtes de zone : à mentionner dans la politique (M7).
- **Lots** (validés par le porteur le 2026-12-29) : 1. sites hors ligne : onglet, liste et recherche (43), fiche (44)
  sans carte, accès depuis le détail d'une plongée ; 2. 🔒 carte et groupes (40), aperçu (41), « Carte indisponible »
  (42), cache de tuiles purgé avec le reste et exclu d'iCloud, revue sécurité ; 3. mini-cartes (fiche, détail), avis
  « Site fusionné » (63), clôture. Fond de carte : OpenFreeMap (§8.5) ; le web change dans une petite PR à part.
- **Lot 1, choix** : une plongée et un site s'ouvrent depuis les deux onglets, chacun dans sa pile
  (`features/dives/logRoutes.ts`) : « retour » mène d'où l'on vient. La règle des régions quitte `apps/web` pour
  `@e-deep/client/sites` (`regionGroupOf`), seule modification du web admise dans ce lot. Pas de « Carte / Liste » avant
  la carte. Fin de l'écart provisoire à D91 : trois onglets. Aucun build natif. Écarts de maquette : design § 9.
- **Lot 2, choix** : le style est demandé au réseau (`Cache-Control: no-cache`) quand la carte est montrée ou que l'app
  revient au premier plan, si la dernière réponse a plus de 5 minutes ou a échoué. Sans réponse, « Carte indisponible »,
  même à la place d'une carte déjà affichée : elle serait vide hors des zones déjà vues. Rien n'est demandé à
  OpenFreeMap avant l'ouverture d'une carte (l'onglet, ou une mini-carte depuis le lot 3), ni sans site placé. Un style qui pointe hors d'OpenFreeMap est refusé. Les
  marqueurs natifs portent l'appui ; des boutons invisibles, aux mêmes places, servent les lecteurs d'écran. Cache de
  tuiles vidé par la purge (`shared/lib/mapCache.ts`), déjà exclu d'iCloud par MapLibre. Aucun build natif, aucune
  permission ; la localisation reste bloquée. Limites : des sites de part et d'autre de l'antiméridien sont cadrés par le
  long côté ; sur Android, MapLibre écrit lui-même ses avertissements dans logcat (aucune tuile citée lors des essais) ;
  sur le simulateur iOS, le journal du système montre les adresses des tuiles, à vérifier sur un vrai iPhone.
- **Lot 3, choix** : la mini-carte (`shared/ui/map/MiniMap.tsx`) est une illustration : ni geste ni appui, le marqueur
  toujours au centre ; sans réseau elle n'est pas affichée, la page dit la même chose sans elle. Ouvrir une plongée ou
  un site placé demande donc le fond de carte autour de lui. L'avis « Site fusionné » est écrit par la sync, dans la
  transaction qui applique la fusion (`packages/client/src/sync/siteMerges.ts`, table `site_merges`, migration locale 5) :
  seulement pour un site que l'appareil avait, une seule fois, et jusqu'au dernier site d'une suite de fusions. Il
  attend que le site gardé soit reçu. Il ne contient aucune saisie : ni dans `countChanges`, ni dans `countUnsynced`.
  Aucun build natif.
- **M4 terminé avec le lot 3.** Reportés : adresse du fond de carte modifiable sans publication, politique de
  confidentialité et écran 76 (M7) ; contrôles VoiceOver, TalkBack et appareils réels (M6).

### M5 🔒 : compte

- **Objectif** : tout ce que D59 garde dans l'app pour le compte.
- **Prérequis** : M3 (consentement bloquant pour la sync), maquettes D des réglages.
- **Périmètre** : `apps/mobile/src/features/{account,consent}/`, route `(app)/(tabs)/settings`,
  `(app)/consent`.
- **Agent** : `react-native-developer`. Skills : `developing-react-native` (sécurité et stockage),
  `implement-native-screen`.
- **Critères d'acceptation** :
  - re-consentement natif (texte de `@e-deep/client/consent`, version courante, case non
    pré-cochée), `POST /api/me/consents`, reprise de la sync ;
  - suppression du compte native, mot de passe ressaisi (`DELETE /api/me`), puis purge complète ;
  - déconnexion avec le dialogue des écritures en attente (plan fondations §2.5) ; « Déconnecter
    tous les appareils » (`POST /api/auth/logout-all`) ;
  - « Effacer les données de cet appareil » depuis l'écran de connexion et les réglages ;
  - réinstallation sur iOS : SecureStore purgé au premier lancement sans marqueur local ;
  - version, mentions, attributions (MapLibre, fournisseur de tuiles, licences des dépendances).
- **Tests** : Jest + RNTL (chaque dialogue, erreurs 401 et 400 `validation-failed` au mot de passe) ;
  test de la purge (base, `-wal`, `-shm`, clé, token, cache) par les enveloppes mockées.
- **Revue** : §6.1 puis **revue sécurité** (purge réellement complète, aucune donnée lisible après
  suppression du compte, ordre révocation serveur puis purge locale).
- **RGPD** : droit à l'effacement (art. 17) dans l'app ; retrait du consentement = suppression du
  compte, comme sur le web (§9.6).
- **Lots** (validés par le porteur le 2026-12-29) : 1. réglages (70), « Déconnecter tous les appareils » (73) ; 2. 🔒 suppression du compte (74) ; 3. 🔒 nouvel accord (71), compte à finir sur le web (54), revue sécurité, clôture.
- **Décidé le 2026-12-29** : nom et e-mail gardés pour les réglages hors ligne, dans la base chiffrée seulement ;
  nouvel accord bloquant même hors ligne, dès que le serveur l'a demandé ; suppression sans réponse du serveur : le
  dire, laisser réessayer, et effacer l'appareil si la session est ensuite refusée ; lien vers la politique gardé
  sur 71, liens légaux de « À propos » masqués jusqu'à ce que leurs textes existent (à écrire avant tout nouvel
  accord) ; écran 76 reporté : carte au M4, licences au M7. D'ici là, les réglages montrent la version, sans numéro de
  build (il demande `expo-application`). « Effacer les données de cet appareil » reste sur la connexion seulement
  (critique, problème 2).
- **Lot 1, choix** : `signOutEverywhere` attend le 204 de `logout-all` avant d'effacer quoi que ce soit ; un 401 garde
  les données, comme ailleurs. Une fois le 204 reçu, une purge en échec donne « Déconnexion inachevée », jamais un
  retour à la session ; une réponse arrivée après une nouvelle connexion est ignorée. Une réponse perdue est dite
  comme un échec : l'appel suivant reçoit un 401 et garde les données.

- **Lot 2, choix** : seul un 204 fait dire « Compte supprimé », une fois l'appareil effacé en entier. Mot de passe
  refusé et session refusée sont deux 401, distingués par leur code. Suppression sans réponse (délai dépassé, 502, 504) :
  l'app dit que le compte est peut-être supprimé, et une session ensuite refusée efface l'appareil, sans affirmer que le
  compte a disparu. Après un simple échec réseau, rien n'est annoncé : seule une nouvelle demande de suppression
  efface alors l'appareil, un autre 401 garde les données (des plongées non synchronisées seraient sinon perdues sans
  prévenir). Ce souvenir est en mémoire seulement : app arrêtée entre-temps, les données restent chiffrées et
  verrouillées, effaçables depuis la connexion.
- **Écran de connexion (51), PR à part entre les lots 2 et 3** : logo (PNG tiré du kit validé, sans dépendance), œil du
  mot de passe, attente comptée à l'écran et dite une seule fois, serveur indisponible distingué du réseau. « Mot de
  passe oublié ? » ouvre `/forgot-password` sur le web, qui donne le contact de la bêta (D39). Restent pour la PR du
  logo : icônes de l'app et écran de démarrage (dépendance `expo-splash-screen` et nouveau build natif).
- **PR du logo, après le M5** : icônes, splash natif et écran de démarrage (50), prévus au M7 et livrés ici (D95).
- **Lot 3, choix** : l'API seule dit ce qui manque (`onboarding`), l'app ne recompare plus les versions. Tant que
  quelque chose manque, l'écran correspondant prend la place des onglets et ferme les formulaires ouverts, liens
  profonds compris ; seule la suppression du compte reste ouverte (« Refuser »). Le profil stocké le
  retient : l'écran revient à chaque lancement, sans réseau aussi. Une saisie en cours reste en brouillon. Un refus
  reçu pendant la sync bloque aussitôt, puis fait relire le compte. Un accord donné n'est pas défait par une vérification partie avant lui.
  Politique plus récente que l'app (texte inconnu) : l'accord se donne sur le web, jamais sur un texte que l'app n'a pas.
- **M5 terminé** (lots 1 à 3 et écran de connexion). Reportés : écran 76 (carte au M4, licences au M7), textes légaux
  sur le web, à écrire avant toute nouvelle version de la politique, contrôles VoiceOver, TalkBack et appareils réels (M6).

### M6 : accessibilité et finitions

- **Objectif** : niveau de qualité d'une app native avant la bêta externe.
- **Prérequis** : M1 à M5.
- **Périmètre** : tout `apps/mobile/src`, sans nouvelle fonctionnalité.
- **Agent** : `react-native-developer` pour les correctifs. Skills : `auditing-accessibility`
  (barème et rapport P0 à P3), `developing-react-native` (accessibilité, listes et performance).
- **Critères d'acceptation** : passage VoiceOver et TalkBack de chaque écran consigné ; texte à
  200 % sans troncature bloquante ; cibles de 44 pt / 48 dp ; réduction des animations respectée ;
  Intl conforme à `/_dev/intl` sur appareil (Hermes) ; démarrage à froid et défilement mesurés sur
  un build de release Android d'entrée de gamme, consignés ; aucun P0 ni P1 ouvert.
- **Tests** : tests RNTL complétés par les correctifs ; pas de test natif automatisé (§8, point 9).
- **Revue** : §6.1 ; rapport d'accessibilité joint à la PR.
- **RGPD** : vérification finale qu'aucun `console.*` ne subsiste (règle ESLint).
- **Découpage** (validé 2026-12-29) : lot 1, audit et corrections d'accessibilité ; lot 2, finitions et performance
  (alertes Android claires sur l'API 35, symbole éteint au démarrage, mesures à 1 000 plongées sur un build de release,
  correctifs Expo 58, donc nouveau build natif) ; lot 3, téléphones réels et clôture. Icônes teintées : M7.
- **Lot 1, choix** : audit du code, texte à 200 % sur émulateur et simulateur, TalkBack sur émulateur ; rapport dans la PR.
  Trois P1 corrigés, dont un trouvé avec TalkBack : un champ rempli ne disait ni son nom ni son erreur. Reportés :
  segment choisi reconnaissable par son seul fond (1,69:1), app bloquée en portrait (WCAG 1.3.4), français non déclaré
  dans `app.config.ts` : tranchés au lot 2.
- **Lot 2, choix** (validés 2026-12-29) : coche sur le segment choisi ; portrait seul en V1, écart assumé ; français déclaré sur
  iOS ; correctifs Expo 58.1. Thème Android au parent sombre : alertes et sélecteurs restent sombres quand le téléphone est en
  clair. Démarrage : le splash natif attend le carnet lu ; sur Android 12+, l'animation de sortie d'`expo-splash-screen` est
  retirée (elle faisait clignoter le symbole), au prix d'environ 0,3 s de fond sombre avant le carnet.
- **Lot 2, mesures à 1 000 plongées** (2026-12-29, build de release Android, émulateur API 35 avec le GPU du poste) : démarrage à
  froid jusqu'au carnet affiché, médiane 1,28 s sur 10 (1,23 à 1,66 s) ; défilement rapide, image médiane 17 à 21 ms, 99e
  centile 32 à 34 ms, images en retard 1 à 3 %. Rien à corriger ; à refaire sur un téléphone d'entrée de gamme (lot 3).
- **Lot 3, mesures sur un Pixel 6** (2026-12-29, Android 17, build de release, 1 000 plongées) : démarrage à froid jusqu'au carnet
  affiché, médiane 0,63 s sur 8 (0,60 à 0,67 s) ; défilement rapide, image médiane 5 à 6 ms, 99e centile 14 à 22 ms, images en
  retard moins de 1 %. Pas un téléphone d'entrée de gamme : à refaire si un testeur de la bêta en a un.
- **Lot 3, contrôles du porteur sur le Pixel 6** (2026-12-29), tous bons :
  - démarrage sans clignotement, aperçu masqué dans le sélecteur d'apps, carte et ouverture d'un site, température négative,
    carnet, filtres et formulaire avec le texte au maximum ;
  - TalkBack : plongée lue d'un bloc, segment choisi, erreur du formulaire dite une seule fois, retrait d'un plongeur, menu « … » et
    alerte de suppression, déconnexion et connexion.
- **Reporté à la bêta Android (M7)**, pas couvert par ces contrôles : boutons de la carte avec TalkBack, choix d'un niveau, lien d'une
  erreur vers un choix segmenté, annonces après le retrait d'une espèce, d'un filtre ou d'un avis, « Réduire les animations », 200 %
  sur l'accord et le conflit, téléphone d'entrée de gamme.
- **Reporté à la bêta TestFlight (M7)** (décidé 2026-12-29, le porteur n'a pas d'iPhone), à vérifier sur un iPhone réel :
  - VoiceOver : voix française ; « case cochée », « développée », « en cours » ; fermeture d'une sheet en grattant à deux doigts ;
    focus à l'ouverture et à la fermeture des sheets, après la connexion et l'accord ; loupe des boutons icône ; erreur dite une
    seule fois, annonces non coupées après un retrait ; lien d'une erreur vers un choix segmenté ;
  - températures négatives, « Réduire les animations », 200 % sur un petit écran, aperçu dans le sélecteur d'apps.
- **M6 terminé** avec le lot 3. Reportés au M7 : les deux listes ci-dessus et les icônes teintées.

### M7 : préparation des stores

- **Objectif** : builds signés, fiches de confidentialité, bêta TestFlight et test interne Play.
- **Reprise** : `docs/plans/mobile-m7-prompt.md` (état au 2026-12-30, questions, phases).
- **Prérequis** : M6 ; politique de confidentialité publiée (`/privacy`, fait, PR #115) ; comptes Apple Developer et
  Google Play Console du porteur (à ouvrir).
- **Périmètre** :
  - web : page `/privacy` (notice complète : carnet, mise en relation, app mobile, stockage local
    chiffré, purge, aucune sauvegarde cloud, fournisseur de tuiles) — PR séparée par
    `frontend-toolkit:react-developer` ;
  - `apps/mobile` : icônes et écran de démarrage (livrés, D95), `app.config.ts` (identifiants de bundle, versions,
    `NSPrivacyAccessedAPITypes` du manifeste de confidentialité iOS), `eas.json` (Submit) ;
  - fiches : Apple (App Privacy : Health, Contact Info, Identifiers, « Linked to you », pas de
    tracking) et Google (Data safety : Health info, email, chiffrement en transit, suppression du
    compte dans l'app et lien web) — plan fondations §6 ;
  - compte de démonstration pour la revue (données fictives, mot de passe dans la console
    seulement, jamais dans le dépôt).
- **Agents** : le porteur lance `eas build --local` et `eas submit` (D87 ; l'agent ne les lance
  jamais) ; `react-native-developer` pour la config ; skill projet `mobile-release` (§9).
- **Critères d'acceptation** : checklist `mobile-release` cochée ; build TestFlight accepté par la
  revue bêta d'Apple ; build Play accepté en test interne ; sauvegardes iCloud et Android
  vérifiées exclues sur appareil ; SQLCipher vérifié sur le build signé (`cipher_version`) ;
  suppression du compte testée par un testeur ; contrôles reportés du M6 (VoiceOver et iPhone
  réel, reste d'Android ; listes au M6) faits par des testeurs de la bêta, sans P0 ni P1 ouvert avant M8.
- **Tests** : rejeu manuel de la checklist sur les builds signés ; CI inchangée.
- **Revue** : §6.1 sur la config ; relecture des fiches par le porteur.
- **RGPD** : les fiches et la politique décrivent exactement ce qui est stocké, chiffré et purgé ;
  aucun SDK tiers de collecte (§8, point 2).

### M8 : publication publique

- **Objectif** : l'app sur l'App Store et Google Play, en production.
- **Prérequis** : M7, **inscription ouverte** (D39) ou décision contraire du porteur (§8, point 8).
- **Agent** : le porteur, avec `mobile-release`. Critère : revue Apple et Google passée ; plan de
  mise à jour (correctif = nouveau build, pas d'OTA, D56). Le plan passe au statut « terminé ».

## 4. Livraison, build et CI

- **API** : chaque phase F2, F3 (et D85) est rétrocompatible (D73) : nouvelles routes, CHECK élargi,
  aucune colonne retirée. Un merge dans `main` la déploie (D72) ; l'app peut donc s'appuyer sur la
  prod dès qu'une phase API est mergée.
- **Web** : aucune phase mobile ne modifie `apps/web` ni `apps/admin`, sauf F1 (migration vers les
  paquets), D89 (déplacement du formulaire) et `/privacy` (M7), chacune dans sa PR, avec
  `check:public-bundle`.
- **App** : hors du pipeline de déploiement. Elle n'est **pas** construite en CI (pas de build
  natif, D60). Chaîne :
  1. **dev builds** locaux (`npx expo run:ios`, `npx expo run:android`) contre l'API de dev ;
  2. **preview** : `eas build --local --profile preview`, installé sur appareil, contre la prod ;
  3. **production** : `eas build --local --profile production`, puis `eas submit` vers TestFlight
     et la piste de test interne Play ; promotion vers la bêta externe, puis vers la production
     (M8) depuis les consoles.
- **CI** (job mobile ajouté en M0, mêmes règles que les autres jobs : actions épinglées par SHA,
  `permissions: {}`) : `lint`, `typecheck`, `test` et `npx expo export` (preuve que Metro résout les
  paquets workspace). Le job devient un contrôle requis de `main` après son premier passage vert.
- **Correctif** : un correctif JS passe par un nouveau build et une nouvelle soumission (pas d'EAS
  Update en V1, D56). Le serveur garde la compatibilité par `protocolVersion` (D-44).

## 5. RGPD (§9, D57)

| Phase  | Stocké sur l'appareil                                    | Chiffré                        | Purgé                                                          | Jamais loggé                                  |
| ------ | -------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------- | --------------------------------------------- |
| M0     | Token, clé de base (SecureStore) ; base vide             | SecureStore, SQLCipher         | Logout, réinstallation iOS, changement de plongeur             | Token, email, mot de passe, réponses de login |
| M1     | Carnet complet, sites, binômes, niveaux, curseur de pull | SQLCipher                      | Idem, plus suppression du compte                               | Corps des pulls, ids, contenu des plongées    |
| M2, M3 | Outbox, brouillons, brouillons de conflit                | SQLCipher                      | Idem ; le logout prévient des écritures en attente             | Corps des pushes, `fieldErrors` avec valeurs  |
| M4     | Cache de tuiles (sans donnée de santé)                   | Non (cache du moteur de carte) | Idem (vidé après les bases)                                    | Positions consultées                          |
| M5     | Aucun ajout                                              | —                              | Suppression du compte, « Effacer les données de cet appareil » | Mot de passe ressaisi                         |

Règles constantes : aucune sauvegarde iCloud ni Android de la base et de SecureStore ; sélecteur
d'apps masqué (`expo-screen-capture`) ; aucun `console.*` dans `apps/mobile` (ESLint) ; aucun SDK
tiers de crash reporting ou d'analytics sans décision (§8, point 2).

## 6. Revues

### 6.1 Après chaque phase (contexte neuf)

Skill `frontend-toolkit:reviewing-code` sur la PR ou le dossier (`--no-post`), lancé dans un agent
qui n'a pas écrit le code, avec la checklist du plan fondations §5.1, plus pour `apps/mobile` :

- aucune valeur visuelle en dur, aucun style en ligne, aucun import de `react-dom`, SCSS ou Tailwind
  (D58) ;
- aucun accès réseau, SQL ou module natif dans un composant de présentation ;
- aucun cache persisté hors SQLCipher, aucune donnée de santé dans AsyncStorage ;
- aucune modification de `apps/web` ou `apps/admin` hors des PR prévues ;
- « nouveau build natif nécessaire : oui / non » consigné.

### 6.2 Revue sécurité dédiée (F2, F3c, M0, M1, M2, M3, M5)

Skill `security-review` avec, dans le prompt, la checklist du plan fondations §5.2 (IDOR par
enregistrement, contournement de l'`OriginGuard`, rejeu, tailles) et, pour l'app :

- stockage : token et clé en SecureStore `THIS_DEVICE_ONLY`, base refusée sans `cipher_version`,
  exclusion des sauvegardes, purge complète (fichiers `-wal` et `-shm` compris) ;
- transport : HTTPS hors `development`, Bearer jamais envoyé à une autre origine que l'API, aucun
  cookie posé ni lu ;
- changement de plongeur : aucune donnée de l'ancien plongeur lisible après reconnexion ;
- bundle : aucun secret dans `EXPO_PUBLIC_*`.

## 7. Tests transverses

- **Protocole** (Vitest, `packages/client`) : scénarios client du plan fondations §2.4 et §2.5 sur
  le faux `LocalStore`.
- **API** (`test:db`) : plan fondations §7.1 et §7.2, plus le rapprochement des propositions par le
  push (D85).
- **App** (Jest + RNTL) : chaque écran par rôles et libellés ; chaque état de la sync ; enveloppes
  natives mockées (`db`, `secureStore`, `screenCapture`, carte).
- **Manuel, consigné dans chaque PR d'écran** : iOS et Android, mode avion, VoiceOver, TalkBack,
  texte à 200 %. Scénario de bout en bout avant M7 : saisie en mode avion, retour du réseau, conflit
  provoqué depuis le web, résolution, suppression du compte.

## 8. Points à trancher

### 8.1 Numérotation des décisions du modèle de données

- **Constat** : la consigne prévoit « D-46 et suivantes », mais D-46 à D-53 sont prises par
  `buddy-connections` (`docs/data-model/decisions.md`).
- **Options** : (a) D-54 et suivantes ; (b) renuméroter les décisions de `buddy-connections`.
- **Recommandation** : (a), appliquée dans ce plan (D-54). Renuméroter casserait les références
  déjà mergées.

### 8.2 Crash reporting et analytics

- **Options** : (a) aucun SDK tiers en V1 : retours par TestFlight et la console Play (crashs
  symbolisés fournis par les stores) ; (b) Sentry, avec un filtre des données avant envoi ;
  (c) outil auto-hébergé (GlitchTip, compatible avec le SDK Sentry).
- **Trade-offs** : (b) et (c) donnent des traces exploitables, mais ajoutent un sous-traitant ou un
  service à exploiter, une mention dans les fiches des stores et un risque de fuite de données de
  santé dans les breadcrumbs et les messages d'erreur. (a) ne coûte rien mais laisse aveugle sur
  les erreurs non fatales.
- **Recommandation** : (a) pendant la bêta, réévaluée avant M8 ; si un outil est retenu, (c), sans
  breadcrumbs réseau ni capture d'écran, et une décision au §10.

### 8.3 Dossier des routes : `app/` ou `src/app/`

- **Constat** : l'esquisse du lot 0 utilise `app/`, le template du SDK 58 et la skill
  `developing-react-native` utilisent `src/app/`.
- **Recommandation** : `src/app/` : tout le code de l'app sous `src/`, comme le web, et conforme au
  template, que l'agent suit par défaut. Amende l'esquisse du plan fondations §4.
- **Tranché le 2026-12-15** : `src/app/`.

### 8.4 Expo SDK 59 pendant le projet

- **Constat** : RN 0.89 est sorti le 2026-12-09 ; un SDK 59 suivra probablement pendant M1 à M6.
- **Options** : (a) rester sur 58 jusqu'à M6, monter vers 59 dans une PR dédiée avant M7 ;
  (b) monter dès la sortie ; (c) rester sur 58 jusqu'à M8.
- **Recommandation** : (a). Une montée au milieu des phases d'écran mélange régressions et
  fonctionnalités ; publier sur un SDK déjà ancien réduit la fenêtre de support. Vérifier MapLibre
  RN et SQLCipher sur le nouveau SDK avant de monter.
- **Tranché le 2026-12-15** (amende (a)) : `expo@59` est publié sur npm sous le tag `next` depuis le
  2026-12-09, sans annonce ; RN 0.89.1 est sorti le 2026-12-15. M0 reste sur le SDK 58 ; une PR
  dédiée monte au SDK 59 dès sa sortie stable, après vérification de MapLibre RN et SQLCipher,
  **avant M1** : il y a alors le moins de code à migrer et l'app ne sera pas publiée sur un SDK
  ancien.
- **Amendé le 2026-12-22** (D93) : M1 démarre sur le SDK 58, `expo@59` n'étant toujours pas stable ;
  la PR dédiée passe entre deux lots de M1 dès sa sortie.

### 8.5 Tuiles de la carte (conflit 9 du plan fondations)

- **Constat** : CARTO demande une clé, limite le cache à 30 jours et impose l'attribution ; cela
  vaut déjà pour le web. Une app publique sur les stores rend la question pressante.
- **Options** : (a) compte CARTO avec clé ; (b) autre fournisseur (MapTiler, Stadia) avec clé et
  quotas ; (c) tuiles vectorielles auto-hébergées (PMTiles servies par Caddy), sans tiers.
- **Recommandation** : trancher avant M4. (c) supprime un sous-traitant et prépare les cartes hors
  ligne de la V2, mais demande un style sombre et un stockage ; à défaut, (b) avec une clé
  restreinte à l'app. La clé d'un fournisseur reste visible dans le bundle : la restreindre par
  identifiant d'app.
- **Tranché le 2026-12-29** (D96) : (d) **OpenFreeMap**, pour l'app et pour le web : ni clé, ni quota, usage commercial
  admis, données OpenStreetMap. Sans garantie de service : l'adresse du style devra pouvoir changer sans publier l'app
  (à prévoir avant les stores, M7). (c) reste la voie des cartes hors ligne de la V2.

### 8.6 Report des décisions des fondations au §10

- **Constat** : le plan fondations reporte D46 à D60 au §10 au lot 4, après la sync ; l'app en
  `StyleSheet` arrive avant (D90).
- **Tranché le 2026-12-12** (D90 validée) : D56, D57, D58 et D60 avec M0 ; le reste avec F4.

### 8.7 Connexions, propositions et provenance sur le mobile

- **Constat** : D59 et `buddy-connections.md` §2 les excluent de la V1 mobile ; les propositions
  existent depuis et alimentent une cloche sur le web.
- **Options** : (a) hors V1, D59 inchangée (l'app peut créer des propositions par D85, pas les
  recevoir) ; (b) lecture seule de la cloche dans l'app (en ligne) ; (c) boîte complète.
- **Recommandation** : (a) pour la V1. (b) serait une phase après M8, avec les notifications push.

### 8.8 Publication publique pendant la bêta fermée

- **Constat** : avec `REGISTRATION_ENABLED=false`, un utilisateur des stores ne peut pas créer de
  compte ; la revue Apple risque un refus pour fonctionnalité minimale.
- **Options** : (a) TestFlight externe et test fermé Play tant que l'inscription est fermée,
  publication publique ensuite ; (b) publication publique avec un compte de démonstration et un
  message « inscription sur invitation ».
- **Recommandation** : (a) (D87). M8 attend l'ouverture de l'inscription.

### 8.9 Tests de bout en bout natifs (Maestro)

- **Options** : (a) aucun en V1, checklist manuelle (plan fondations §4) ; (b) Maestro en local
  sur les parcours critiques (connexion, saisie hors ligne, conflit), hors CI.
- **Recommandation** : (a) jusqu'à M6, puis (b) en local seulement si la checklist manuelle devient
  trop longue ; Maestro est un outil, pas une dépendance de l'app, mais il demande une décision.

### 8.10 Build de release : local ou EAS cloud

- **Options** : (a) `eas build --local` (D56, aucune donnée de build chez Expo) ; (b) EAS Build
  cloud (pas de Xcode à maintenir, quota gratuit limité, certificats gérés par Expo).
- **Recommandation** : (a) par défaut ; (b) si la chaîne Xcode locale devient un frein. Les deux
  utilisent le même `eas.json`.

### 8.11 Politique de confidentialité

- **Constat** : `/privacy` était un placeholder ; les stores exigent une URL publique. Première version rédigée le 2026-12-29
  (`PrivacyPage.tsx`), publiée après relecture du porteur.
- **Recommandation** : rédiger la notice complète (carnet, mise en relation, app mobile) en amont
  de M7, dans une PR web dédiée, relue par le porteur. Bloquant pour M7.

### 8.12 Compatibilité de MapLibre React Native avec le SDK 58

- **Constat** : v11.5.2 ne déclare pas de compatibilité avec SDK 58 ni RN 0.88.
- **Recommandation** : vérifier en M0 (dev build Android et iOS avec le plugin) ; en cas d'échec,
  reporter la carte (M4) sans bloquer le reste, et signaler l'écart avec D56.

## 9. Outillage à créer

À créer dans `.claude/skills/` (projet), chacun relu par le porteur avant usage :

| Outil                     | Quand                 | Périmètre                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `offline-sync`            | début de F3, avant 3b | Protocole D-39 à D-45 et D85 : enveloppe, ordre, résultats par enregistrement, conflits, curseur, `full-sync-required`, rebase de l'outbox, purge locale ; règles de test (faux `LocalStore`, scénarios `test:db`) ; s'applique à `apps/api/src/modules/sync`, `packages/client/src/sync` et `apps/mobile/src/features/sync`.  |
| `implement-native-screen` | après la phase D      | Équivalent mobile d'`implement-screen` : lire `apps/mobile/design/` (spec, captures, mockups en lecture seule), mapper vers les composants, tokens du paquet, rôles d'accessibilité, vérification visuelle sur simulateur (capture `xcrun simctl io` et `adb exec-out screencap`). Délègue le code à `react-native-developer`. |
| `mobile-release`          | début de M7           | Checklist stores : identifiants, versions, icônes, manifeste de confidentialité iOS, fiches App Privacy et Data safety, suppression du compte, compte de démo, vérification SQLCipher et sauvegardes sur build signé, commandes `eas build --local` et `eas submit` (lancées par le porteur).                                  |

Manques assumés, sans outil à créer : `test-runner-fixer` (les agents développeurs corrigent leurs
tests), `typescript-pro` (remplacé par `general-purpose` et `developing-typescript`), audit de
performance mobile (mesure manuelle en M6). `code-reviewer` est remplacé par
`frontend-toolkit:reviewing-code` ; la commande utilisateur `/review`, qui le cite encore, est à
mettre à jour hors du dépôt.

## 10. Risques, dette assumée, hors périmètre

### 10.1 Risques

Ceux du plan fondations §8.1, plus :

- **Design en retard** : sans maquettes, M1 à M5 s'arrêtent. Parade : D démarre avec F1.
- **SDK 59** pendant le projet (§8.4).
- **Revue des stores** : refus pour fonctionnalité minimale ou suppression du compte jugée
  insuffisante (§8.8, M5).
- **Données de santé hors de l'appareil par le moteur de carte** : aucune donnée de plongée, mais
  les zones consultées partent chez le fournisseur de tuiles (§8.5).
- **Une seule personne** : chaque phase se termine par une PR mergeable, pour qu'une pause ne
  laisse rien à moitié.

### 10.2 Dette assumée

Celle du plan fondations §8.2, plus : pas de crash reporting en bêta (§8.2) ; pas de test natif
automatisé (§8.9) ; un correctif demande un nouveau build (pas d'OTA).

### 10.3 Hors périmètre de la V1 mobile

Ceux du plan fondations §8.3, plus : réception et acceptation des propositions, connexions et
invitations par QR (lecture d'un QR depuis l'app comprise), cloche et notifications push, statistiques et
dashboard, gestion des binômes, changement de mot de passe, thème clair.

## 11. Sources

Vérifiées le 2026-12-12 :

- Expo, changelog et SDK 58 : https://expo.dev/changelog, https://expo.dev/changelog/sdk-58
- Versions épinglées par le SDK 58 : https://raw.githubusercontent.com/expo/expo/sdk-58/packages/expo/bundledNativeModules.json
- `jest-expo` 58 : https://raw.githubusercontent.com/expo/expo/sdk-58/packages/jest-expo/package.json
- Template du SDK 58 (TypeScript `~6.0.3`) : https://raw.githubusercontent.com/expo/expo/sdk-58/templates/expo-template-default/package.json
- React Native (0.88, 0.89) : https://reactnative.dev/blog
- expo-sqlite et SQLCipher : https://docs.expo.dev/versions/latest/sdk/sqlite/
- Tests (Jest 30, RNTL ≥ 14) : https://docs.expo.dev/develop/unit-testing/
- MapLibre React Native : https://maplibre.org/maplibre-react-native/docs/setup/expo, https://github.com/maplibre/maplibre-react-native/releases

Et les sources du plan fondations §8.4 (stores, CARTO, Hermes, pnpm, SecureStore).

## 12. Mises à jour documentaires

- **Avec ce plan** : `ARCHITECTURE.md` §11, point « App mobile », pointe vers ce plan. Rien au §10.
- **Validation du 2026-12-12** : D89 et D90 validées ; D85 à D88 et D-54 passent de « proposée »
  à « validée » dans ce plan à mesure que le porteur les tranche. Les décisions validées entrent au §10 et dans `docs/data-model/decisions.md` avec la phase qui les applique.
- **M0** : `apps/mobile/CLAUDE.md` (créé) ; `CLAUDE.md` (commandes mobiles, exception
  `StyleSheet`) ; `ARCHITECTURE.md` §1 à §3, §5, §10 (D56, D57, D58, D60, D88, D90).
- **F4** : le reste de D46 à D60 et D-39 à D-45 (plan fondations §3, lot 4).
- **Chaque phase M** : `ARCHITECTURE.md` §2 (arborescence), §8 (tests), §11 (écarts et dette) ;
  `apps/mobile/CLAUDE.md`.
- **M8** : ce plan passe au statut « terminé » ; le point « App mobile » du §11 est soldé.
