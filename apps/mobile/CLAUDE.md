# apps/mobile — guide agent

App compagnon iOS et Android du carnet E-Deep (`@e-deep/mobile`) : Expo SDK 58 en CNG, React Native
0.88, Expo Router, TypeScript strict. Lire d'abord le `CLAUDE.md` racine et **`ARCHITECTURE.md`**
(§4, §5 « exception `StyleSheet` », §9, D56 à D60, D87, D88, D90) ; le plan est
`docs/plans/mobile-app.md`. En cas de conflit entre une skill (ou l'agent `react-native-developer`)
et ces documents : le dépôt gagne, s'arrêter et signaler.

## Règles du dépôt (elles priment sur les habitudes de la skill)

1. **Un seul thème, sombre** (D17) : `userInterfaceStyle: 'dark'`, jamais `useColorScheme`. Polices
   système (D50).
2. **Aucun persister TanStack** : la vérité locale est la base SQLCipher (D56, D57) ; jamais
   AsyncStorage.
3. **Aucune détection réseau** (ni NetInfo ni expo-network) : `focusManager` branché sur `AppState`
   seulement ; la sync part au premier plan, après chaque écriture locale et au tirer-pour-rafraîchir.
4. **Validation par les guards de `@e-deep/client`** (`/guards`, `/contracts`), jamais zod.
5. **`src/theme/` ne fait que convertir `@e-deep/design-tokens`** : une valeur absente s'ajoute dans
   `packages/design-tokens/src/tokens.ts` (validation du porteur), jamais en dur dans l'app.
6. **Routes dans `src/app/`** (D56), fichiers minces : l'écran vit dans `src/features/<domaine>/`.
   Tout fichier de `src/app/` devient une route : aucun test ni utilitaire dedans.
7. **Pas de Maestro ni de Detox en V1** : Jest 30 + `jest-expo` + RNTL, `*.test.ts(x)` à côté du code.
8. **Ne jamais deviner un visuel** : lire `apps/mobile/design/` (maquettes de la phase D) ; sans
   maquette, demander.
9. **Le protocole de sync vit dans `packages/client`** (Vitest) : l'app ne fait que l'adaptateur
   `LocalStore` (expo-sqlite) et l'orchestration.
10. **Ne jamais toucher `apps/web` ni `apps/admin`** : un besoin côté web passe par une autre PR.

## Code

- Pas de `any`, pas de `@ts-ignore`, pas de `as` de confort ; exports nommés (seul `export default` :
  les fichiers de route, imposé par Expo Router). Alias `@/` → `src/`. `@e-deep/shared` en
  `import type` seulement.
- Styles : `StyleSheet.create` et valeurs de `@/theme/theme` (`theme`, `textVariant`) ; aucun
  `style={{…}}`, aucun littéral de couleur hors `src/theme/` et `app.config.ts` (ESLint, D58).
  ESLint n'attrape que l'hexadécimal, `rgb()` et `hsl()` : couleurs nommées, tailles et
  espacements en dur sont refusés en revue.
- Aucun `console.*`, aucune donnée personnelle ou de santé dans un log ni un message d'erreur (§9).
- Dates : formateurs de `@e-deep/client/format` ; une date et une heure viennent de **deux**
  `Intl.DateTimeFormat`, jamais d'un seul : la jointure diffère entre Hermes sur iOS (« à ») et
  Node ou Chrome (« , ») (constat de `/_dev/intl`, M0).
- Accessibilité : rôle, nom et état sur chaque élément interactif, cibles ≥ 44 pt / 48 dp
  (`theme.hitTarget`), `allowFontScaling` laissé actif, cartes regroupées, ordre de lecture = ordre
  visuel.
- Code et commentaires en anglais ; texte vu par l'utilisateur en français.
- Écran de développement : `src/app/_dev/` ; son implémentation se charge sous `if (__DEV__)` (ou
  `__DEV__ ? … : null`) pour être absente des builds de release, et la route refuse toute variante
  autre que `development`.

## Données sur l'appareil (D57)

- **SQL et SecureStore seulement par `src/shared/lib/db/` et `src/shared/lib/secureStore/`** :
  aucun autre fichier n'importe `expo-sqlite` ni `expo-secure-store`.
- `secureStore/` : token de session, clé de base et id du plongeur courant, chacun écrit en
  `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` ; une valeur mal formée lève une erreur, jamais remplacée en
  silence ; aucun message d'erreur ne contient de valeur.
- `db/database.ts` : une base `diver-<uuid>.db` par plongeur (id en UUID minuscule, sinon refusé),
  `PRAGMA key` en premier, refus (`DatabaseNotEncryptedError`) si `PRAGMA cipher_version` est vide,
  lecture de `sqlite_master` (clé qui ne lit pas la base = `DatabaseKeyMismatchError`), puis WAL et
  clés étrangères ; dossier exclu de la sauvegarde iCloud avant l'ouverture.
- `db/purge.ts` : `purgeLocalData()`, une seule à la fois (un appel pendant une purge reçoit
  celle-ci), **dans cet ordre** : token (`clearToken()`), base, puis id du plongeur et clé (en
  dernier : une purge interrompue retrouve la base). Les futurs caches TanStack et tuiles se
  branchent après la base. `switchDiver()` (purge si un autre plongeur se connecte), à appeler
  avant d'écrire le nouveau token.
- `devicePrivacy/` : `prepareDevice()` au démarrage, derrière `DeviceGate` dans le layout racine :
  marqueur de réinstallation (`Paths.document/.e-deep-installed`, absent = SecureStore vidé ; exclu
  de la sauvegarde à chaque lancement) puis sélecteur d'apps masqué (flou `expo-screen-capture` sur
  iOS, aperçu des récents masqué sur Android 13+, captures autorisées). Un échec bloque l'app sur « Démarrage impossible ».
