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
8. **Ne jamais deviner un visuel** : lire `apps/mobile/design/` (maquettes de la phase D, et
   `critique.md`) ; sans maquette, demander. Pour implémenter un écran : skill
   `implement-native-screen` (`.claude/skills/`).
9. **Le protocole de sync vit dans `packages/client`** (Vitest) : l'app ne fait que l'adaptateur
   `LocalStore` (expo-sqlite) et l'orchestration.
10. **Ne jamais toucher `apps/web` ni `apps/admin`** : un besoin côté web passe par une autre PR.

## Code

- Pas de `any`, pas de `@ts-ignore`, pas de `as` de confort ; exports nommés (seul `export default` :
  les fichiers de route, imposé par Expo Router). Alias `@/` → `src/`. `@e-deep/shared` en
  `import type` seulement.
- Styles : `StyleSheet.create` et valeurs de `@/theme/theme` (`theme`, `textVariant`, et pour les
  valeurs natives `nativeTextVariant`, `theme.size`, D92) ; aucun
  `style={{…}}`, aucun littéral de couleur hors `src/theme/` et `app.config.ts` (ESLint, D58).
  ESLint n'attrape que l'hexadécimal, `rgb()` et `hsl()` : couleurs nommées, tailles et
  espacements en dur sont refusés en revue.
- Aucun `console.*`, aucune donnée personnelle ou de santé dans un log ni un message d'erreur (§9).
- Dates : formateurs de `@e-deep/client/format` ; une date et une heure viennent de **deux**
  `Intl.DateTimeFormat`, jamais d'un seul : la jointure diffère entre Hermes sur iOS (« à ») et
  Node ou Chrome (« , ») (constat de `/_dev/intl`, M0).
- Accessibilité : rôle, nom et état sur chaque élément interactif, cibles ≥ 44 pt / 48 dp
  (`theme.hitTarget` : 44 pt sur iOS, 48 dp sur Android), `allowFontScaling` laissé actif, cartes regroupées, ordre de lecture = ordre
  visuel.
- Code et commentaires en anglais ; texte vu par l'utilisateur en français.
- Écran de développement : `src/app/_dev/` ; son implémentation se charge sous `if (__DEV__)` (ou
  `__DEV__ ? … : null`) pour être absente des builds de release, et la route refuse toute variante
  autre que `development`.

## Données sur l'appareil (D57)

- **SQL et SecureStore seulement par `src/shared/lib/{db,localStore}/` et
  `src/shared/lib/secureStore/`** : aucun fichier hors de `db/` et `secureStore/` n'importe
  `expo-sqlite` ni `expo-secure-store`.
- `secureStore/` : token de session, clé de base, id du plongeur courant et verrou (`session.lock` : session
  expirée, données gardées), chacun écrit en
  `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` ; une valeur mal formée lève une erreur, jamais remplacée en
  silence ; aucun message d'erreur ne contient de valeur. La clé : `readDatabaseKey`,
  `drawDatabaseKey` (32 octets, en mémoire seulement) et `writeDatabaseKey`.
- `db/database.ts` : une base `diver-<uuid>.db` par plongeur (id en UUID minuscule, sinon refusé),
  `PRAGMA key` en premier, refus (`DatabaseNotEncryptedError`) si `PRAGMA cipher_version` est vide,
  lecture de `sqlite_master`, puis WAL, clés étrangères et migrations ; dossier exclu de la sauvegarde iCloud
  avant l'ouverture. Seul SQLITE_NOTADB (code 26, `isNotADatabaseError` de `db/sqliteError.ts`)
  devient `DatabaseKeyMismatchError` ; tout autre échec SQLite (occupé, verrou, I/O, disque plein)
  passe tel quel et n'entraîne jamais de purge.
- Clé absente : tirée en mémoire, contrôle complet avec elle, **écrite seulement après la dernière
  instruction SQL** (un échec n'en laisse aucune) ; un échec d'écriture ferme la base
  (`SecureStoreError`). Un fichier sans clé (purge interrompue, Keystore invalidé :
  expo-secure-store lit `null` et efface l'entrée sur Android) est supprimé et rouvert **une fois**
  avec la même clé (suppression impossible : `UnreadableDatabaseResetError`). Une clé stockée qui
  ne lit pas le fichier n'est jamais remplacée (`DatabaseKeyMismatchError`).
- `db/migrations.ts` : un script par version (`PRAGMA user_version`), chacun dans sa transaction ; un
  script livré ne se modifie jamais, un changement en ajoute un. Base plus récente que l'app :
  `DatabaseTooRecentError`, ni lue ni purgée. Une ligne = colonnes clés (`*_key`, id en minuscules)
  et enregistrement complet en JSON (`record`) ; aucune clé étrangère : l'adaptateur fait la cascade.
- `db/transaction.ts` : `inTransaction(connexion, travail)`, seule façon d'ouvrir une transaction :
  une file par connexion, jamais imbriquée. Une lecture passe aussi par elle, sinon elle voit les
  écritures en cours. `withExclusiveTransactionAsync` est interdit : il ouvre une seconde connexion
  sans `PRAGMA key`.
- `localStore/` : `createSqliteLocalStore(connexion)`, sans règle de protocole. Ses tests jouent les
  mêmes scénarios sur le faux en mémoire de `@e-deep/client/testing` et sur le SQLite de Node
  (`testing/nodeConnection.ts`, `node:sqlite`) ; SQLCipher se vérifie sur `/_dev/db` (« Base
  locale »). Ligne illisible : `MalformedLocalRowError`, sans citer de valeur.
- `localStore/storedProfile.ts` : le profil minimal (`toStoredProfile` : id, prénom, nom, email,
  niveau, consentement, onboarding), dans la base chiffrée seulement ; nom et email absents d'un profil plus ancien. Illisible = absent, redemandé à
  l'API.
- `localStore/logbook.ts` : lecture du carnet (plongée, site, binômes) et **numéro de plongée**, calculé
  en SQL dans l'ordre de l'API (instant, puis id, D26) ; exposé par `session.logbook`. Une feature
  n'écrit jamais de SQL. `LocalDive.unsent` : ce que le serveur n'a pas (`waiting`, `to-fix`, `refused`,
  `changed-elsewhere` = brouillon de conflit) ; `toFix` : les champs refusés ; `isServed` : le serveur en a une
  version où revenir ; `missingBuddyIds` : membres que l'appareil n'a plus, lus aussi dans la version refusée
  (supprimer un contact le retire des plongées locales) ; `site: null` = site pas encore reçu, entre un conflit et le
  pull suivant : une ligne manquante ne doit jamais rendre tout le carnet illisible.
- **Écriture locale** : `saveDiveLocally`, `deleteDiveLocally` et `abandonDiveLocally` (`@e-deep/client/sync`), sur
  `session.localWrites`, jamais sur `session.store` (réservé à la sync) : lignes et outbox en une
  transaction. `localWrites` refuse (`ConnectionClosingError`, tout est annulé) dès qu'une déconnexion ou une session
  expirée commence : garder la saisie dans ce cas. Ensuite `useSync().sendLocalWrite()`, qui relit le
  carnet et envoie : sa promesse se résout une fois le carnet relu, sans attendre l'envoi.
- `localStore/formDrafts.ts`, par `session.drafts` : brouillons du formulaire (`form_drafts`), un par clé
  (`NEW_DIVE_DRAFT`, `editDraftKey(id)` par plongée modifiée, avec la version dont la saisie est partie) ; format et contrôle dans `@e-deep/client/dive-form`. Un
  brouillon illisible, trop vieux, de création déjà dans le carnet ou de modification d'une plongée disparue
  est supprimé à la lecture d'un brouillon, quel qu'il soit.
  Pas compté dans `countUnsynced`.
- `query/queryClient.ts` : cache TanStack en mémoire seulement. Toute requête qui lit la base locale a
  une clé qui commence par `LOCAL_DATA`, avec l'id du plongeur : relue après chaque cycle de sync.
- **Verrou de purge** : pendant `purgeLocalData()`, `openDiverDatabase` est refusé
  (`DatabasePurgingError`) ; la base se ferme après la transaction en cours, et toute transaction
  demandée ensuite est refusée (`ConnectionClosingError`) : une sync en cours n'écrit plus rien. Une
  feature n'ouvre jamais la base : elle reçoit `session.store`.
- `db/purge.ts` : `purgeLocalData()`, une seule à la fois (un appel pendant une purge reçoit
  celle-ci), **dans cet ordre** : verrou, token (`clearToken()`), base fermée, cache TanStack
  vidé, base supprimée, ainsi que tout autre `diver-*.db` (`storedDatabaseDivers()` : fichier dont l'id et la
  clé sont perdus), puis id du plongeur et clé (en dernier : une purge interrompue retrouve la
  base). `closeLocalData()` ferme la base et vide le cache sans rien supprimer. Le cache de tuiles (`shared/lib/mapCache.ts`) est vidé après les bases et avant la clé ; son échec fait échouer la purge. `switchDiver()` (purge si un autre plongeur se connecte, ou si une clé
  est stockée sans id de plongeur ; supprime les bases orphelines), à appeler avant d'écrire le nouveau
  token et après l'accord du plongeur (« Session »). `hasLeftoverData()` :
  id du plongeur ou clé stockés (mal formés compris).
- `devicePrivacy/` : `prepareDevice()` au démarrage, derrière `DeviceGate` dans le layout racine :
  marqueur de réinstallation (`Paths.document/.e-deep-installed`, absent = SecureStore vidé ; exclu
  de la sauvegarde à chaque lancement) puis sélecteur d'apps masqué (flou `expo-screen-capture` sur
  iOS, aperçu des récents masqué sur Android 13+, captures autorisées). Un échec bloque l'app sur
  « Démarrage impossible ».
- `app.config.ts`, `ANDROID_BLOCKED_PERMISSIONS` : 6 permissions retirées du manifeste
  (`tools:node="remove"`) sur toutes les variantes (fenêtre superposée, médias, stockage externe,
  localisation de MapLibre, inutile à la carte). `DETECT_SCREEN_CAPTURE` reste :
  permission normale accordée à l'installation, exigée sur Android 14+ par le module
  expo-screen-capture (callback enregistré au lancement, sans `catch`) ; bloquée, l'app plante.
- `app.config.ts`, `withDarkTheme` : le thème Android généré suit sinon le réglage clair ou sombre du téléphone, et les alertes et
  sélecteurs du système s'affichent en clair. `CFBundleLocalizations: ['fr']` : le français est la seule langue de l'app.
- **`modules/device-privacy/`** : module Expo local (Swift, Kotlin), autolié depuis `./modules`.
  `excludeFromBackup` (iOS), `hideRecentsPreview` (Android). Tout changement dedans demande un
  nouveau dev build. En test, `jest.mock('<chemin>/modules/device-privacy')` charge son
  `__mocks__/` : sans lui, le test échoue sur le module natif introuvable.
- `/_dev/db` (variante `development`, **déconnecté seulement** : sinon « Déconnecte-toi pour
  utiliser cet écran. ») : version SQLCipher, contrôle de la base locale
  (`checkLocalStore`), dossier, exclusion de la sauvegarde, bouton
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
  (`DatabaseNotEncryptedError` = refus), `writeToken`, `clearLock`. Tout échec après le login révoque le
  token puis purge, sauf sur les données verrouillées du même plongeur : elles restent verrouillées,
  et ne sont purgées que si rien ne pourra les relire (id ou clé mal formés, clé d'une autre base).
- **Session expirée** (`session/sessionLock.ts`) : un 401 ne purge pas. `lockSession()` écrit le verrou,
  **puis** efface le token (sans verrou ni token = purge à finir), compte les modifications non
  synchronisées (`localStore/unsynced.ts`), ferme la base et vide le cache. État : `signed-out` avec
  `lock`. Au lancement, le verrou se lit avant le token ; un token resté là est effacé et révoqué ; clé
  ou id absents = purge. Verrou impossible à écrire : le token reste et vaut verrou.
- **Autre plongeur sur des données verrouillées** : `signIn` demande l'accord (`confirmDiverChange`) avant
  `switchDiver` ; un refus révoque la nouvelle session et ne change rien.
- Alertes avant toute perte (`features/auth/dataLossAlerts.ts`, écrans 53, 72, 75) : nombre de
  modifications perdues, ou message sans nombre s'il est inconnu. `eraseDevice()` : « Effacer les
  données de cet appareil », sur la connexion. Toute écriture locale compte dans `countUnsynced`.
- `session/sessionLock.storage.test.ts` : les vrais modules de stockage, arrêtés après chaque écriture
  SecureStore. Le compléter à tout changement d'ordre.
- Démarrage (sans verrou) : pas de token → connexion, après une purge (échec ignoré, retentée au lancement
  suivant) si `hasLeftoverData()` ; token → base du plongeur stocké, dont le profil connecte
  **aussitôt, sans réseau** ; sans profil lisible → `GET /api/me` d'abord ; 401 ou token mal formé → session
  expirée ; token sans
  id de plongeur, plongeur différent de l'id stocké, id ou clé mal formés, ou clé qui ne la lit
  pas (NOTADB) → révocation du token (au mieux, 3 s) puis purge, déconnecté ; réseau ou 5xx →
  « Connexion impossible » (token gardé, réessayer ou se déconnecter) ; autre échec local
  (SecureStore, SQLite, app construite sans SQLCipher) → « Données illisibles » (token gardé, réessayer ou se déconnecter). Aucune
  identité n'est gardée hors de la base chiffrée (D56).
- `session.check()` : `GET /api/me` avant chaque cycle de sync ; met `me` et le profil stocké à
  jour, révoque et purge si le token est celui d'un autre plongeur. Hors ligne, une session révoquée
  reste lisible jusqu'au retour du réseau (choix du porteur, 2026-12-22).
- **Déconnecté seulement sur preuve** (`purgeSession()`) : la purge a réussi, ou, après son échec,
  une relecture réussie du token rend exactement `null`. Sinon (`SignOutError`) : une déconnexion
  demandée laisse connecté avec « La déconnexion n'a pas abouti. Réessaie. », bouton toujours
  actif ; une purge imposée (token d'un autre plongeur, données inutilisables) bloque sur « Déconnexion inachevée »
  (`unavailable`, `sign-out`), dont « Réessayer » purge à nouveau, sans jamais recharger la session.
- Toute purge d'une session que l'API n'a pas terminée révoque d'abord son token
  (`logout(token).catch(() => undefined)`). Jamais de token dans une erreur.
- `signOut` : lecture du token (échec = `SignOutError`, rien n'est purgé ; mal formé = rien à
  révoquer), `POST /api/mobile/auth/logout` au mieux (3 s, échec ignoré), puis `purgeSession()`.
- `signOutEverywhere` (écran 73) : `POST /api/auth/logout-all` d'abord, purge ensuite, sans second `logout` ; un échec ou
  un 401 ne purge rien. Pendant l'appel, `localWrites` refuse avec `WritesPausedError` : la session peut continuer,
  l'écran dit de réessayer (contrairement à `ConnectionClosingError`, muette). Après le 204, purge en échec =
  « Déconnexion inachevée ». `signed-out` porte alors `done`, dit par la connexion jusqu'à la première saisie.
- `deleteAccount` (écran 74) : `DELETE /api/me`, purge entière après le 204 seulement (`done: 'account-deleted'`). Ne passe
  pas `onUnauthenticated` : un `401 invalid-credentials` est un mot de passe refusé. Pendant l'appel, le 401 d'une
  autre requête attend sa réponse. `deletionTrace` classe les échecs ; après `unconfirmed`, un 401 purge au lieu de
  verrouiller (`device-erased`) ; après `failed` (réseau, 500, 503), seulement si le plongeur redemande la suppression. Oublié
  dès que l'API reconnaît la session ou que le plongeur écrit. Tout changement ici : compléter
  `SessionProvider.test.tsx`, « deleting the account ».
- **Étape du compte** (`accountStepOf(me)`, écrans 54 et 71, `features/consent/`) : `me.onboarding` décide seul, jamais
  une comparaison de versions. `(tabs)/_layout` affiche alors `AccountStepScreen` à la place des onglets, et `(app)/_layout` ferme
  les tâches en plein écran (`Stack.Protected`), sauf `delete-account` : **une nouvelle route de `(app)` hors des onglets
  se déclare dans ce groupe protégé**. `(tabs)` reste toujours en bas de la pile : une modale seule n'aurait plus d'écran
  où revenir. `session.grantConsent`
  n'envoie que la version dont le texte est affiché (`isKnownHealthPolicyVersion`) ; `profileVersion` fait redemander
  une vérification partie avant l'accord. Un 403 de la sync le note aussitôt (`session.requireStep`), puis relit `me`.
- `signIn` : une garde `useRef` dans `useSignInForm` ; deux appuis dans le même rendu ne lancent
  qu'un login (un second ouvrirait une session serveur jamais révoquée).
- 401 : tout appel authentifié lit le token par `readToken()` et passe `session.onUnauthenticated`
  (état `signed-in` de `useSession()`) à `createAppApiClient` : session expirée et retour à la
  connexion. Ce rappel est lié à sa session (un 401 arrivé après sa fin, ou
  après une nouvelle connexion, ne fait rien) et plusieurs 401 simultanés ne verrouillent qu'une fois.

## Synchronisation (`src/features/sync/`)

- `SyncProvider`, dans `(app)/_layout`, sous `SignedInGate` : un cycle à la connexion ou au
  lancement, et à chaque retour de l'arrière-plan (`background` puis `active` ; `inactive` seul ne
  compte pas). `useSync()` rend l'état et `refresh()` (tirer-pour-rafraîchir, « Réessayer »).
- `syncController.ts`, sans React : `session.check()`, puis `syncCycle` ; un seul cycle à la fois ;
  relancé une fois si l'app est revenue au premier plan pendant un cycle coupé par le réseau. Ne
  rejette jamais : l'échec est `issue` (`unreachable`, `account-step`, `client-outdated`,
  `throttled`, `failed`). Après un 429, les cycles automatiques attendent `Retry-After`
  (60 s à défaut, 1 s au moins, doublé à chaque 429 de suite jusqu'à 64 s), puis `SyncProvider` en relance un à la fin de l'attente.
- Cycle `'write'` (après une écriture locale) : pendant un cycle, il en demande un autre à la suite (son push
  a pu passer) ; après un 429, il attend comme un cycle automatique.
- `hasLog` : `false` = carnet jamais téléchargé en entier, **ne pas l'afficher** (écran 15) ;
  `undefined` = pas encore lu. Gardé à part (`localStore/downloadMark.ts`) : `lastPulledAt`
  repasse à `null` pendant une resynchronisation complète, qui ne doit pas masquer le carnet. `receivedDives` : plongées reçues pendant le cycle.
- `syncStatus.ts` : l'état de la sync en mots (ligne du carnet) ; « À jour » jamais après un échec, ni
  avec des modifications à envoyer ou bloquées (`logbook.countChanges()`, conflits compris, avis exclus).
  `useRequestedSync` : la sync demandée par le plongeur, et ses annonces (début et succès seulement
  si elle a été demandée, échec toujours).
- Détail de la sync (écran 61) : `features/dives/components/SyncDetailsSheet.tsx`, ouvert par la ligne d'état ;
  `syncDetails.ts` le met en mots, depuis le carnet et `logbook.readUnlistedChanges()` (changements dont la plongée
  n'est plus dans le carnet). Ses totaux doivent rester ceux de `countChanges()`.
- Conflit (écran 62) : `components/ConflictChoice.tsx`, contenu d'une sheet (celle du détail de la sync, ou
  `ConflictSheet` depuis la fiche) ; `logbook.readConflict()` lit ma version, `conflictText.ts` compare **tous** les
  champs de la saisie : un champ ajouté au formulaire s'y ajoute, avec son cas dans `conflictText.test.ts`.
  `useConflictChoice` passe les versions vues (`SeenVersions`) : si elles ont changé, rien n'est écrit.
- Réglages (écran 70, `features/settings/`) : `SyncSection` ouvre la même sheet que le carnet. Les deux onglets sont
  montés ensemble : le carnet annonce les échecs de sync, les réglages non.
- Avis (écran 63) : `LogNotices.tsx`, `noticeText.ts`. Deux sources : `logbook.readLostChanges()`, brouillons de conflit
  dont la plongée n'est plus dans le carnet (supprimée ailleurs, ou `purged`), gardés jusqu'à `dismissLostChange`,
  comptés dans `countUnsynced`, pas dans `countChanges()` ; `logbook.readMergedSites()`, sites fusionnés sur le web
  (table `site_merges`, écrite par la sync), gardés jusqu'à `dismissSiteMerge`, comptés nulle part.
- App trop ancienne (écran 64) : `useUpdateNotice` et `UpdateRequired.tsx`, à la place du Carnet, une fois par
  lancement ; jamais une `Modal`.

## Navigation et écrans

- `(app)/(tabs)/` : onglets natifs (`expo-router/native-tabs`, D91), Carnet, Sites et Réglages ;
  chaque onglet a sa pile et l'en-tête système de `shared/ui/tabStackOptions.ts`. Sur iOS l'écran doit
  défiler avec `contentInsetAdjustmentBehavior="automatic"`, et l'en-tête reste **sans fond** (iOS 26
  cache sinon le grand titre). Le thème sombre des barres vient du `ThemeProvider` du layout racine.
- Une plongée et un site s'ouvrent depuis Carnet et Sites, chacun dans sa pile : l'écran reçoit `tab` et prend ses
  adresses dans `LOG_ROUTES` (`features/dives/logRoutes.ts`), jamais une route en dur. Les onglets sont montés
  ensemble : une annonce ou un message bref attend `useIsFocused()`.
- `(app)/_layout` : pile au-dessus des onglets, pour les tâches en plein écran (`(app)/dives/new`, `(app)/dives/[id]/edit`), en-tête et
  « Annuler » de `shared/ui/modalOptions.tsx`.
- Sheet : `shared/ui/Sheet.tsx`, une `Modal` de React Native (`pageSheet` sur iOS), avec son propre
  `SafeAreaProvider`. Un champ actif dès l'ouverture prend le focus après `onShow` et un délai : sinon
  Android n'ouvre pas le clavier. En test,
  mocker `react-native-safe-area-context` par son `jest/mock`, sinon elle reste vide.
- Menu « … » : `headerMenu()` (`shared/ui/headerMenu.tsx`), du système sur iOS, dessiné par l'app sur Android
  (`Stack.Toolbar.Menu` y demande `@expo/ui`, non installé).
- États lus sur iOS : jamais `checked`, `expanded`, `busy` ni les rôles `checkbox` et `radio` seuls, que React Native dit en
  anglais : `busyState()` (`shared/lib/`), `foldState()` (`features/dives/`), `SegmentedControl`, `ConsentCheckbox`.
- Un élément qui disparaît quand on l'active : déplacer d'abord le focus (`speakFrom`, `pointAt` du formulaire), puis annoncer
  avec `announceForAccessibilityWithOptions(…, { queue: true })`.
- Champ de texte : toujours `NamedTextInput`, jamais `TextInput` seul (rempli, TalkBack n'en dit plus le nom).
- TalkBack ordonne les éléments superposés par leur position, pas par l'ordre de l'arbre (`NewDiveFab`).
- Champs : `shared/ui/Field.tsx` et `fieldText.ts` (nom lu d'un seul tenant) ; mot de passe avec l'œil :
  `features/auth/components/PasswordField.tsx`. Bouton destructif : `variant="danger"`, jamais sur `surface2`.
- Page du web : `openWebPage()` (`shared/lib/`), adresses dans `shared/config/web.ts`. Focus du lecteur d'écran :
  `speakFrom()`.
- Images : `apps/mobile/assets/` (1x à 4x), importées comme un module (`src/assets.d.ts`). Logo : `shared/ui/BrandLogo.tsx`.
  Icônes de l'app et splash natif : `app.config.ts` (D95), à changer avec un nouveau build natif. `shared/ui/StartupScreen.tsx`
  (écran 50) suit le splash : même image, même taille, même fond. Le splash natif reste jusqu'à ce qu'il y ait
  quelque chose à montrer : la session connue (`StartupEnd`), et, connecté, le carnet lu (`LogStartupEnd`, 3 s au plus). Il se
  contrôle sur un build de release. Sur Android 12+, `SplashExitPackage` (module `device-privacy`) retire l'animation de sortie
  d'`expo-splash-screen`, qui faisait clignoter le symbole.
- Connexion (écran 51) : `useSignInForm` rend `alert`, affiché par `AlertBanner`. Un échec y prend le focus du lecteur
  d'écran ; l'attente d'un 429 (`spoken`) est annoncée une fois, jamais à chaque seconde.
- Icônes : `shared/ui/Icon.tsx` (`expo-symbols`), noms de la critique § 3.4 ; toujours décoratives, le
  texte voisin dit la même chose.
  Jamais `SymbolView` directement : sur Android il agrandit l'icône avec le texte, dans une boîte qui la rogne.
- `features/sites/` : `useLocalSiteList` (sites de la base et plongées du carnet, joints en mémoire), `localSites.ts`
  (régions, recherche), `siteText.ts` (textes affichés et lus). Lecture seule : un site se modifie sur le web.
- Carte : `shared/ui/map/` (`BaseMap` enveloppe MapLibre, `mapStyle.ts` contrôle et teinte le style, `camera.ts` les
  calculs) et `features/sites/map/clusters.ts`. Pièges : sur Android, un bouton React Native placé dans un `Marker` ne
  reçoit aucun appui (`onPress` du `Marker` seulement) ; la carte native est masquée aux lecteurs d'écran, donc tout ce
  qu'elle montre a son bouton dans `MarkerButtons`. `LogManager` ne doit rien écrire : ses messages contiennent les zones
  regardées. Toujours `MapAttribution` (D96). `MiniMap` : carte fixe d'une fiche, absente sans réseau. En test, mocker `@maplibre/maplibre-react-native` par
  `@/shared/ui/map/testing/maplibre`, et `@/shared/lib/mapCache` pour qui purge.
- `features/dives/` : `useLogbook` (base locale → `LogbookDive`, la plongée entière), seule lecture du carnet :
  le détail (`components/detail/`) y prend la sienne, sans autre requête. `LogGate` : rien du carnet
  avant le premier téléchargement complet. `diveText.ts` et `detailText.ts` : textes affichés et lus.
  Suppression : `useDeleteDive` (alerte, puis retour au carnet) ; abandon d'une modification refusée :
  `useAbandonChange` ; message bref par `DiveNoticeProvider`, dans
  `(app)/_layout`, qui survit au changement d'écran. `unsentText.ts` : états non envoyés.
  `form/` : `useDiveForm` (règles de `@e-deep/client/dive-form`, brouillon, envoi unique), `formSubject.ts`
  (nouvelle plongée ou plongée modifiée : la plongée est lue une fois, à l'ouverture), `saveDive.ts`,
  `formText.ts` (le nom d'un champ dit tout : valeur, unité, aide ou erreur ; libellé et message sont
  masqués aux lecteurs d'écran), `fieldNodes.ts` (focus et défilement vers un champ).
  Une section par fichier (`components/sections/`), qui reçoit `FormFields` (`formFields.ts`) ; un champ
  numérique se déclare dans `numberFields.ts` (unité, décimales, signe). Choix dans une liste :
  `useChoiceMenu` (`shared/ui/choiceMenu.tsx`). Étape ouverte depuis la recherche d'une sheet :
  `useFirstFocus`, jamais `autoFocus` (sur Android, la fermeture du clavier reprend le focus).
  Recherche, filtres et tri : `useLogbookSelection`, avec les règles du
  web (`@e-deep/client/dives`), en mémoire tant que le plongeur est connecté ; aucun SQL. La barre de
  recherche est de l'app, pas du système (design, § 9). Une action pas encore livrée n'est pas
  affichée (plan de l'app, M1).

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