- **`modules/device-privacy/`** : module Expo local (Swift, Kotlin), autolié depuis `./modules`.
  `excludeFromBackup` (iOS), `hideRecentsPreview` (Android). Tout changement dedans demande un
  nouveau dev build. En test, `jest.mock('<chemin>/modules/device-privacy')` charge son
  `__mocks__/` : sans lui, le test échoue sur le module natif introuvable.
- `/_dev/db` (variante `development`, **déconnecté seulement** : sinon « Déconnecte-toi pour
  utiliser cet écran. ») : version SQLCipher, dossier, exclusion de la sauvegarde, bouton
  « Purger », sur le plongeur de développement fixe.

## Session (D51 à D53)

- Client HTTP : `createAppApiClient()` (`src/shared/lib/apiClient/`), seul point d'appel à l'API ;
  le Bearer passe par l'`ApiAuth` de `createApiClient`, jamais par un en-tête écrit à la main (le
  schéma `Bearer` est lu tel quel par l'API) ; jamais de cookie (`credentials: 'omit'`). Base :
  `EXPO_PUBLIC_API_BASE_URL` ; absente ou invalide, ou non `https://` hors `development`
  (`appVariant()`) : `ApiConfigurationError`, aucune requête.
- État : `SessionProvider` (`src/features/auth/session/`), sous `DeviceGate`. `(app)` et `(auth)`
  redirigent selon le statut ; `/_dev/*` restent hors de ces groupes.
- `signIn` : login, guard de la réponse (hors contrat = rien n'est stocké ; si elle porte un token
  bien formé, il est révoqué), puis **dans cet ordre** `switchDiver`, `openDiverDatabase`
  (`DatabaseNotEncryptedError` = refus), `writeToken`. Tout échec après le login révoque le token
  puis purge.
- Démarrage : pas de token → connexion ; token → `GET /api/me` ; 401 → purge ; plongeur différent
  de l'id stocké, valeur stockée mal formée (token, id, clé), base non chiffrée ou clé qui ne la lit
  pas → révocation du token (au mieux, 3 s) puis purge, déconnecté ; réseau ou 5xx → « Connexion
  impossible » (token gardé, réessayer ou se déconnecter) ; autre échec local (SecureStore, SQLite)
  → « Données illisibles » (se déconnecter seulement). Aucune identité n'est gardée hors de la base
  chiffrée (D56).
- Toute purge d'une session que l'API n'a pas terminée révoque d'abord son token
  (`logout(token).catch(() => undefined)`). Jamais de token dans une erreur.
- `signOut` : `POST /api/mobile/auth/logout` au mieux (3 s, échec ignoré), puis `purgeLocalData()`
  **toujours** ; un échec de la purge déconnecte quand même (le token est parti en premier).
- 401 : en M0, seul `GET /api/me` (au démarrage) déclenche `onUnauthenticated`, qui purge et ramène
  à la connexion. Un futur appel authentifié lit le token par `readToken()` et passe
  `session.onUnauthenticated` (état `signed-in` de `useSession()`) à `createAppApiClient` : ce
  rappel est lié à sa session (un 401 arrivé après sa fin, ou après une nouvelle connexion, ne fait
  rien) et plusieurs 401 simultanés ne font qu'une purge.

## Variantes (D88)

`APP_VARIANT` = `development` | `preview` | `production` ; absente ou inconnue = `production`.
`app.config.ts` la pose dans `extra.variant`, lue par `appVariant()` (`src/shared/config/variant.ts`).
`development` : identifiant `.dev`, API du poste en http (`.env.local`, copie de `.env.example`).
`preview` et `production` : HTTPS seulement. Trafic en clair : sur iOS, exception ATS de la seule
variante `development` ; sur Android, autorisé par le seul build debug. `eas.json` n'a pas de profil
`development` : un dev build se fait par `expo run`. Aucun secret dans `EXPO_PUBLIC_*` ni dans le
bundle.

## Interdits sans validation explicite du porteur

- `eas build`, `eas submit`, `eas update` : jamais lancés par un agent (D87) ; donner la commande.
- Ajouter, retirer ou monter une dépendance ; modifier `app.config.ts`, `eas.json`,
  `metro.config.js`, `jest.config.js`, `tsconfig.json`, `eslint.config.js`, `pnpm-workspace.yaml`,
  la CI ; ajouter une permission.
- **CNG** : `ios/` et `android/` sont générés, ignorés par git, jamais commités ni retouchés.

## Commandes (depuis la racine)

```bash
pnpm --filter @e-deep/mobile run start      # Metro (variante development)
pnpm --filter @e-deep/mobile run ios        # dev build iOS (npx expo run:ios)
pnpm --filter @e-deep/mobile run android    # dev build Android
pnpm --filter @e-deep/mobile run lint
pnpm --filter @e-deep/mobile run typecheck
pnpm --filter @e-deep/mobile run test
pnpm --filter @e-deep/mobile run export     # bundles de release iOS et Android (dist/, ignoré)
cd apps/mobile && npx expo-doctor           # après tout changement de dépendance validé
```

## Restitution de chaque changement

Dire **« nouveau build natif nécessaire : oui / non »** et pourquoi : dépendance native, permission,
`app.config.ts`, config plugin, SDK, icône ou scheme = oui ; TS, styles et images seuls = non.
Lister les vérifications restantes sur appareil (iOS, Android, VoiceOver, TalkBack).
