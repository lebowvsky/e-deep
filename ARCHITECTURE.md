# Architecture E-Deep

> **Source de vérité du projet.** En cas de conflit entre ce document et une autre source (skill,
> habitude, doc d'outil), ce document prime. Toute décision qui le contredit doit d'abord le
> modifier, dans la section [Décisions](#décisions).

## 1. Vue d'ensemble

E-Deep est un carnet de plongée numérique : saisie post-plongée, historique, carte. Le projet est
un monorepo pnpm de trois applications et deux paquets internes :

```
          ┌────────────┐      ┌──────────────┐
          │  apps/web  │      │  apps/admin  │     navigateur
          │ (plongeur) │      │ (backoffice) │
          └─────┬──────┘      └──────┬───────┘
                │  HTTP JSON /api/*  │
                └─────────┬──────────┘
                    ┌─────▼─────┐
                    │ apps/api  │  NestJS + TypeORM
                    └─────┬─────┘
                    ┌─────▼─────┐
                    │PostgreSQL │  docker compose (dev)
                    └───────────┘

   packages/shared   : contrats d'API (types seulement), importés par les 3 apps
   packages/client   : code runtime des fronts (transport HTTP, guards), sans React ni DOM
   packages/tsconfig : configs TypeScript de base
```

Phase actuelle : **schéma du carnet de plongée** (entités, migrations, services de synchronisation),
**écrans branchés sur l'API**, en lecture et en écriture de plongée, et **authentification réelle**
(D33 à D45, plan `docs/plans/auth.md`, lots 0 à 8 livrés du 2026-11-20 au 2026-11-27) : session
serveur opaque en cookie, une audience web (plongeur) et une audience admin (staff, TOTP), refus par
défaut, consentement santé versionné, bêta fermée sans email. Routes (toutes sous `/api`, refusées
sans session sauf mention `public`) :

- `GET /api/health` (public) : affichée par les deux fronts ;
- `GET /api/certification-levels` (public) : niveaux actifs proposés à `/welcome` ;
- `GET /api/auth/registration` (public : l'inscription est-elle ouverte, D75),
  `POST /api/auth/register` (public, fermée par défaut : `REGISTRATION_ENABLED`),
  `POST /api/auth/login` et `POST /api/auth/logout` (publiques), `POST /api/auth/logout-all` :
  session web (`apps/web`, `/`, `/login`, `/signup`, `/logout`, `/settings`) ;
- `POST /api/mobile/auth/login` (publique, `@NativeClient`) et `POST /api/mobile/auth/logout`
  (audience `mobile`) : session de l'app mobile en `Authorization: Bearer`, token rendu dans le
  corps (`MobileLoginResponse`), jamais en cookie (lot 2 du plan fondations mobile, D51 à D53). Les lectures sont partagées entre web et mobile ; les écritures en
  ligne restent `web` (le mobile écrit par la sync, D54), sauf `POST /api/auth/logout-all`,
  `POST /api/me/consents` et `DELETE /api/me` ; `GET /api/dashboard` reste `web` ;
- `GET /api/me`, `POST /api/me/onboarding`, `POST /api/me/consents`, `PUT /api/me/password` et
  `DELETE /api/me` : identité, premier lancement, re-consentement, mot de passe et suppression du
  compte (`apps/web`, `/welcome`, `/consent`, `/settings`) ;
- `POST /api/admin/auth/login` (mot de passe + code TOTP) et `POST /api/admin/auth/logout`
  (publiques), `GET /api/admin/me` (staff `support` ou `admin`) : session admin (`apps/admin`,
  `/login`, `/`, `/forbidden`, action `/logout`, page introuvable `*`) ;
- `GET /api/dashboard` : dashboard du plongeur courant (`apps/web`, `/dashboard`) ;
- `GET /api/dives` et `GET /api/dives/:id` : carnet complet et détail d'une plongée du plongeur
  courant (`apps/web`, `/dives` et `/dives/:diveId`, D25) ;
- `POST /api/dives` et `PUT /api/dives/:id` : création et remplacement complet d'une plongée, avec
  son site et ses binômes créés par leur nom (`apps/web`, formulaire `/dives/new` et
  `/dives/:id/edit`, D29) ;
- `DELETE /api/dives/:id` (web, D-43, lot 3a du plan fondations mobile) : supprime une plongée du
  plongeur courant (événement et participation en tombstone, même instant serveur, D-42) et retire
  ses propositions en attente (D85) ; 204, encore 204 une fois supprimée, 404 générique si absente
  ou à un autre plongeur ; pas encore appelée par le web ;
- `GET /api/sync/pull?v=1&cursor=&limit=` (mobile seulement, D54, D-40, lot 3b) : une page du pull
  de synchronisation, lue dans une transaction `REPEATABLE READ` (sites, binômes, événements puis
  participations, budget commun de 500 lignes par défaut, 1000 au plus), tombstones minimales
  (`mergedIntoId` en plus pour un site fusionné), niveaux complets à la première page et quand ils
  changent ; curseur opaque (base64url), fenêtre de 5 s au début d'une session ; `v` obligatoire
  (409 `client-outdated` hors version, avant tout 400), 400 pour un curseur malformé, 409
  `full-sync-required` pour un curseur antérieur à l'horizon de purge, 429 par session (rafale de 60
  puis une par seconde) ;
- `POST /api/sync/push` (mobile seulement, D54, D-39, D-41, D-44, D85, lot 3c) : 1 à 25 changements
  (`site`, `dive`, `dive-delete`), une transaction par enregistrement dans l'ordre, un résultat par
  enregistrement (`applied`, `rejected` avec l'état serveur, `invalid` avec des `fieldErrors`
  préfixés `changes.<i>.record.`, `failed` avec un code métier) ; détection de conflit à la
  microseconde sur `baseUpdatedAt` (le PUT web reste en LWW, D-25) ; une plongée passe par
  `DiveWriteService.writeIn(…, 'sync')`, le chemin du web, et rapproche ses propositions ; v7 exigé
  pour un id créé par le client (`uuid-v7`) ; contrôles dans l'ordre : 429 par session (rafale de 10
  puis une toutes les 6 s), un seul push en cours par plongeur (429, `SyncPushGate`),
  `protocolVersion` (409 `client-outdated`, avant tout 400), profondeur du corps ≤ 16
  (400 `_body: too-deep`), enveloppe (400), horizon de `lastPulledAt` une fois par lot
  (409 `full-sync-required`) ; rien n'est journalisé ;
- `GET`, `POST /api/sites`, `GET`, `PUT`, `DELETE /api/sites/:id` et `POST /api/sites/:id/merge` :
  sites privés du plongeur courant (`apps/web`, `/map`, `/sites/:siteId`, création express du
  formulaire ; D31) ;
- connexions entre plongeurs (D77, D78, lots 1 et 3 de `docs/plans/buddy-connections.md`) :
  `GET /api/me/invite-code`, `POST /api/me/invite-code/rotate`, `PUT /api/me/handle`,
  `GET /api/invites/:token`, `POST /api/invites/:token/accept`, `GET /api/divers/search?handle=`,
  `GET /api/connections`, `POST /api/connections/requests`, `POST /api/connections/:diverId/accept`,
  `DELETE /api/connections/:diverId`, `POST /api/connections/:diverId/contact`, `GET` et
  `POST /api/blocks`, `DELETE /api/blocks/:diverId`, `PUT /api/buddies/:id/link`, `GET /api/buddies`
  (contacts vivants avec `linkedDiverId` et `diveCount`, D83) ; `GET /api/me` expose en plus `handle`
  et `discoverable`. Écrans : `/buddies` et `/invite/:token` (lot 3, D82), `/notifications` et
  `/dives/new?share=` (lot 4, D84) ;
- propositions de plongée (D80, lot 2) : `GET /api/shares`, `GET /api/shares/:id` (pré-remplissage)
  et `POST /api/shares/:id/decline` ; `POST /api/dives` accepte une proposition avec `fromShareId`,
  `site.details` et `linkedDiverId` sur un nouveau contact ; `DiveDetail.sharedBy` donne la
  provenance ;
- cloche (D81, lot 2 bis) : `GET /api/notifications/count` → `{ proposals, connectionRequests }`,
  un seul appel pour le badge (la somme) et le bandeau des demandes de `/notifications`.

Les routes du carnet (`/dashboard`, `/dives…`, `/sites…`), des connexions et des propositions exigent en plus un
profil complet et le consentement santé à la version courante (D37, D38). Côté web, `/` est l'accueil public (D45).

Modèle de données : `docs/data-model/` (`schema.md`, `decisions.md`).

## 2. Arborescence

```
e-deep/
├── apps/
│   ├── api/                      NestJS 12 (CommonJS) + TypeORM 1 + PostgreSQL
│   │   ├── src/
│   │   │   ├── main.ts           bootstrap
│   │   │   ├── configure-app.ts  x-powered-by désactivé, trust proxy, préfixe, ValidationPipe, filtre
│   │   │   │                     d'exceptions (partagé avec l'e2e ; pas de CORS, D34)
│   │   │   ├── app.module.ts     ConfigModule + DatabaseModule + application-modules.ts (liste des modules,
│   │   │   │                     réutilisée par le test d'inventaire des routes)
│   │   │   ├── config/           validation de l'environnement (class-validator)
│   │   │   ├── database/         options DataSource partagées, data-source.ts (CLI), migrations/,
│   │   │   │                     seeds/ (dev-seed.ts + données statiques dev-seed.data.ts, dive-log.data.ts)
│   │   │   ├── cli/              commandes d'exploitation account:create-staff, account:reset-password,
│   │   │   │                     account:reset-totp (mot de passe sur stdin sans écho), purge (D55)
│   │   │   ├── common/           transverse : auth (gardes globaux OriginGuard, JsonBodyGuard, SessionGuard,
│   │   │   │                     NoStoreGuard, AccessMetadataCheck, décorateurs @Public, @Roles,
│   │   │   │                     @Audiences, @NativeClient, @AllowIncompleteProfile,
│   │   │   │                     @CurrentDiverId, AuthContext, DiverId, cookies, crédit de session
│   │   │   │                     (cookie ou Bearer edm_), client-ip), filtres, logging,
│   │   │   │                     database (transformer, upsert, pull), errors (erreurs métier),
│   │   │   │                     sync (règles, SyncSettingsModule, SyncInstant à la microseconde)
│   │   │   └── modules/<domaine>/ un module Nest par domaine : health, dashboard, certification-levels, divers,
│   │   │                         dive-sites, buddies (contacts, GET /api/buddies, D83), sync (pull de
│   │   │                         synchronisation du mobile, curseur, SyncThrottle), dives (agrégat
│   │   │                         événement + participation + palanquée
│   │   │                         + observations ;
│   │   │                         écriture synchronisée DivesService, lecture DivesController + DiveLogService
│   │   │                         + dive-contract.mapper.ts), accounts (compte, /me, onboarding, commandes),
│   │   │                         auth (sessions, login, inscription, mots de passe, limitation, TOTP,
│   │   │                         auth_events), consents (consentement santé), connections (pseudo,
│   │   │                         invitation, connexions, blocages, D77), dive-shares (propositions et
│   │   │                         rapprochement, D80), notifications (compteur de la cloche, D81 : lit
│   │   │                         les tables, n'importe aucun service)
│   │   ├── test/                 tests e2e (supertest), db/ (tests sur PostgreSQL réel)
│   │   └── Dockerfile            image de prod (multi-stage, pnpm deploy --prod, utilisateur node ; §12)
│   ├── web/                      React 19 + Vite 8 + SCSS modules (design system DiveLog)
│   │   ├── CLAUDE.md             règles du design system pour les agents
│   │   ├── design/               handoff : README (spec), screenshots/, mockups/ (lecture seule)
│   │   ├── scripts/              generate-tokens.ts, screenshot.mjs (Playwright), check-public-bundle.mjs
│   │   ├── public/               favicons, apple-touch-icon, og-image (D94) ; marketing/ : aperçu
│   │   │                         produit de l'accueil (WebP)
│   │   └── src/
│   │       ├── app/              App, providers, router + routes.tsx, routes/ (pages), layout/ (AppShell,
│   │       │                     PublicLayout…), logoutRoute.ts (action /logout)
│   │       ├── features/<domaine>/{api,hooks,components,lib} (+ types.ts, mocks/ si besoin)
│   │       │                     api/ : appels, mapping vers le modèle de vue, queryKeys.ts (guards,
│   │       │                     requêtes et clés du carnet, des sites et du dashboard : @e-deep/client) ;
│   │       │                     mocks/ : fixtures de test et forçage ?state= (jamais dans le bundle de dives)
│   │       │                     features/auth : formulaires de connexion, d'inscription, de premier
│   │       │                     lancement, de consentement et du compte ; features/home : accueil public ;
│   │       │                     features/connections (lot 3) : api/ (connectionsApi, queryKeys), hooks/
│   │       │                     (requêtes, actions, page, recherche, invitation), lib/ (suggestion de contact,
│   │       │                     pseudo, messages, focus), components/ (demandes, connexions, blocages, QR,
│   │       │                     pseudo, association à un contact, carte d'invitation), mocks/ (?state=) ;
│   │       │                     pages app/routes/BuddiesPage et InvitePage, layout/InviteLayout (épuré) ;
│   │       │                     features/shares (lot 4) : api/ (sharesApi, queryKeys), hooks/ (boîte, refus,
│   │       │                     pré-remplissage), lib/shareCard, components/ (carte, bandeau des demandes,
│   │       │                     dialogue « Ignorer », états), page app/routes/NotificationsPage
│   │       ├── shared/session/   port authClient (adaptateur HTTP ; faux client des tests et de ?state=),
│   │       │                     meApi, loaders requireSession / redirectIfAuthenticated, endSession,
│   │       │                     authBroadcast, hooks useMe / useCurrentDiver
│   │       ├── shared/{ui,hooks,lib,config}  config/app.ts : APP_NAME, BRAND_WORDMARK (D94),
│   │       │                     drapeaux features / privacy ;
│   │       │                     lib/ : browserApiClient (client de @e-deep/client branché sur le
│   │       │                     navigateur), queryClient.ts (TanStack Query), avatarColor,
│   │       │                     newId (UUIDv7) ;
│   │       │                     diveLog/ et dashboard/ : `queryOptions` du carnet (`GET /dives`, commun
│   │       │                     aux plongées et aux sites) et du dashboard ; sites/ : dépôt HTTP, hooks
│   │       │                     et catalogue des sites (les règles sont dans @e-deep/client/sites) ;
│   │       │                     buddies/ : contacts (`GET /api/buddies`, ids reliés pour la palanquée) ;
│   │       │                     notifications/ : cloche (compteur, NotificationsBell, annonce, D84) ;
│   │       │                     ui/ : dont QrCode,
│   │       │                     Menu, Disclosure, LiveRegion
│   │       ├── test/             setup.ts (Testing Library), TestProviders.tsx (QueryClient neuf par rendu)
│   │       └── styles/           global.scss, tokens/ (_index, _tokens & _vars générés, _mixins)
│   └── admin/                    React 19 + Vite 8 + Tailwind v4 + shadcn/ui
│       └── src/
│           ├── app/              App, providers, router + routes.tsx (/login, /, /forbidden, action /logout,
│           │                     * introuvable), layout/, routes/, access-control/ (garde par loader, canAccess, README)
│           ├── components/ui/    composants shadcn générés (ne pas modifier)
│           ├── features/<domaine>/
│           ├── shared/{ui,hooks,lib}
│           └── styles/index.css  entrée Tailwind + thème shadcn
│   └── mobile/                   app compagnon Expo (SDK 58) + React Native 0.88 (M0 livré,
│       │                         docs/plans/mobile-app.md) ; CNG : ios/ et android/ jamais commités
│       ├── CLAUDE.md             règles de l'app pour les agents (écarts avec les skills RN)
│       ├── app.config.ts         variantes APP_VARIANT (D88), ATS, sauvegardes, plugins
│       ├── eas.json              profils preview, production (D87)
│       └── src/
│           ├── app/              routes Expo Router : (auth)/login, (app)/(tabs)/{dives,settings} (onglets
│           │                 natifs, D91), _dev/* en dev seulement
│           ├── theme/            conversion de @e-deep/design-tokens pour StyleSheet (D58)
│           ├── shared/lib/db/    base SQLCipher du plongeur : ouverture, migrations, transactions, purge
│           ├── shared/lib/localStore/ adaptateur du port LocalStore de la sync (SQL brut), lecture du carnet
│           │                 et numéro de plongée (D26), profil stocké
│           ├── features/sync/    quand la sync part, son état (SyncProvider, useSync)
│           ├── features/dives/   carnet et détail lus dans la base locale (M1)
│           └── shared/, features/ même découpage que le web
├── packages/
│   ├── shared/                   @e-deep/shared : types des contrats d'API
│   ├── client/                   @e-deep/client : code runtime partagé par web et admin (et le futur
│   │                             mobile), en sources TS sans build ni React ni DOM (D47, D48) :
│   │                             ./http (client JSON, fetch et AbortController injectés, cookie ou
│   │                             Bearer), ./guards (guards de réponse), ./session (AuthError,
│   │                             sessionEventOf, safeNext par politique, règles et messages des
│   │                             formulaires d'auth), ./consent (texte du consentement par version),
│   │                             ./format (formatage fr-FR, repli du texte, hash), ./model (types de
│   │                             domaine et valeurs des unions du contrat), ./contracts (guards et
│   │                             requêtes du carnet, du détail, du dashboard et des sites, clés de
│   │                             requête en tuples readonly, sans queryOptions), ./dives (types de vue,
│   │                             sélection, faits, libellés et dates du carnet), ./sites (règles des
│   │                             sites, commandes sur le port SitesRepository), ./ids (uuidv7, aléa
│   │                             injecté : crypto.getRandomValues dans le web), ./sync (protocole du
│   │                             pull : port LocalStore, applyPage, curseur retenu, pullAll, transport
│   │                             et garde de la réponse), ./testing (faux client, fixtures du carnet
│   │                             et des sites, LocalStore en mémoire)
│   ├── design-tokens/            @e-deep/design-tokens : source unique des design tokens
│   │                             (src/tokens.ts, D50), lue par le générateur SCSS du web et par le
│   │                             mobile ; source TS sans build ni dépendance
│   └── tsconfig/                 @e-deep/tsconfig : base.json, react.json, nest.json
├── deploy/                       prod (§12) : docker-compose.prod.yml (caddy + api + db), Caddyfile,
│                                 caddy/Dockerfile (build de web et admin servis par Caddy), .env.prod.example
├── .github/                      workflows/ci.yml (CI + images + CD), workflows/deploy.yml (déploiement),
│                                 actions/setup, dependabot.yml
├── .dockerignore                 contexte des images de prod (ni node_modules, ni dist, ni .env, ni design/)
├── .gitattributes                *.txt text eol=lf (liste des mots de passe compromis, comparée par SHA-256)
├── docker-compose.yml            PostgreSQL 18 de dev
├── eslint.config.js              ESLint flat config unique (toutes les apps)
├── .prettierrc.json              Prettier unique
└── pnpm-workspace.yaml
```

## 3. Stack par app

Versions vérifiées le 2026-11-06. Node **26 LTS** (`.nvmrc`), pnpm **12.18** (`packageManager`).

| Zone          | Stack                                                                                                                                                                                                                                                                                                                                                            |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Racine        | TypeScript ~6.0.3, ESLint 10 + typescript-eslint 8 (type-checked), Prettier 3                                                                                                                                                                                                                                                                                    |
| `apps/api`    | NestJS 12.4 (**CommonJS**), @nestjs/config, TypeORM 1.1 + pg, class-validator / class-transformer, Jest 30 + ts-jest + supertest. Authentification **sans dépendance** : `node:crypto` (Argon2id, SHA-256, HMAC, AES-256-GCM, TOTP), en-tête `Cookie` lu à la main (D33, D35, D42)                                                                               |
| `apps/web`    | React 19.3, Vite 8 (Rolldown), @vitejs/plugin-react 6, sass-embedded, Geist via fontsource, React Router 8 (data mode), TanStack Query 5.107 (D24), Vitest 5 + Testing Library (+ user-event) + jsdom, Playwright (captures)                                                                                                                                     |
| `apps/admin`  | Pareil que web pour React/Vite/tests, plus Tailwind 4.3 (`@tailwindcss/vite`) et shadcn/ui (CLI 4.23, base Radix, preset Nova), React Router 8 (data mode, D42), sans TanStack Query                                                                                                                                                                             |
| `apps/mobile` | Expo SDK 58 (CNG, dev builds), React Native 0.88, React 19.3, Expo Router 58, TanStack Query 5 (lecture de la base locale, cache en mémoire seulement), expo-symbols (icônes système, D91), expo-splash-screen (D95), StyleSheet + `@e-deep/design-tokens` (D58), Jest 30 + jest-expo + Testing Library RN 14 ; base SQLCipher par plongeur et SecureStore (D57) |
| Infra dev     | PostgreSQL 18 (`postgres:18-alpine`) via docker compose                                                                                                                                                                                                                                                                                                          |
| Infra prod    | Docker Compose sur un VPS : Caddy 2.11 (TLS, proxy, statique), image de l'api sur `node:26-alpine`, PostgreSQL 18 (§12)                                                                                                                                                                                                                                          |
| CI            | GitHub Actions (`.github/workflows/ci.yml`) : format, lint et typecheck ; tests ; build et `check:public-bundle` ; `test:db` sur un PostgreSQL 18 jetable. Actions épinglées par SHA, mises à jour par Dependabot                                                                                                                                                |

Ports de dev : API `3000`, web `5173`, admin `5174` (`strictPort`). Chaque front sert l'API sur sa
propre origine : le proxy Vite (`server.proxy` et `preview.proxy`) redirige `/api` vers `:3000`,
`VITE_API_BASE_URL=/api` (D34).

## 4. Conventions

### TypeScript

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`,
  `noUnused*` partout (`packages/tsconfig/base.json`).
- `verbatimModuleSyntax` est activé partout **sauf dans l'API** (voir Décisions D3). À la place,
  l'API s'appuie sur `isolatedModules` et sur les `import type` explicites.
- **Aucun `any`** : la règle `@typescript-eslint/no-explicit-any` est en `error`. On utilise
  `unknown` puis un type guard aux frontières (réponses HTTP, env).
- Pas de `baseUrl` (déprécié en TS 6) : les alias passent par `paths` seul.

### Structure des features

- **API** : un module Nest par domaine dans `src/modules/<domaine>/`, avec ses fichiers
  `<domaine>.module.ts`, `.controller.ts`, `.service.ts`, `.entity.ts` et `dto/`. Le transverse va
  dans `src/common`, la configuration dans `src/config`.
- **Fronts** : `src/features/<domaine>/` regroupe `api/` (appels et guards de réponse), `hooks/` et
  `components/`. Une feature n'importe jamais une autre feature : ce qui est partagé remonte dans
  `src/shared/`. `src/app/` assemble le tout (providers, router, pages, layout).

### Nommage

- Composants React et fichiers de composants en `PascalCase.tsx`, hooks en `useXxx.ts`, le reste en
  `camelCase.ts`. Côté Nest, convention kebab-case (`health.service.ts`).
- Entités TypeORM : fichiers `*.entity.ts` **obligatoirement**, car la CLI les découvre par ce glob.
- Exports nommés uniquement. Les seuls `export default` autorisés sont ceux imposés par un outil
  (configs Vite, DataSource de la CLI TypeORM).

### Imports

- Alias `@/` vers `src/` dans web et admin (tsconfig `paths` + `resolve.alias` de Vite). L'API
  utilise des chemins relatifs.
- `@e-deep/shared` s'importe **uniquement** avec `import type` (jamais `import { type X }`, qui
  laisserait un import à effet de bord et casserait Vite). Deux règles ESLint l'imposent :
  `@typescript-eslint/no-restricted-imports` (`allowTypeImports`) et
  `@typescript-eslint/no-import-type-side-effects`.

### Qualité

- Le lint et le format sont gérés à la racine, avec une seule config pour tout le monorepo. Chaque
  app lance `eslint .`, qui remonte jusqu'à la config racine.
- Pas de Turborepo ni de Nx. Les scripts racine délèguent via `pnpm -r run <script>` ; il faut
  toujours écrire `run`, car avec pnpm 12, `pnpm -r build` est traité comme un `exec`.
- Commits conventionnels (`feat(api): …`, `chore: …`).
- **CI** (`.github/workflows/ci.yml`, sur chaque PR vers `main` et chaque push sur `main`) : quatre
  jobs, `format:check` + `lint` + `typecheck`, `pnpm test`, `pnpm build` +
  `pnpm --filter web run check:public-bundle`, et `pnpm --filter api run test:db` sur un service
  `postgres:18-alpine` jetable (identifiants propres au job). Plus le job `images` (api et caddy
  construites à chaque PR, poussées sur GHCR depuis `main`) et, après un merge, le job `deploy`
  (déploiement continu, §12). Permissions minimales
  (`permissions: {}` puis `contents: read`), actions tierces épinglées par SHA, mises à jour par
  Dependabot (`.github/dependabot.yml`, délai de 7 jours). En local, les mêmes commandes restent à
  lancer avant chaque commit (`CLAUDE.md`).

### Configuration de l'API

Toutes les variables sont validées au démarrage (`src/config/environment.ts`, class-validator) et
documentées dans `apps/api/.env.example`. Une erreur ne cite que le **nom** de la variable (§9.4).

| Variable                  | Valeur                                                                                                                                                                                                                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                | **Obligatoire** : `development`, `test` ou `production` (D44). Le boot échoue sans elle.                                                                                                                                                                                                                       |
| `PORT`                    | `3000` par défaut.                                                                                                                                                                                                                                                                                             |
| `DATABASE_*`              | Hôte, port, utilisateur, mot de passe et nom de la base (partagés avec la CLI TypeORM).                                                                                                                                                                                                                        |
| `ALLOWED_ORIGINS`         | **Obligatoire** : origines nues (sans chemin ni `/` final), séparées par des virgules, acceptées par l'`OriginGuard` quand une requête non sûre n'a pas d'en-tête `Sec-Fetch-Site` (D34). Remplace `CORS_ORIGINS` : il n'y a plus de CORS.                                                                     |
| `TRUST_PROXY`             | Nombre de proxys de confiance pour `trust proxy` (`req.ip`, `req.protocol`), `0` par défaut (dev), de 0 à 10.                                                                                                                                                                                                  |
| `SESSION_COOKIE_SECURE`   | `true` par défaut : attribut `Secure` et préfixe `__Host-` des cookies. Seule la valeur exacte `false` le désactive (dev en http, D34).                                                                                                                                                                        |
| `REGISTRATION_ENABLED`    | `false` par défaut (bêta fermée, D39) : `POST /api/auth/register` répond `403 registration-closed`. Seule la valeur exacte `true` l'ouvre. `GET /api/auth/registration` la transmet au front, qui propose ou non l'inscription (D75) : l'ouvrir ou la fermer ne demande qu'un redémarrage de l'API.            |
| `TOTP_ENCRYPTION_KEY`     | Base64 canonique de 32 octets, clé AES-256-GCM des secrets TOTP du staff (D42). Facultative tant qu'aucun compte staff n'existe ; ensuite, le boot est refusé sans elle ou si elle ne déchiffre pas un secret stocké (`TotpKeyBootCheck`). Toujours exigée par `account:create-staff` et `account:reset-totp`. |
| `INVITE_TOKEN_KEY`        | **Obligatoire** (D78) : base64 canonique d'au moins 32 octets, clé HMAC des tokens d'invitation (QR codes). Une clé par environnement ; la changer invalide tous les QR. Jamais loggée (seul le nom de la variable l'est).                                                                                     |
| `WEB_PUBLIC_URL`          | **Obligatoire** (D78) : origine publique du front plongeur (sans chemin ni `/` final), pour composer l'URL d'invitation `<WEB_PUBLIC_URL>/invite/<token>`.                                                                                                                                                     |
| `SYNC_PURGE_HORIZON_DAYS` | Horizon de purge des tombstones, 90 jours par défaut (D22, D-12).                                                                                                                                                                                                                                              |
| `SEED_PASSWORD`           | **Seed seulement** (`pnpm db:seed`), sans valeur par défaut : mot de passe des comptes `@example.test`, au moins 15 caractères et conforme à la politique (D35, D44). Ni l'API, ni les migrations, ni `test:db` ne la lisent.                                                                                  |

## 5. Stratégie de styles

### `apps/web` : SCSS modules uniquement, design system DiveLog

- Un fichier `Composant.module.scss` par composant. Pas de Tailwind, pas de CSS-in-JS, pas de
  classes utilitaires. Les noms de classes sont en camelCase (le scoping des modules remplace BEM).
  Les classes se combinent avec `cx` (`shared/lib/classNames.ts`).
- **Tokens** : source unique `packages/design-tokens/src/tokens.ts` (paquet `@e-deep/design-tokens`,
  partagé avec le mobile, D50 : couleurs, typo, espacements base 4px, rayons, ombres, motion,
  opacités, breakpoints, layout). `pnpm --filter web run tokens` génère
  `src/styles/tokens/_tokens.scss` (variables Sass `$color-…`) et `_vars.scss` (custom properties
  `--dl-…` sur `:root`). Les fichiers générés ne s'éditent jamais à la main et sont exclus de
  Prettier. Les valeurs calculées en JS (graphes, SVG) importent `@e-deep/design-tokens`. Les
  tokens « TS seulement » (tableaux comme `avatarPalette`) ne sont pas générés en SCSS : une couleur
  qui vient d'une donnée (avatar d'un binôme) passe en style inline, choisie dans la palette.
- `src/styles/` contient :
  - `tokens/_index.scss` : point d'entrée des modules, `@use '@/styles/tokens' as *;` donne accès
    aux tokens et aux mixins ;
  - `tokens/_mixins.scss` (écrit à la main, sans sortie CSS) : `type()`, `overline()`, `card()`,
    `focus-ring`, `hit-target()`, `skeleton()`, `from()` / `until()` (breakpoints **mobile-first**,
    `@include from($bp-tablet)`), `visually-hidden` ;
  - `global.scss` : reset, body, focus visible, keyframes, `prefers-reduced-motion`. Importé une
    seule fois dans `main.tsx`, après les polices.
- **Thème sombre uniquement** (`color-scheme: dark`) : pas de thème clair pour l'instant.
- **Polices** : Geist et Geist Mono, auto-hébergées via `@fontsource-variable/*` (voir D16). Les
  chiffres (KPI, mesures, dates) sont en Geist Mono + `tabular-nums`.
- `@use` / `@forward` uniquement, **jamais `@import`**. Chaque module déclare explicitement son
  `@use` (pas d'`additionalData` global, pour garder les dépendances visibles).
- Flexbox par défaut. Grid seulement si c'est justifié par un commentaire.
- Un seul composant par écran pour desktop et mobile : le responsive passe par le SCSS. Deux
  exceptions, via `useMediaQuery` (`shared/hooks/`), là où le DOM diffère vraiment : sidebar ↔
  drawer, et l'entrée publique (carte d'authentification dans l'accueil à partir de 1024 px, écrans
  dédiés `/login` et `/signup` en dessous ; `apps/web/CLAUDE.md`).
- **Aucune valeur en dur hors tokens** (seules exceptions : `0`, `1px` des bordures fines, `100%`).
  Une valeur manquante s'ajoute dans `packages/design-tokens/src/tokens.ts`.
- Maquettes de référence dans `apps/web/design/` ; vérification visuelle avec
  `pnpm --filter web run screenshot <route> [largeur]` (sortie `apps/web/.screenshots/`, ignorée).

### `apps/admin` : exception Tailwind

- **Tailwind est autorisé uniquement dans `apps/admin`**, parce que shadcn/ui en dépend.
- Il ne doit jamais être installé ni importé ailleurs. Un garde-fou ESLint refuse les imports
  Tailwind dans `apps/web` et `packages`. Vérification : `rg -i tailwind apps/web packages` ne doit
  rien renvoyer.
- Les composants shadcn de `src/components/ui/` sont générés par la CLI et **ne se modifient pas** :
  on les wrappe (ex. `StatusBadge` autour de `Badge`). Ils sont exclus de Prettier, et la règle
  `react-refresh/only-export-components` est désactivée pour eux seuls.
- Le thème généré a été adapté : pile de polices système au lieu de Geist, `prefers-color-scheme`
  au lieu de la classe `.dark`, et prise en compte de `prefers-reduced-motion`.

### `apps/mobile` : exception `StyleSheet` (D58)

- **`StyleSheet.create` est autorisé uniquement dans `apps/mobile`** : React Native n'a ni CSS ni
  SCSS. Les valeurs viennent de `@e-deep/design-tokens`, converties par `apps/mobile/src/theme/`
  (seul endroit où un littéral de couleur est admis, avec `app.config.ts`, qui ne peut pas importer
  les tokens) ; aucune couleur, taille ni espacement en dur,
  aucun objet de style en ligne dans le JSX (`style={{…}}`).
- Les valeurs propres au natif (typographie iOS et Android, tailles minimales, cible tactile de 44 pt
  sur iOS et 48 dp sur Android) viennent du groupe `native` des tokens (D92), lu par le thème selon
  la plateforme : `theme.size`, `theme.hitTarget`, `nativeTextVariant`.
- `react-native` est interdit hors `apps/mobile` ; SCSS, Tailwind et `react-dom` sont interdits dans
  `apps/mobile`. Garde-fous ESLint (`no-restricted-imports`, `no-restricted-syntax`) dans le bloc
  mobile de `eslint.config.js` : ils attrapent les objets de style en ligne et les couleurs en
  hexadécimal, `rgb()` et `hsl()` ; les couleurs nommées et les tailles ou espacements en dur se
  contrôlent en revue.
- **Thème sombre uniquement** (D17) : `userInterfaceStyle: 'dark'`, pas de `useColorScheme`.
  Polices système en V1 (D50).

## 6. `packages/shared` : types seulement (phase 1)

- Le paquet `@e-deep/shared` ne contient **que** des `type`, des `interface` et des
  `export type`. Il n'a aucun code runtime, aucun `enum` TS (on utilise des unions de littéraux) et
  aucun build. Son `package.json` expose directement `src/index.ts` via la condition `types`.
- **Pourquoi** : l'API est en CommonJS (compilée par `tsc` via Nest), alors que les fronts sont en
  ESM bundlé par Vite. Un paquet partagé avec du code runtime demanderait un double build CJS/ESM
  ou un bundler. Avec des types seuls, `import type` est effacé à la compilation et le problème
  d'interop n'existe plus. Le paquet reste un simple contrat de compile-time.
- **Garde-fou** : une règle ESLint `no-restricted-syntax` sur `packages/shared` refuse toute
  instruction de niveau supérieur qui n'est pas un type.
- **Contrats actuels** : `auth.ts` (voir plus bas), `health.ts`, `dashboard.ts` (`DashboardResponse`…) et `dives.ts`
  (`DiveSiteRef`, `DiveBuddyRef`, `DiveSummary`, `DiveDetail`, `DiveLogResponse` ; `DiveDetail.sharedBy`,
  provenance d'une plongée enregistrée depuis une proposition, D80), `connections.ts` (D77 ; `BuddyListResponse`, D83),
  `shares.ts` (`ShareSummary`, enrichi par D84, `SharePrefill`, D80), `notifications.ts`
  (`NotificationCountResponse`, D81) et
  `dive-write.ts` (écriture, D29 : `DiveWriteRequest`, `DiveWriteResponse`, erreurs
  `ApiValidationErrorResponse` / `ApiDomainErrorResponse` et `ApiDomainErrorCode`, que l'API
  réutilise pour `DomainError.code`) et `sites.ts` (D31 : `SiteResponse`, `SiteListResponse`,
  `SiteWriteRequest`, `SiteCreateRequest`, `SiteMergeRequest`, unions `SiteType` et `SiteOrigin` ;
  `locality`, `region` et `area` séparés, la zone n'est jamais servie). La région d'un site et sa position (latitude et longitude
  ensemble) sont `null` quand elles ne sont pas renseignées (D-23). `DiveDetail`
  porte à plat tous les champs de l'événement, de la participation et du site (D-13 à D-21 de
  `docs/data-model/decisions.md`) : chaque champ est **présent**, `null` s'il n'est pas renseigné
  (pas de `?`), sauf `observations` (tableau, vide par défaut) et `diverLevel` (toujours en base).
  Types associés : `CertificationLevelRef`, `DiveObservation`, `DiveDetailBuddy` (binôme + niveau
  de sa fiche) et les unions `EntryType`, `TimeOfDay`, `Weather`, `SeaState`, `CurrentStrength`,
  `TankMaterial`, `SuitType`. `DiveSiteRef` ne porte **aucun** de ces champs, `DiveSummary` seulement
  `entryType` et `diveCenter` (poids de la liste D25, mise à l'eau et structure habituelles d'un
  site, D32). Une valeur ajoutée à une union se déploie **front d'abord** (le guard
  rejette une valeur inconnue). Côté API, les
  modèles de lecture n'ont pas de dossier `dto/` : un `*-contract.mapper.ts` convertit les lignes SQL
  vers ces types partagés (pas de validation d'entrée à porter). Les `dto/` class-validator restent
  la règle dès qu'un endpoint reçoit un corps ou des paramètres.
- **Contrat de l'authentification** `auth.ts` (D33 à D45) : `AccountRole`, `StaffRole`,
  `ConsentPurpose`, `HealthPolicyVersion` (`'2026-11'`), `PasswordPolicyFailure`, `OnboardingStatus`
  (calculé par l'API seule), les corps `RegisterRequest`, `LoginRequest` (`rememberMe`),
  `AdminLoginRequest` (`totpCode`), `MobileLoginRequest`, `OnboardingRequest`,
  `ConsentGrantRequest`, `ChangePasswordRequest`, `DeleteAccountRequest`, et les réponses
  `MeResponse`, `AdminMeResponse`, `MobileLoginResponse`, `CertificationLevelListResponse`
  (`CertificationLevelOption[]`). Aucun token dans ces types, sauf `MobileLoginResponse`
  (`{ token, expiresAt, me }`, D51) : le cookie web est opaque et jamais lu par le JS, le token
  mobile (`edm_` + 43 caractères) est gardé par l'app dans le Keychain / Keystore. Une nouvelle
  `HealthPolicyVersion` se déploie **front d'abord**, comme les unions D-14 : le texte du
  consentement (`healthConsentText` de `@e-deep/client/consent`, indexé par version) ne compile pas
  tant qu'il manque.
- **Erreurs** : le corps garde la forme `{ statusCode, code, fieldErrors? }` (D-26), sans jamais
  reprendre une valeur reçue. Validation : `400 validation-failed` + `fieldErrors` (dont
  `fieldErrors.password` : `too-short`, `too-long`, `compromised`, `contains-identity`).
  `ApiDomainErrorCode` (`dive-write.ts`) compte, en plus des codes du carnet : `unauthenticated` et
  `invalid-credentials` (401), `registration-closed`, `onboarding-required`, `consent-required` et
  `forbidden` (403), `email-taken` et `onboarding-complete` (409), `payload-too-large` (413),
  `unsupported-media-type` (415) et `too-many-attempts` (429, avec `Retry-After` en secondes). La
  table `DOMAIN_ERROR_STATUS` (`common/errors/domain-error-http.ts`) est exhaustive par type.
- **Conséquence assumée** : la validation runtime des réponses est écrite côté front (type
  guards). Le client API, les guards génériques, les règles de session et
  d'authentification (`./session` : `AuthError`, `toAuthFailure`, `sessionEventOf`, `safeNext`
  paramétré par la politique de chaque app, règles du mot de passe, contrôles et messages des
  formulaires) et le texte du consentement (`./consent`) vivent dans `@e-deep/client`, en sources
  TS consommées par Vite sans build (lots 1a et 1b du plan
  `docs/plans/mobile-foundations.md`, D47 et D48) : `fetch` et
  `AbortController` sont injectés par chaque app (`shared/lib/browserApiClient.ts`), l'API
  n'importe jamais ce paquet (ESLint). Le port `AuthClient` et son adaptateur HTTP restent dans le
  web (routes de l'audience `web`). Depuis le lot 1c, le paquet porte aussi le domaine :
  `./contracts` (guards et requêtes de `GET /dives`, `GET /dives/:id`, `GET /dashboard` et
  `/api/sites`, conversion `SiteResponse ↔ Site`, clés de requête), `./model` (types de domaine
  et valeurs des unions, nouveau sous-chemin qui complète la liste de D47), `./dives` (types de
  vue, sélection, faits, libellés et dates du carnet), `./sites` (règles et commandes des sites,
  port `SitesRepository`), `./format` (formatage `fr-FR`, repli du texte, hash) et, depuis le
  lot 1d, `./ids` (`uuidv7(now, fillRandom)`, aléa injecté : `crypto.getRandomValues` dans le web,
  `shared/lib/newId.ts`). Restent dans le
  web : les `queryOptions`, la lecture et l'écriture de la sélection dans l'URL
  (`features/dives/lib/divesSearchParams.ts`), les conversions vers le modèle de vue du carnet, du
  détail et du dashboard et le catalogue des sites (la couleur d'avatar reste dans le web :
  `avatarColorOf` lit `avatarPalette` dans `@e-deep/design-tokens`), l'adaptateur HTTP des sites.
  `promiseCache`, `ErrorBoundary`, `useHealth` et les autres copies entre web et admin ne sont
  dans aucun des lots 1a à 1e : leur factorisation reste à planifier.

## 7. Base de données et migrations

- PostgreSQL 18 en dev via `docker-compose.yml`. Les identifiants viennent du `.env` racine, le
  port est lié à `127.0.0.1` uniquement et un healthcheck `pg_isready` est configuré. Le volume
  nommé `db-data` est monté sur `/var/lib/postgresql` (nouvelle convention de l'image 18).
- **`synchronize: false`, toujours, dans tous les environnements.** Le schéma ne change que par
  migrations, et `migrationsRun: false` : on les lance explicitement.
- `src/database/database.options.ts` est la **seule** source des options de connexion. L'app
  (`TypeOrmModule.forRootAsync`) et la CLI (`src/database/data-source.ts`) l'utilisent toutes les
  deux, ce qui évite toute dérive entre elles. Seul le serveur HTTP y ajoute ses délais de session
  (`src/database/server-data-source.options.ts`) : `statement_timeout` 15 s,
  `idle_in_transaction_session_timeout` 30 s ; migrations, purge, seed et commandes CLI n'en ont
  aucun (même rôle en base).
- La CLI TypeORM tourne sur le **code compilé** (`dist/database/data-source.js`) : les scripts
  `migration:*` font `nest build` d'abord. On évite ainsi ts-node, et les décorateurs sont
  correctement compilés. L'env est chargé avec `process.loadEnvFile()` (natif Node, pas de dotenv).
- Commandes (depuis la racine) :
  - `pnpm migration:run` / `pnpm migration:revert`
  - `pnpm migration:generate src/database/migrations/<Nom>` (diff entités ↔ base)
  - `pnpm migration:create src/database/migrations/<Nom>` (squelette vide)
- Les migrations générées sont exclues de Prettier, car elles gardent le format de la CLI. Elles
  restent lintées.
- **Migration initiale** `InitDiveLogSchema` : 7 tables (`certification_levels`, `divers`,
  `dive_sites`, `buddies`, `dive_events`, `dive_participations`, `dive_buddies`). Toutes les
  contraintes et tous les index sont **nommés** et déclarés dans les entités (`@Check`, `@Unique`,
  `@Index` avec `where`, `primaryKeyConstraintName`, `foreignKeyConstraintName`), pour qu'un
  `migration:generate` ne produise aucun diff. Le SQL brut ne contient que ce que TypeORM ne décrit
  pas : fonctions et triggers `set_updated_at()` / `touch_participation_on_buddies_change()`, seed
  des 4 niveaux FFESSM, et l'ordre `(propriétaire, id)` des 3 FK composites (TypeORM les génère
  inversées, sans incidence sur le diff).
- **Migration `AddDiveSiteLocality`** : `dive_sites.locality text NULL` (ville ou spot, « Calvi »),
  avec `ck_dive_sites__locality` (1 à 120 caractères après `btrim`). Le front affiche
  « localité · région », ou la région seule (D27).
- **Migration `AddDiveDetailFields`** (champs du détail de plongée, D-13 à D-22 de
  `docs/data-model/decisions.md`), **toutes les colonnes nullables et sans défaut** (`NULL` = non
  renseigné, aucun backfill) :
  - `dive_events` : `entry_type`, `time_of_day`, `weather`, `air_temperature_c`, `sea_state`,
    `current_strength`, `dive_center` (type et conditions, écrits par le seul créateur) ;
  - `dive_participations` : `surface_water_temperature_c`, palier de sécurité
    (`safety_stop_duration_min` + `safety_stop_depth_m`, ensemble ou pas du tout), `is_repetitive`,
    `o2_percent` (mélange `OTHER` seulement), bloc (`tank_volume_l`, `tank_material`,
    `start_pressure_bar`, `end_pressure_bar` ≤ début), combinaison (`suit_type`,
    `suit_thickness_mm`), `weight_kg` ;
  - `dive_sites.area` (mer ou zone, texte libre) ; `buddies.certification_level_id` (niveau courant
    du contact, FK `RESTRICT` non indexée ; jamais lu sur le compte lié) ;
  - table **`dive_observations`** (`participation_id`, `position` 0–49, `label`, `count`), PK
    `(participation_id, position)`, `UNIQUE (participation_id, label)`, FK `CASCADE` : synchronisée
    avec sa participation comme `dive_buddies`, sans horodatage. Le SQL brut ajoute le trigger
    `trg_dive_observations__touch_participation`, qui réutilise `touch_participation_on_buddies_change()` ;
    le `down()` ne supprime pas cette fonction (elle appartient à `InitDiveLogSchema`).

  Listes fermées en `text` + `CHECK` (`modules/dives/dive-detail-lists.ts`, valeurs H-18 validées le 2026-11-17).
  **Écriture** (D-22) : les types d'écriture des services (`DiveEventWrite`,
  `DiveParticipationWrite`, `DiveSiteWrite`, `BuddyWrite`) exigent chaque champ synchronisé, `null`
  compris (`locality` aussi) : un champ omis par un client périmé effacerait la donnée dans
  l'upsert LWW. `upsertDive` remplace les observations dans la transaction de l'agrégat (libellés
  `btrim`, casse conservée ; doublon → `DuplicateObservationError`, plus de 50 →
  `TooManyObservationsError`, rien n'est écrit). Un niveau de binôme inconnu →
  `InvalidReferenceError`. Chaque service d'écriture a une variante `…In(manager, …)` qui écrit
  dans la transaction de l'appelant ; sa méthode publique ouvre la sienne (D29).

- **Migration `AllowDiveSiteWithoutPosition`** (D-23) : `dive_sites.region`, `latitude` et
  `longitude` deviennent **nullables** (site créé par son nom seul), leurs `CHECK` acceptent `NULL`,
  et `ck_dive_sites__position` impose latitude et longitude ensemble ou aucune. Les `CHECK`
  réécrits le sont à la main (le générateur compare les `CHECK` par nom). Le `down()` échoue tant
  qu'un site n'a pas de région ou de position.

- **Migration `AddDiveSiteDetails`** (D31, D-27 à D-30 de `docs/data-model/decisions.md`) :
  `dive_sites.type` (liste fermée), `depth_min_m` / `depth_max_m` (`numeric(4,1)`, min ≤ max),
  `access_notes` (1 à 2 000 caractères), nullables sans défaut ; `created_via` (`quick` | `full`,
  ajoutée nullable, remplie selon la position, puis `NOT NULL`) ; `merged_into_id` (cible d'une
  fusion, tombstone seulement), FK composite réflexive `(owner_id, merged_into_id)` écrite en SQL
  brut dans l'ordre `(propriétaire, id)`, index partiel. Le `down()` perd les valeurs saisies.

- **Migrations de l'authentification** (D33 à D42, plan `docs/plans/auth.md` §2 ;
  `docs/data-model/schema.md`, D-34 à D-38 de `decisions.md`) :
  - **`CreateAuthSchema`** : tables `accounts`, `sessions`, `consents` et `auth_events`,
    **purement additive** (aucune table existante modifiée) ; toutes les contraintes et tous les
    index nommés dans les entités ; le SQL brut se limite au trigger
    `trg_accounts__set_updated_at` (fonction `set_updated_at()` d'`InitDiveLogSchema`). Le `down()`
    supprime les 4 tables (perte des comptes) ;
  - **`AllowIncompleteDiverProfile`** (D36) : `divers.last_name` et
    `divers.certification_level_id` nullables (inscription minimale, niveau saisi à `/welcome`),
    `ck_divers__last_name` réécrit à la main ; `dive_participations.certification_level_id` reste
    `NOT NULL`. Le `down()` échoue tant qu'un profil incomplet existe ;
  - **`AddAccountCreatedAuthEvent`** : type `account_created` ajouté à `ck_auth_events__type`
    (l'inscription était tracée en `login_succeeded`) ; `CHECK` réécrit à la main, `down()` refusé
    s'il reste un tel événement ;
  - **`AddStaffTotp`** (D42) : `accounts.totp_secret text NULL` (secret chiffré) et
    `accounts.totp_last_used_step bigint NULL` (anti-rejeu), `ck_accounts__totp_staff_only`
    (`role <> 'diver' OR (totp_secret IS NULL AND totp_last_used_step IS NULL)`) et type
    `totp_reset`. Un compte staff créé avant elle n'a pas de secret et ne peut se connecter qu'après
    `account:reset-totp`. Le `down()` perd les secrets et échoue s'il reste un `totp_reset`.

- **Migration `AddDiverConnections`** (D-47 à D-50, D77, D78 ; lot 1 de
  `docs/plans/buddy-connections.md`), **purement additive** (D73) : `divers.handle text NULL`
  (`ck_divers__handle` : `^[a-z0-9_]{3,30}$`, `uq_divers__handle`) et
  `divers.discoverable boolean NOT NULL DEFAULT false` (`ck_divers__discoverable_needs_handle`) ;
  tables `diver_invite_codes` (PK `diver_id`, `version > 0`, `token_hash` de 32 octets unique),
  `diver_connections` (paire ordonnée `diver_a_id < diver_b_id` en PK, `status`, `requested_by_id`,
  `accepted_at` posé si et seulement si `accepted`, index `diver_b_id`) et `diver_blocks` (PK
  `(blocker_id, blocked_id)`, distincts, index `blocked_id`), FK `CASCADE` vers `divers`, non
  synchronisées. Le générateur nommait l'unicité de `handle` par un hash : renommée à la main.
  Le `down()` perd les pseudos, codes, connexions et blocages.

- **Migration `AddDiveShares`** (D-51, D80 ; lot 2 de `docs/plans/buddy-connections.md`), **purement
  additive** : table `dive_shares` (`id` `uuidv7()`, `source_event_id` → `dive_events` `CASCADE`,
  `recipient_id` → `divers` `CASCADE`, `status` `pending` | `accepted` | `declined`,
  `result_event_id` → `dive_events` `SET NULL` et seulement si `accepted`, `responded_at` posé si et
  seulement si la proposition a reçu une réponse, `UNIQUE (source_event_id, recipient_id)`), index
  partiel de la boîte `(recipient_id, created_at) WHERE status = 'pending'`, index de la FK
  `recipient_id` et index partiel `result_event_id`. Pas d'expéditeur stocké (créateur de l'événement
  source). Le `down()` supprime les propositions.

- **Commandes d'exploitation** (`src/cli/`, lancées depuis `dist` après `nest build` ; raccourcis à la
  racine : `pnpm account:create-staff`, `pnpm account:reset-password`, `pnpm account:reset-totp`) :
  - `pnpm --filter api run account:create-staff <support|admin> <email>` : crée un compte staff
    (sans plongeur), mot de passe saisi deux fois sur stdin sans écho, secret TOTP généré ;
  - `pnpm --filter api run account:reset-password <email>` : nouveau mot de passe choisi par le
    titulaire (D39, pas d'email en V1), toutes les sessions du compte révoquées ;
  - `pnpm --filter api run account:reset-totp <email>` : nouveau secret TOTP d'un compte staff
    (authentificateur perdu ou compromis), sessions révoquées, événement `totp_reset`.

  `account:create-staff` et `account:reset-totp` exigent `TOTP_ENCRYPTION_KEY` et affichent **une
  seule fois** l'URI `otpauth://` (secret et email), et seulement sur un terminal interactif : une
  sortie redirigée est refusée avant toute écriture. Aucune commande n'affiche ni ne logge le mot de
  passe. `account:reset-totp` répond la même erreur pour un email inconnu et pour un compte plongeur.
  - `pnpm --filter api run purge` (raccourci `pnpm purge`, D55) : lance `PurgeService` une fois et
    n'affiche que ses compteurs ; sans argument ni terminal. En production, un timer systemd la
    lance chaque jour dans le conteneur api (§12).

- **Seed de développement** : `pnpm db:seed` (`src/database/seeds/`, lancé depuis `dist`). Il vide
  les tables du carnet (le référentiel des niveaux est conservé) puis crée 3 plongeurs fictifs, chacun
  avec un **vrai compte** (`marine@example.test`, `lucas@example.test`, `thao@example.test`, D44),
  le mot de passe `SEED_PASSWORD` (obligatoire, sans défaut, vérifié par la politique D35 avant toute
  écriture) et le consentement santé à la version courante. Les comptes staff
  (`account:create-staff`), leurs sessions et leur trace survivent à un re-seed :
  - **Marine Rousseau** : le carnet des maquettes « Mes plongées », soit
    127 plongées aux **dates absolues** (juin 2019 → avril 2026), 23 sites avec localité, région et
    zone (type et profondeurs sur 22 d'entre eux, accès sur la Revellata, rien sur le Kléber), plus « Revellata — Grotte aux Corbs » sans
    position ni plongée (`quick`), 14 binômes dont 2 liés aux autres comptes et 5 avec un niveau, plus 1 plongée supprimée
    (tombstone). Les 6 plongées les plus récentes portent les champs du détail (la dernière avec les
    valeurs de la maquette du détail, espèces comprises) ; la plongée de l'épave du Kléber
    (2024-09-10) n'en a **aucun** (site sans zone, binôme sans niveau), pour le rendu partiel ;
  - **Lucas** et **Thao** : quelques plongées datées par rapport au jour du seed ;
  - **connexions et propositions** (lots 3 et 4) : pseudos `marine_rsu` et `julien_k`, Élise
    connectée mais non associée à un contact côté Marine, une demande reçue de Rémi, une envoyée à
    Sofia, Paul bloqué ; **deux** propositions en attente pour Marine (Lucas à la Pointe de la
    Revellata, son propre site ; Élise au Grand Congloué, nouveau site), les autres propositions
    générées sont marquées refusées.

  Les données sont **fictives** et statiques (`dive-log.data.ts`, `dev-seed.data.ts`), les ids sont
  des UUIDv7 déterministes (les URL des plongées survivent à un re-seed) ; seuls les ids des
  plongeurs viennent de la base. Il passe par les services (mêmes invariants que la
  synchronisation) et il est rejouable (même état final). Il **refuse** `NODE_ENV=production`, toute
  base non locale et une base dont les migrations ne sont pas jouées. Il ne logge que des compteurs,
  jamais un email ni le mot de passe.
  Le chargement d'env hors Nest est partagé (`src/database/load-database-environment.ts`).

- Colonnes `numeric` lues via `common/database/numeric.transformer.ts` (`pg` les renvoie en
  `string`). `updated_at` n'est jamais écrit par TypeORM (`insert: false, update: false`) : seul le
  trigger le pose.

## 8. Tests

| App    | Outil                              | Commande                                                           | Contenu actuel                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------ | ---------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| api    | Jest 30 + ts-jest, supertest       | `pnpm --filter api run test` (unit + e2e), `test:unit`, `test:e2e` | `HealthService`, filtre d'exceptions, transformer, règles de sync, mappings contrat front (détail : numeric → number, `null` conservés, observations triées, niveaux des binômes), `DiveLogService` (propriétaire, numérotation, 404, liste sans champ du détail), validation d'env (`NODE_ENV` obligatoire, défauts de `SESSION_COOKIE_SECURE`, `TRUST_PROXY`, `REGISTRATION_ENABLED`, clé TOTP) ; e2e `/api/health`, `/api/dives`, `/api/dives/:id` (contrat complet, 200, 400, 401, 404, `Cache-Control`) ; écriture : DTO (bornes, null/absent, règles croisées), `fieldErrors`, mapping des erreurs métier, mapper et rejeu, `DiveWriteService` ; e2e `POST`/`PUT /api/dives` (201, 200, 400 par champ, 404, 409, 422) ; sites : DTO, mappers, complétion de fusion, e2e `/api/sites` (201, 200, 204, 400 par champ, 404, 409, 422, `no-store`) ; authentification : `PasswordHasher` (aller-retour, rehash, PHC malformé), `PasswordPolicy` (bornes, NFKC, compromis, identité), liste des mots de passe compromis, `LoginThrottle` (horloge simulée, IP et email indépendants), clé d'IP (`client-ip`), `SessionService`, `SessionGuard` (chaque branche), audience par chemin, cookies, `AuthenticationService`, `OnboardingService`, TOTP (vecteurs de la RFC 6238, chiffrement aller-retour, anti-rejeu), commandes d'exploitation ; e2e `auth`, `me`, `origin.guard`, `json-body.guard`, graphe des modules d'auth et **inventaire des routes** (`route-inventory.e2e-spec.ts` : liste figée des routes publiques, puis 401 `unauthenticated` + `no-store` sans cookie sur toutes les autres) ; connexions et propositions : `DiverActionThrottle`, pseudo (`handle.ts`), token d'invitation, paire ordonnée, DTO d'écriture (`fromShareId`, `site.details`, `linkedDiverId` : facultatifs, `new-only`, `create-only`) ; e2e : inventaire des routes étendu aux contrôleurs `connections`, `dive-shares`, `notifications` et `GET /api/buddies` (401 + `no-store`) ; sync, lot 3a : `SyncInstant` (format strict, ordre à la microseconde), `tombstoneToWrite`, commande `purge` (arguments, ligne de compteurs) ; e2e `DELETE /api/dives/:id` (204, 404 générique, 400, `no-store`, Bearer mobile → 401) et limite JSON (`json-limit.e2e-spec.ts` : 413 `payload-too-large` sans fuite, un seul parseur JSON) ; sync, lot 3b : curseur (aller-retour, chaque refus, recul de 5 s), lecture de la query (`v` avant tout 400, bornes de `limit`, paramètre inconnu, aucun écho), `SyncThrottle`, mapper du pull (clés exactes des tombstones et des lignes, contrôlées à la compilation) ; e2e `GET /api/sync/pull` (`sync-pull.e2e-spec.ts` : cookie web → 401, `no-store`, 429 et `Retry-After`, throttle avant la version, formes des 400 et 409) ; sync, lot 3c : `isUuidV7`, lecture de l'enveloppe du push (`protocolVersion` avant tout 400, 1 à 25 changements, aucun écho), préfixage des `fieldErrors`, seau du push ; e2e `POST /api/sync/push` (26 changements → 400, 413, 415, cookie web → 401, `no-store`, 429 par session)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| api    | Jest 30 + ts-jest, PostgreSQL 18   | `pnpm --filter api run test:db` (projet `db`, hors `test`)         | migrations (noms, colonnes du détail nullables sans défaut, revert de `AddDiveDetailFields` seule puis de toutes), contraintes (dont chaque `CHECK` du détail, `o2_percent`, pressions, palier), triggers (dont observations), cascades (observations à la purge et à l'effacement du compte), services de synchronisation (observations remplacées, doublon et plafond refusés sans écriture, pull, niveau de binôme) et purge, `DiveLogService` (isolation entre plongeurs, tombstones hors numérotation, `locality`, champs du détail, `null` sur une plongée ancienne, `updatedAt`) ; écriture (`dive-write.db-spec.ts`) : transaction unique et rollback, idempotence et POST concurrents, numéro D26, snapshot de niveau au PUT, propriété (404/409/422), interblocage, lien de binôme restauré, site sans position ; sites (`sites-api.db-spec.ts`) : `CHECK` et FK réflexive, isolation, fusion (plongées réaffectées, complétion, chaîne réduite, rollback), redirection d'une plongée vers la cible, sync rejetée sur un site fusionné, suppression refusée / acceptée, idempotence du `POST`, purge avec fusion ; authentification : schéma (`auth-schema.db-spec.ts` : chaque `CHECK`, unicités, cascades, reverts), services (inscription et onboarding atomiques, `revokeAll`, `deleteAccount`, purge des sessions et des `auth_events`), connexion admin (TOTP, rejeu), commandes d'exploitation, contrôle de la clé TOTP au boot, **matrice d'autorisation** (`authorization-matrix.db-spec.ts`, construite depuis l'inventaire des routes, dont une connexion qui n'ouvre rien du carnet et la limitation des recherches) ; connexions (`connections.db-spec.ts` : chaque contrainte, cascades, pseudo, QR et rotation, même 404 pour un token à soi, inconnu, régénéré ou bloqué, recherche exacte, demandes et quota, rupture et blocage qui délient les contacts des deux côtés, lien d'un contact réservé aux connexions acceptées, revert de `AddDiverConnections`) ; propositions (`dive-shares.db-spec.ts` : rapprochement à chaque écriture, refus jamais recréé, écriture `stale`, liste blanche des champs du pré-remplissage, acceptation atomique, rejeux, double acceptation, interblocage, site repris visible sur la carte, règle de lien sur chaque chemin, rupture et cascades, revert de `AddDiveShares`) ; cloche (`notifications.db-spec.ts` : propositions d'un événement supprimé, refusées ou acceptées exclues, demandes envoyées ou acceptées exclues, blocage dans chaque sens, plongeur des deux côtés de la paire ordonnée) ; sync, lot 3a : tombstones horodatées par le serveur (D-42, date du client ignorée, instant gardé), restauration périmée décidée à la microseconde, participation en UUIDv7, suppression (`dive-delete.db-spec.ts` : même instant, idempotence, 404 pour autrui, plongée à moitié supprimée), retrait des seules propositions en attente, commande `purge` (compteurs, pull ultérieur, migrations en attente refusées) ; sync, lot 3b (`sync-pull.db-spec.ts`) : premier pull complet, pagination sous budget commun, cohérence entre tables sous écriture concurrente, tombstones minimales (suppression, fusion avec `mergedIntoId`), fenêtre de 5 s à la microseconde (ligne validée tard relue à la session suivante, pas entre deux pages), horizon (`full-sync-required`), purge puis pull, niveaux servis quand ils changent, isolement entre plongeurs (curseur d'autrui rejoué) ; pull mobile dans la matrice d'autorisation ; push (lot 3c) : rejeu sans doublon (créations, modifications et restaurations rejouées, aucun `updated_at` déplacé), ordre site puis plongée, enregistrement invalide isolé, conflit après un PUT web puis base à jour, création rejouée, `stale-restore`, site fusionné, horizon, session révoquée entre deux lots, `client-outdated`, rapprochement des propositions (création, mise à jour, `dive-delete`, aucun effet d'un rejet), aucune tombstone réécrite par un chemin du push ; push dans la matrice d'autorisation (`identifier-conflict`, `invalid-reference`, `not-found`, `current` jamais d'autrui) |
| web    | Vitest 5 + Testing Library (jsdom) | `pnpm --filter web run test`                                       | `browserApiClient` dans les tests d'API, guards (`HealthResponse`, dashboard, dives), `shouldRetry` et politique réelle de retry, mapping vers le modèle de vue, sélection du carnet dans l'URL (`divesSearchParams`, région non latine comprise), `newId` (UUIDv7 à l'heure courante), `HealthPanel`, `useDashboard` et `useDives` sur `useQuery` (cache, refetch en échec), états de `DivesPage` (région live, vide, erreur et retry avec focus, pages, filtres sans refetch, focus de la pagination) ; client API `post`/`put` et erreurs par champ, `httpDiveRepository` (POST/PUT, repli 409 → PUT, invalidation), `fieldErrorMapping`, bornes du formulaire, aller-retour formulaire → détail sur un faux serveur ; sites : client `delete`, guards et découpage du libellé de région (D-32), `httpSitesRepository`, `useSites`, aller-retour création express → fiche → modification → fusion → suppression (`SitesRoundTrip.test.tsx`) ; session : `meApi`, `httpAuthClient` (chaque code d'erreur, `Retry-After`) et faux client, loaders `requireSession`, `redirectIfAuthenticated` et `requireSignupOpen`, politique `next` du web (`NEXT_POLICY`), `queryClient` (un 401 vide le cache), `authBroadcast`, `endSession`, `draftStore` (clé par plongeur, purge, époque) ; accueil, connexion, inscription, `/welcome`, `/consent`, `/settings` (formulaires, `fieldErrors` serveur, focus, redirections) ; connexions et propositions (lots 3 et 4) : `/buddies` (`BuddiesPage`), `InvitePage`, `InviteCard`, `QrCode`, `connectionsApi`, `buddiesApi`, `contacts` et `search`, `useConnectionActions`, `/notifications` (`NotificationsPage`), `shareCard`, cloche (`bellLabel` et annonce au changement), pré-remplissage du mode `share` (`prefill`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| admin  | Vitest 5 + Testing Library (jsdom) | `pnpm --filter admin run test`                                     | `HealthCard`, `AdminLayout`, `canAccess`, politique `next` de l'admin, loaders de session (401 → `/login`, 403 → `/forbidden`), navigation après un 401 / 403, navigation filtrée par rôle, `LoginPage`, routes protégées                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| client | Vitest 5 (`environment: 'node'`)   | `pnpm --filter @e-deep/client run test`                            | client JSON sur un `fetch` injecté (chemin ajouté à la base, base refusée si elle n'est pas une URL http(s) absolue, corps JSON, `204`, codes et `fieldErrors` d'erreur, `Retry-After`, timeout, annulation par l'appelant, cookie de l'origine ou Bearer sans cookie, `onSessionError` sur 401 et 403), `parseRetryAfter`, `isPositionPair` ; `toAuthFailure`, `sessionEventOf`, `safeNext` (redirections ouvertes, politique), règles du mot de passe, contrôles et messages des formulaires d'auth, texte du consentement ; lot 1c : formatage `fr-FR` (`format`, dates du carnet), repli du texte et hash, `distanceKm`, sélection du carnet (`selectDives`, filtres, facettes, mois), clés de région, faits, libellés, niveaux, dates du détail et voisins d'une plongée, règles des sites (même site, recherche, zones, statistiques, région suggérée), jeu de plongées fictives (déterministe, conforme aux maquettes) ; lot 1d : `uuidv7` (exemple de la RFC 9562, version et variante, ordre entre millisecondes, aléa injecté, bornes du temps) ; lot 3b : `@e-deep/client/sync` sur le faux `LocalStore` en mémoire (application d'une page en une transaction et rollback, cascades, site fusionné, idempotence, état retenu à la dernière page, `pullAll` et ses issues, transport et garde de la réponse) ; lot 3c : outbox (remplacement, séquence, lots de 25 et ~90 kB), résultats du push (chaque statut, écriture locale pendant le push), priorité de l'outbox sur le pull, resynchronisation complète et rebase, `syncCycle` et ses issues (première connexion, 401 au milieu, 403, 409, 429), garde de la réponse du push                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

- **`pnpm test` n'a besoin d'aucune base** : l'e2e de l'API monte les modules (`HealthModule`,
  `DivesController` avec le vrai service, les vrais gardes globaux) sur une `DataSource` et une
  config simulées, via le même `configureApp` que `main.ts` ; `SessionService` y est remplacé par un
  faux (D44). Le test d'inventaire monte exactement `APPLICATION_MODULES` : une route ajoutée dans
  n'importe quel module est inventoriée, et une nouvelle route publique non déclarée le fait échouer.
- **Matrice d'autorisation** (`test:db`) : l'`AppModule` complet sur la base `_test`, des plongeurs
  inscrits pour de vrai (A, B, un C sans onboarding) et un compte staff ; chaque route de
  l'inventaire doit y avoir une entrée (404 générique sur la ressource d'autrui, 401 sans crédit ou
  avec la mauvaise audience, 403 `onboarding-required` / `consent-required`, `DELETE /me` sans effet
  sur B ; plan `docs/plans/auth.md` §7). Depuis le lot 2 du plan fondations mobile, chaque route y
  est aussi appelée en Bearer mobile, avec un cookie et un Bearer ensemble, un Bearer mal formé et
  le token d'une session staff présenté en Bearer, selon `ROUTE_AUDIENCES`.
- **`check:public-bundle`** (`apps/web/scripts/check-public-bundle.mjs`, hors Vitest, en CI) :
  construit le web avec sourcemaps et vérifie que `/`, `/login` et `/signup` ne chargent que des
  modules d'une liste autorisée (rien de l'app connectée), qu'aucun module de dev (mocks, `?state=`,
  faux client) n'est dans le build et qu'aucune règle MapLibre n'est dans la feuille de style initiale.
- **Web** : chaque rendu de test passe par `TestProviders` (`src/test/`), qui crée un `QueryClient`
  neuf sans retry ; les tests de la politique de retry utilisent `createQueryClient()` et de faux
  timers. Les utilitaires asynchrones de Testing Library attendent jusqu'à 3 s (`setup.ts`) : le
  premier rendu d'une page lourde peut dépasser 1 s quand les trois apps testent en parallèle.
- **`test:db`** (`apps/api/test/db/*.db-spec.ts`) utilise la base du `docker compose`
  (`docker compose up -d`) : son `globalSetup` recrée une base dédiée `<DATABASE_NAME>_test` puis y
  joue les migrations **compilées** (le script fait `nest build` d'abord), en série
  (`--runInBand`). Chaque test vide les tables et remet le référentiel à son seed. Pas de
  Testcontainers.
- Côté fronts, `fetch` est simulé avec `vi.stubGlobal` et le client API est injecté par contexte.
  Aucun test ne fait d'appel réseau.
- Jest charge Nest 12 (ESM-only) via `--experimental-vm-modules`. L'avertissement
  `ExperimentalWarning` affiché est normal.

## 9. RGPD et données de santé

L'application manipulera des **données de santé** au sens de l'article 9 du RGPD (profondeurs,
paliers, incidents, éventuellement des données médicales). Les règles suivantes s'appliquent dès
maintenant :

1. **Aucune donnée personnelle dans les logs.** On utilise uniquement le `Logger` intégré de Nest.
   On ne logge jamais de corps de requête, d'en-têtes, de query string, de valeur d'env ni de
   message brut d'erreur de driver ou d'ORM : seulement un message générique plus le **nom de
   classe** de l'erreur (`common/logging/error-class-name.ts`). **Aucun identifiant non plus**
   (D40) : ni id de compte, de plongeur ou de session, ni email, IP, user-agent, token, mot de
   passe ou secret TOTP. Un événement d'authentification se logge par son seul nom
   (`login_succeeded`, `login_throttled`…) ; les gardes ne loggent rien (un refus est une réponse).
2. **Filtre d'exceptions `LogSafeExceptionFilter`.** Une erreur inattendue (ex. `QueryFailedError`,
   qui contient le SQL et ses paramètres) est loggée comme `Unhandled <Classe>` et renvoie une 500
   générique.
3. **Logging SQL TypeORM désactivé** (`logging: false`), parce que les paramètres de requête
   peuvent contenir des données de santé.
4. **La validation d'env ne logge que les noms** des variables en erreur, jamais leurs valeurs.
5. **Accès** : l'autorisation est appliquée **par l'API**, à chaque requête ; les gardes des fronts
   (loaders `requireSession` côté web, `requireStaffSession` et `canAccess` côté admin,
   `apps/admin/src/app/access-control/README.md`) ne sont que de l'UX.
   - **Session** (D33) : un cookie opaque (32 octets aléatoires), dont la base ne garde que le
     SHA-256 (`sessions`) ; le code métier ne lit que l'`AuthContext` construit par le garde, jamais
     le cookie. L'app mobile présente le même token, préfixé `edm_`, en `Authorization: Bearer`
     (audience `mobile`, 90 jours d'inactivité, 180 jours au maximum ; D51, D53).
   - **Refus par défaut** (D37) : trois gardes globaux, dans l'ordre, `OriginGuard` (méthodes non
     sûres : un `Sec-Fetch-Site` présent doit valoir `same-origin` ; sans lui, un `Origin` de
     `ALLOWED_ORIGINS` ; sans l'un ni l'autre, seulement un Bearer `edm_` bien formé sans cookie
     de session ou une route `@NativeClient()` ; sinon `403 forbidden`, D52), `JsonBodyGuard` (un
     corps non JSON : `415 unsupported-media-type`) puis `SessionGuard` : sauf `@Public()`,
     `Cache-Control: no-store` sur la réponse (erreurs comprises), audience tirée du chemin et du
     crédit (`/api/admin/*` : cookie admin seul ; ailleurs, cookie web → `web`, Bearer `edm_` →
     `mobile`, dans les audiences de la route : `@Audiences(...)`, sinon `web` et `mobile`),
     `401 unauthenticated` sans session vivante, pour un cookie de session et un `Authorization`
     dans la même requête ou pour un Bearer mal formé, `403 forbidden` pour un rôle hors de
     l'audience ou de `@Roles(...)`, puis, hors admin et sans `@AllowIncompleteProfile()`,
     `403 onboarding-required` ou `403 consent-required` tant que le profil ou le consentement
     manque. Un test d'inventaire fige la liste des routes publiques et l'audience de chaque route
     (`ROUTE_AUDIENCES`).
   - **Propriété** : le plongeur courant vient **toujours** de `@CurrentDiverId()`, un `DiverId`
     brandé que seul l'`AuthContext` fabrique (`asDiverId` est interdit ailleurs par ESLint, hors
     tests, seed et `src/cli`), jamais d'un paramètre client ; un compte staff y reçoit
     `403 forbidden`. Chaque requête SQL filtre par lui (palanquées comprises). Une ressource
     absente, supprimée ou appartenant à un autre plongeur répond la même **404 générique**, sans
     distinction possible ; le 403 est réservé au rôle, au profil incomplet et au consentement.
   - **Staff** (D42) : comptes distincts des plongeurs (aucun plongeur rattaché), mot de passe +
     TOTP obligatoire, sessions courtes. **Aucune route admin ne lit de données de santé.**
   - Les routes publiques d'authentification posent aussi `no-store` (`NoStoreGuard`).
6. **Consentement santé** (art. 9.2.a, D38) : recueilli à `/welcome` par une case dédiée, non
   pré-cochée et obligatoire, versionné (`consents.policy_version`, type `HealthPolicyVersion`) ;
   l'historique des versions est conservé. Retirer son consentement, c'est supprimer son compte
   (`DELETE /api/me`, mot de passe ressaisi) : effacement physique en cascade (art. 17).
7. **Cookies** (D34) : `__Host-edeep_sid` (web) et `__Host-edeep_admin_sid` (admin), `HttpOnly`,
   `Secure`, `SameSite=Strict`, `Path=/`, sans `Domain` (`edeep_sid` et `edeep_admin_sid` sans
   `Secure` quand `SESSION_COOKIE_SECURE=false`, en dev seulement). Persistant (`Max-Age`)
   seulement pour une session web « Rester connecté ». Aucun token n'est lisible par le JS.
8. **Traçabilité** (D40) : table `auth_events` (type et instant seulement, sans IP ni user-agent),
   purgée après 180 jours par `PurgeService` ; `account_deleted` est écrit sans compte.
9. **Secrets** : aucun secret dans le code ni dans le dépôt. Seuls les `.env.example` sont
   versionnés (`.gitignore` : `.env*` sauf `*.example`). La DB de dev n'écoute que sur localhost.
   Mots de passe en Argon2id (D35) ; secrets TOTP chiffrés en AES-256-GCM (`TOTP_ENCRYPTION_KEY`,
   une clé par environnement, D42) ; le seed lit son mot de passe dans `SEED_PASSWORD`.
10. **Logs sans stack hors dev** (D68) : `LogSafeLogger` (`common/logging/`), passé à
    `NestFactory.create`, retire toute stack des `error` et `fatal` hors `development` et `test` (un
    `NODE_ENV` absent compte comme la production) et remplace un `Error` par son nom de classe. Le
    log de `@nestjs/typeorm` à chaque échec de connexion (hôte et port dans la stack) et celui de
    l'`ExceptionHandler` de Nest n'en gardent que le message ; un `bootstrap()` rejeté aussi. Limite
    restante : la CLI TypeORM force le log des requêtes pendant `migration:*` (SQL des migrations
    seulement, aucune donnée de requête).
11. **Mise en relation** (D76 à D84, livrée) : nouvelle finalité, base légale contrat ; aucune
    donnée de santé dans les connexions ni dans les propositions (seulement l'événement et une
    palanquée filtrée, jamais les contacts privés de l'expéditeur) ; jamais de token d'invitation, de
    pseudo recherché ni d'id de destinataire dans les logs. Promesse de l'accueil mise à jour le
    2026-12-03 (`privacy.copy` : les binômes connectés ne reçoivent que la date, le site et les
    conditions des plongées partagées, jamais les mesures) ; la notice
    complète est sur `/privacy` (`apps/web/src/app/routes/PrivacyPage.tsx`). **Elle décrit ce que fait le code** : toute
    donnée, durée, destinataire ou tiers ajouté ou changé la met à jour, avec sa date, dans la même PR. Responsable et
    contact : `DATA_CONTROLLER` (`shared/config/publicPages.ts`).
12. **Horodatage des ids** (D22, D49) : un UUIDv7 porte l'instant de sa création, à la
    milliseconde (RFC 9562 §8). L'id d'une plongée révèle donc quand elle a été saisie à qui le
    voit (URL, proposition faite à un binôme) : jamais la date de la plongée, ni une mesure.
13. **Synchronisation** (D54, D-40, D-42) : aucun log du push ni du pull, ni de leur contenu, ni
    d'un id ; une erreur de validation ne renvoie jamais une valeur reçue, hors l'id de
    l'enregistrement s'il est un UUID (`_unknown` pour une propriété inconnue). Les tombstones
    servies sont minimales (`{ id, updatedAt, deletedAt }`) : aucune donnée de santé dans une
    suppression. Le `current` d'un rejet n'est lu que parmi les lignes du plongeur.
14. **Données sur l'appareil** (D57, livrées au M0) : une base SQLCipher par plongeur,
    clé de 32 octets aléatoires dans `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`),
    base refusée si `PRAGMA cipher_version` est vide ; token de session `edm_` dans le Keychain /
    Keystore (D51), jamais journalisé. Purge locale (base, `-wal`, `-shm`, clé, token, caches) au
    logout, à la suppression du compte, au changement de plongeur et au premier lancement après
    réinstallation ; base et SecureStore exclus des sauvegardes iCloud et Android (Apple 5.1.3(ii)).
    Une session expirée (401) ne purge pas : token effacé, base fermée, données gardées chiffrées
    jusqu'à la reconnexion du même plongeur ; un autre plongeur ne les efface qu'après accord.
    Un compte supprimé depuis le web laisse les données chiffrées et masquées jusqu'à
    « Effacer les données de cet appareil » (limite assumée, plan fondations §2.5).
    Mise en œuvre (détail : `apps/mobile/CLAUDE.md`) : la purge efface le verrou de session expirée et le token d'abord, puis le
    cache mémoire des lectures et les bases, puis l'id du plongeur et la clé (une purge interrompue retrouve encore la base), une
    seule à la fois ; une session que l'appareil abandonne sans que l'API l'ait close est d'abord
    révoquée (`POST /api/mobile/auth/logout`). `expo-sqlite` n'exclut rien de la sauvegarde : un
    module Expo local (`apps/mobile/modules/device-privacy`) exclut d'iCloud le dossier des
    bases et le marqueur de réinstallation, et masque l'aperçu des récents sur Android 13+ ; sur
    Android, `allowBackup="false"` et des `data_extraction_rules` (plugin de config de
    `app.config.ts`) excluent tous les domaines de la sauvegarde et du transfert entre appareils.
    Le cache de tuiles MapLibre n'est pas chiffré : il montre les zones regardées, jamais une plongée. La purge le vide
    après les bases ; il n'est jamais sauvegardé (MapLibre exclut lui-même son dossier d'iCloud, vérifié le 2026-12-29).
    Une session expirée le garde, comme le reste.

## 10. Décisions

> **Numérotation** : les décisions d'architecture s'écrivent `Dnn` (sans tiret, ce document) ; celles
> du modèle de données (`docs/data-model/decisions.md`) s'écrivent `D-nn` (avec tiret). Ce sont deux
> séries distinctes : D33 ici n'est pas D-33 là-bas.

Décisions prises lors de l'initialisation du **2026-11-06**.

| #   | Décision                                                                                                                                                                                                                                                                                                                                                     | Raison                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **NestJS en CommonJS + Jest**, alors que Nest 12 génère par défaut de l'ESM + Vitest. Le fichier est écrit à la main d'après le template CJS, car `nest new --type cjs` n'est plus un flag CLI.                                                                                                                                                              | Choix validé par le porteur du projet. La CLI TypeORM et ts-jest sont plus simples en CJS. Les paquets Nest 12 sont ESM-only et chargés via `require(esm)`.                                                                                                                                                                                                                                                                                                                                                                                                   |
| D2  | **TypeScript épinglé en `~6.0.3`**, alors que TS 7 est sorti.                                                                                                                                                                                                                                                                                                | typescript-eslint demande `<6.1`, ts-jest `<7`, et Nest CLI embarque `~6.0`. On repassera en TS 7 quand l'outillage le supportera.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D3  | **`verbatimModuleSyntax: false` dans `nest.json`.**                                                                                                                                                                                                                                                                                                          | Cette option est incompatible avec une sortie CommonJS (TS1286 sur les `import` ESM). Elle reste active dans `base.json` et `react.json`.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| D4  | **Node 26 LTS** (`.nvmrc`, `engines >=26`).                                                                                                                                                                                                                                                                                                                  | C'est la LTS active depuis octobre 2026.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D5  | **pnpm 12.18**, avec ses protections supply-chain par défaut : `minimumReleaseAge` (des exclusions explicites pour les versions Nest toutes récentes et `minimatch@11.0.5`, dépendance de `@nestjs/cli`, sont dans `pnpm-workspace.yaml`) et `allowBuilds`. `@parcel/watcher` est refusé, car son script d'install est inutile et le binaire est précompilé. | Sécurité de la chaîne d'approvisionnement. Les exclusions sont à retirer une fois les versions assez anciennes.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D6  | **Scripts racine `migration:*`** (`pnpm migration:run`) au lieu de `pnpm migration:run --filter api`.                                                                                                                                                                                                                                                        | Avec pnpm 12, ce qui suit le nom du script lui est transmis. `--filter api` arriverait donc jusqu'à la CLI TypeORM, qui le rejette. Forme équivalente : `pnpm --filter api run migration:run`.                                                                                                                                                                                                                                                                                                                                                                |
| D7  | **Migrations lancées depuis `dist`** après `nest build`.                                                                                                                                                                                                                                                                                                     | Pas de ts-node (fragile avec TS 6 + nodenext). Le stripping de types natif de Node ne gère pas les décorateurs.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D8  | **`GET /api/health` répond toujours 200**, avec `status: 'degraded'` / `database: 'down'` en cas d'échec DB. Le ping est borné à 3 s et la connexion à 5 s (`connectTimeoutMS`) : une base qui ne répond pas donne `down` et ne bloque pas l'endpoint. Pas de `@nestjs/terminus`.                                                                            | Contrat simple pour les fronts, et une dépendance de moins. Une sonde readiness en 503 pourra être ajoutée pour l'orchestration.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| D9  | **Pas de lib de data fetching** (TanStack Query) **ni de router** pour l'instant. `useHealth` s'appuie sur `use()`, Suspense, un `ErrorBoundary` maison et un petit `promiseCache`.                                                                                                                                                                          | _Data fetching remplacé par D24 (2026-11-13)._ Un seul endpoint en lecture : une lib serait superflue (éco-conception). **On adoptera TanStack Query** dès qu'il y aura plusieurs ressources serveur, des mutations avec invalidation ou des retries. **Router** : React Router (mode data) ou TanStack Router, à choisir à l'arrivée de la deuxième page ; seul `app/router.tsx` changera. _Router tranché par D20 (React Router en mode data, web, 2026-11-07) puis par D42 (même choix pour l'admin, décidé le 2026-11-20, livré au lot 7 le 2026-11-27)._ |
| D10 | **`sass-embedded`** plutôt que `sass`.                                                                                                                                                                                                                                                                                                                       | Compilateur Dart natif, plus rapide, détecté automatiquement par Vite 8.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D11 | **shadcn/ui** : `shadcn init -b radix -p nova`, avec les composants `card`, `badge` et `button`. La CLI ne propose plus de `--base-color`, la couleur vient d'un preset.                                                                                                                                                                                     | Suit la doc Vite officielle. Pas de `baseUrl`, `paths` suffit. `init` installe `cn` (remplaçant de clsx + tailwind-merge), `class-variance-authority`, `lucide-react`, `radix-ui`, `tw-animate-css` et `shadcn` (pour `shadcn/tailwind.css`). La webfont Geist a été retirée.                                                                                                                                                                                                                                                                                 |
| D12 | **Layout admin sémantique** (`aside` / `nav` / `main` en Tailwind) au lieu du bloc `sidebar` de shadcn.                                                                                                                                                                                                                                                      | Il ne demande pas de JS et beaucoup moins de composants (éco-conception), et il est responsive.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| D13 | **Code partagé entre fronts dupliqué** en phase 1 (client API, guards, `useHealth`…). _Amendée par D47 (2026-11-27) : fin de la duplication ; client API, guards, session, consentement, formats, ids et protocole de sync vivent dans `@e-deep/client`, les tokens dans `@e-deep/design-tokens` (sources TS, sans build, sans React ni DOM)._               | Conséquence de D1 et de la règle « shared = types ». On factorisera au troisième consommateur (voir §6).                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| D14 | **PostgreSQL 18** (`18-alpine`).                                                                                                                                                                                                                                                                                                                             | Dernière majeure stable (19 est encore en RC).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| D15 | **Lint et format centralisés** à la racine. Le lint Nest 12 (oxlint) et celui du template Vite ne sont pas repris.                                                                                                                                                                                                                                           | Une seule config, imposée par le cadrage initial.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Décisions prises à l'installation du design system (**2026-11-07**).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                               | Raison                                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D16 | **Polices Geist / Geist Mono auto-hébergées** (`@fontsource-variable/geist`, `-mono`), à la place de la pile système.                                                                                                                                                                                                                                                                                  | Rendu fidèle aux maquettes. Les fichiers sont servis par l'app (aucun CDN tiers, donc pas de transfert d'IP, RGPD), et le `unicode-range` limite le téléchargement au sous-ensemble latin.                      |
| D17 | **Design system DiveLog** (kit de handoff) : `tokens.ts` → tokens SCSS/CSS générés, thème sombre uniquement, mixins dédiés. Il remplace les anciens `_tokens`/`_mixins`/`_reset`/`main.scss`. Le kit est adapté à l'arborescence existante (`shared/ui`, `app/layout`, `features/dashboard`).                                                                                                          | Une seule source de vérité pour les tokens, partagée par SCSS et TS ; pas deux systèmes en parallèle.                                                                                                           |
| D18 | **Génération des tokens par Node natif** (`node scripts/generate-tokens.ts`, type stripping de Node 26), sans `tsx`. **Playwright** (Chromium) en devDependency pour les captures de comparaison aux maquettes.                                                                                                                                                                                        | Une dépendance de moins ; le script est typé par `tsconfig.node.json` (`allowImportingTsExtensions`). La vérification visuelle demande un vrai navigateur.                                                      |
| D19 | **`cx` maison** (`shared/lib/classNames.ts`) au lieu de `clsx` recommandé par le kit.                                                                                                                                                                                                                                                                                                                  | Fonction de 3 lignes déjà présente : pas de dépendance supplémentaire (éco-conception).                                                                                                                         |
| D20 | **React Router (mode data)** : `createBrowserRouter` dans `app/router.tsx`, table des routes dans `app/routes.tsx` (réutilisée par les tests via `createMemoryRouter`). `/` redirige vers `/dashboard` (_`/` est l'accueil public depuis D45_) ; les actions sans écran pointent vers des routes placeholder ; `/_dev/ui` (catalogue des primitives) n'existe qu'en dev.                               | Tranche D9 à l'arrivée de la deuxième page. Choix dicté par le brief du dashboard (`apps/web/design/prompts/`).                                                                                                 |
| D21 | **Corrections d'accessibilité des tokens** (audit du 2026-11-07) : `textLow` passe de `#6E819A` à `#889BB2` et `danger` de `#E06A70` à `#E47C81`, afin que le petit texte atteigne 4,5:1 sur toutes les surfaces (SC 1.4.3). Mixin `hit-area()` : zone tactile invisible de 44px autour des petites cibles (les repères de carte sont dimensionnés par `MapView`, regroupés quand ils se chevauchent). | Les maquettes utilisaient `textLow` pour des libellés essentiels de 10 à 12px (3,25:1 sur `surface2`). La teinte est la plus proche de l'originale qui passe AA, et la hiérarchie avec `textMed` est conservée. |

Décision prise à la création du schéma du carnet (**2026-11-08**). Détail : `docs/data-model/decisions.md`
(D-02, D-03, D-08 à D-12).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Raison                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D22 | **Stratégie offline-first du carnet** : identifiants **UUIDv7 générés par le client** (sauf `divers` et `certification_levels` : `DEFAULT uuidv7()`) ; `updated_at` **posé par trigger serveur** (curseur de pull `(updated_at, id)`, lu avec ses microsecondes) ; suppressions en **tombstones** (`deleted_at`), purgées physiquement après un **horizon de 90 jours** (`SYNC_PURGE_HORIZON_DAYS`), un client dont le dernier pull est plus ancien doit refaire une synchronisation complète ; **LWW par enregistrement** via un upsert sans prise de contrôle (`ON CONFLICT (id) … WHERE propriétaire = EXCLUDED.propriétaire`), sauf qu'un appareil en retard **ne peut pas annuler une suppression** (`baseUpdatedAt`) ; **plongée = événement + participation** (+ palanquée), écrite d'un bloc dans une transaction. _Amendée par D46 et D-41 (2026-11-27) : le hors ligne est porté par l'app mobile, le web reste en ligne ; sur le canal de sync, un conflit est détecté sur `baseUpdatedAt` au lieu du LWW (le PUT web reste en LWW, D-25). Les identifiants client restent valables pour le web._ | La PWA saisit hors ligne : les ids doivent exister avant la synchronisation, et seule l'horloge du serveur est fiable. Le découpage événement / participation est fait dès la migration initiale, car le changer plus tard imposerait de migrer IndexedDB sur chaque appareil. Les invariants MVP (un seul participant, le créateur) sont dans les services, pas en SQL, car ils seront levés avec le partage. |
| D23 | **`GET /api/dashboard`, premier endpoint métier** : statistiques calculées à la volée en SQL (une transaction `REPEATABLE READ`, plongées vivantes seulement, mois **locaux** de la plongée) ; contrat `DashboardResponse` dans `@e-deep/shared`, que le front valide (guard) puis convertit en son modèle de vue (`features/dashboard/api/dashboardApi.ts`). **Plongeur courant** résolu par `CurrentDiverGuard` : en attendant l'authentification, un **stub de développement** (`DEV_AUTH_STUB=true`) prend le premier plongeur créé ; sans lui, 401. _Historique : `CurrentDiverGuard` a disparu au lot 4 (2026-11-24, D37), remplacé par le `SessionGuard` global et `@CurrentDiverId()` ; le stub et son garde-fou au lot 6b (2026-11-26, D44)._                                                                                                                                                                                                                                                                                                                                                       | Le volume (H-14) ne justifie aucun agrégat stocké. Le contrat partagé reste neutre (mois `YYYY-MM`, mesures `null` si non saisies) : libellés et initiales sont du ressort du front. Le garde est le point d'entrée unique de la future session, le reste ne changera pas.                                                                                                                                     |

Décisions prises avec le carnet « Mes plongées » branché sur l'API (**2026-11-13**).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Raison                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D24 | **TanStack Query** (`@tanstack/react-query` 5, sans devtools) dans `apps/web` : un `QueryClient` au niveau du module (`shared/lib/queryClient.ts`), **un seul retry** et seulement sur erreur transitoire (réseau, timeout, 5xx ; jamais sur 4xx ni réponse hors contrat), `staleTime` 60 s, pas de refetch au retour du focus, clés de requête en tuples `readonly` : celles du carnet, des sites et du dashboard dans `@e-deep/client/contracts` (`divesKeys`, `sitesKeys`, `dashboardKeys`, lot 1c), que chaque app enveloppe dans ses `queryOptions` (`shared/diveLog`, `shared/dashboard`) ; les autres par feature (`features/<domaine>/api/queryKeys.ts`) tant que leur domaine reste dans l'app. `useDashboard` et `useDives` passent dessus ; le forçage `?state=` désactive la requête. Remplace D9 pour le data fetching. | Condition de D9 atteinte (health, dashboard, carnet, détail). Remplace deux chargements écrits à la main (useEffect + AbortController + compteur de tentatives) et apporte cache partagé, retry et déduplication, puis l'invalidation des futures mutations. Coût mesuré : 12,0 kB gzip seul, **+6,4 kB gzip net** sur le bundle (les mocks du carnet en sont sortis). |
| D25 | **`GET /api/dives` renvoie le carnet complet** (plongées vivantes, plus récente d'abord, plafond serveur 5 000) ; **filtres, tris, pagination numérotée, résumé et facettes restent calculés côté front** (`selectDives`). Pas de pagination keyset. `GET /api/dives/:id` donne le détail. _Amendée par D46 (2026-11-27) : la justification « PWA offline-first » se lit « app mobile hors ligne » ; le carnet complet reste valable pour le web._                                                                                                                                                                                                                                                                                                                                                                                   | La page (pagination numérotée, tris par profondeur et durée, résumé et facettes sur toute la sélection, compteur en direct) ne se prête pas à un curseur keyset. Le carnet pèse ~4 kB gzip pour 127 plongées, et la PWA offline-first (D22) aura de toute façon tout le carnet en local : une sélection serveur serait jetée.                                          |
| D26 | **Numéro de plongée calculé**, jamais stocké : `ROW_NUMBER() OVER (ORDER BY started_at, id)` sur les participations vivantes du plongeur, identique en liste et en détail.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Avec des créations hors ligne sur plusieurs appareils, un numéro stocké avec contrainte unique entrerait en conflit à la synchronisation. Un décalage « carnet papier » pourra s'ajouter sur le plongeur.                                                                                                                                                              |
| D27 | **`dive_sites.locality`** (texte facultatif). La région reste un texte libre : côté front, les régions du filtre viennent des données (clé normalisée dans l'URL, `r-<hash>` quand le nom n'a pas de translittération latine).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | La maquette affiche « Calvi · Corse » ; une liste figée de régions ne survit pas à des sites saisis librement.                                                                                                                                                                                                                                                         |
| D28 | **Garde-fou du stub** : la validation d'env refuse `DEV_AUTH_STUB=true` avec `NODE_ENV=production` (le boot échoue), et `CurrentDiverGuard` pose `Cache-Control: no-store` sur toutes les réponses des routes qu'il protège. On garde `Diver` et `CurrentDiverGuard` plutôt qu'une entité `User` et un `CurrentUserProvider`. _Amendée par D36 et D44 : `Diver` reste le propriétaire des données et `Account` (table `accounts`) s'ajoute comme moyen de connexion ; `CurrentDiverGuard` a disparu au lot 4 (2026-11-24, D37), le stub et son garde-fou au lot 6b (2026-11-26, D44) ; `no-store` est posé par le `SessionGuard` (D37)._                                                                                                                                                                                             | Le garde existait déjà (D23) : un échec au démarrage est plus sûr qu'une erreur à chaque requête. Les réponses portent des données de santé, aucun cache intermédiaire ne doit les garder.                                                                                                                                                                             |

Décision prise avec l'API d'écriture des plongées (**2026-11-18**). Détail : `docs/data-model/decisions.md` (D-23 à D-26).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Raison                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D29 | **`POST /api/dives` et `PUT /api/dives/:id`** (remplacement complet, D-22) : une transaction pour le site et les binômes créés par leur nom, le niveau D-21 des binômes et l'agrégat ; numéro D26 calculé dans la transaction ; `POST` idempotent (même contenu → 200, sérialisé par un verrou consultatif sur l'id), sinon `409 identifier-conflict` ; `PUT` d'une plongée absente, supprimée ou d'un autre → 404 ; site, binôme ou niveau inconnu ou d'un autre → même 422. **LWW strict** (D-25, choix du porteur) : pas de 409 « modifiée ailleurs ». DTO class-validator couvrant tous les `CHECK` ; erreurs `{ statusCode, code, fieldErrors? }` par chemin et par code, jamais la valeur reçue (D-26). | Le formulaire écrivait dans un dépôt en mémoire. Les services de synchronisation existants sont réutilisés sans duplication (variantes `…In(manager)`), ce qui laisse la synchronisation en lot à construire au-dessus. |

Décision prise avec les sites (**2026-11-19**). Détail : `docs/sites/plan.md`.

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D30 | **Sites en front seul, carte MapLibre GL + CARTO Dark Matter.** _Données et écritures remplacées par D31 (2026-11-19) ; la carte reste._ Pas d'endpoint sites : les sites, leurs plongées et leurs statistiques viennent de `GET /dives`, les positions de `GET /dashboard` ; les écritures (création, modification, fusion, suppression) passent par le port `SitesRepository` (`shared/sites`), injecté par contexte (`SitesRepositoryContext`, `TestProviders`), implémenté **en mémoire** et superposé aux données de l'API. Un site créé localement part en `isNew: true` (avec son id) quand une plongée l'utilise : l'API le crée alors. Carte : `maplibre-gl` (6.19), chargé à la demande avec son worker (`setWorkerUrl`) et sa feuille de style, isolé dans `shared/ui/MapView` (repères HTML focusables, regroupement par source GeoJSON `cluster: true`, placement au clic ou repère fixe au centre sur téléphone), style vectoriel CARTO Dark Matter sans clé recoloré aux tokens (`transformStyle`), attribution « © OpenStreetMap contributors © CARTO » obligatoire. Pages : `/map` et `/sites/:siteId` (routes lazy) ; « Mes plongées » accepte `?site=:id`. Détail : `docs/sites/plan.md`. |

Décisions prises avec l'API des sites (**2026-11-19**). Détail : `docs/data-model/evolution-sites.md`,
`docs/data-model/decisions.md` (D-27 à D-33).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Raison                                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D31 | **API des sites** : `GET /api/sites` (sites vivants), `GET`, `PUT` (remplacement complet, D-22, LWW strict D-25), `POST` (ids client, idempotent si contenu identique, sinon `409 identifier-conflict`), `POST /api/sites/:id/merge` (`{ targetId }`) et `DELETE /api/sites/:id`. Migration `AddDiveSiteDetails` : `type`, `depth_min_m`, `depth_max_m`, `access_notes`, `created_via` (immuable) et `merged_into_id`. **Fusion côté serveur**, une transaction (plongées réaffectées, champs vides de la cible complétés, source tombstonée avec sa cible) ; une écriture qui référence un site fusionné est **redirigée** vers la cible. Suppression refusée s'il reste une plongée vivante (`409 site-in-use`). Zone calculée par le front, jamais stockée. Côté web, `createHttpSitesRepository` remplace le dépôt en mémoire derrière le port `SitesRepository` ; le libellé « Région » (« Calvi · Corse ») est découpé en `locality` / `region` par l'adaptateur (D-32). Remplace la partie « front seul » de D30 (dépôt en mémoire, positions par `GET /dashboard`, alias de fusion, `isNew` implicite à la création express). | Les écritures des sites étaient perdues au rechargement et une fusion ne changeait pas le site des plongées côté API. `merged_into_id` évite qu'un appareil hors ligne qui écrit sur la source la restaure (D-12 b) ou perde sa saisie. |
| D32 | **`DiveSummary` porte `entryType` et `diveCenter`** (`null` si non renseignés). Révise §6 (« `DiveSummary` ne porte aucun champ du détail ») pour ces deux champs seulement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | La fiche site affiche la mise à l'eau et la structure **habituelles**, calculées sur le carnet : sans eux, « — ». Coût : deux champs courts par plongée (D25 reste tenu).                                                               |

Décisions prises avec l'authentification (**2026-11-20**, livrées par les lots 0 à 8 du
2026-11-20 au 2026-11-27, PR #22 à #31). Détail : `docs/plans/auth.md` ; modèle de données :
`docs/data-model/decisions.md` (D-34 à D-38).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Raison                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D33 | **Authentification maison par session serveur opaque.** Le token est fait de 32 octets aléatoires en base64url, dans un cookie `HttpOnly`. La base n'en garde que le `SHA-256`, dans la table `sessions`. Chaque requête lit la session par index unique et en tire un `AuthContext { accountId, diverId \| null, role, audience, sessionId }`. **Le code métier ne lit que ce contexte**, jamais le cookie. Le token est tourné au login ; un changement de mot de passe révoque les **autres** sessions du compte et tourne le cookie de la session courante, une réinitialisation par `account:reset-password` les révoque toutes. « Rester connecté » (`rememberMe`, coché par défaut) : coché, cookie persistant et session web de 30 jours d'inactivité et 180 jours au maximum ; décoché, cookie de session du navigateur (sans `Max-Age`) et expiration absolue à 24 h. `last_seen_at` est écrit au plus une fois par heure (web) ou par minute (admin). Il n'y a ni JWT, ni refresh token, ni librairie (Better Auth, passport) ni fournisseur d'identité (Keycloak, Auth0). _Amendée par D51 (2026-11-27) : l'audience `mobile` porte le même token (préfixe `edm_`) en `Authorization: Bearer`, rendu dans le corps du seul `MobileLoginResponse`._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Une seule API et une seule base : le JWT n'apporterait aucune vérification sans état utile. La session donne une révocation immédiate (logout, suppression de compte, données de santé), rien à faire au rechargement, aucune course entre onglets et aucune dépendance. Une librairie imposerait ses propres migrations (conflit avec D7 et §7). Un IdP coûterait trop en exploitation (Keycloak) ou impliquerait un tiers US (Auth0). Isoler l'`AuthContext` limite une éventuelle bascule vers des tokens à un seul lot : garde, routes d'auth et `apiClient`. |
| D34 | **Même origine.** En prod, un reverse proxy sert `app.<domaine>` et `admin.<domaine>`, chacun avec son `/api`. En dev, le proxy Vite (`server.proxy`, `preview.proxy`) redirige `/api` vers `:3000` et `VITE_API_BASE_URL=/api`. Les cookies sont host-only : `__Host-edeep_sid` (web) et `__Host-edeep_admin_sid` (admin), en `Secure` et `SameSite=Strict`. En dev, ils s'appellent `edeep_sid` et `edeep_admin_sid`, sans `Secure`, selon `SESSION_COOKIE_SECURE`, qui vaut `true` par défaut. **Le CORS est retiré** (`ALLOWED_ORIGINS` remplace `CORS_ORIGINS`). Un `OriginGuard` global exige, sur les méthodes non sûres (routes publiques comprises), `Sec-Fetch-Site: same-origin`, ou, seulement quand cet en-tête est absent, un `Origin` présent dans `ALLOWED_ORIGINS` ; sinon `403 forbidden`. Un `JsonBodyGuard` global refuse un corps non JSON (`415 unsupported-media-type`). `trust proxy` est réglé par `TRUST_PROXY` et `x-powered-by` est désactivé (`configure-app.ts`). _Amendée par D52 (2026-11-27) : une méthode non sûre sans `Sec-Fetch-Site` ni `Origin` ne passe qu'avec un Bearer sans cookie de session, ou sur la seule route `@NativeClient` (login mobile) ; un cookie et un Bearer ensemble donnent `401`._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Il n'y a plus de preflight (éco-conception), plus de `credentials` cross-origin, et l'isolation entre web et admin est naturelle. `SameSite=Strict` plus le contrôle d'origine plus le JSON couvrent le CSRF sans token. En dev, localhost partage les cookies entre les ports : d'où deux noms distincts.                                                                                                                                                                                                                                                        |
| D35 | **Mots de passe** hachés en Argon2id via `node:crypto.argon2`, appel asynchrone (m = 19 456 KiB, t = 2, p = 1, sel de 16 octets, tag de 32 octets), stockés au format PHC et re-hachés au login si les paramètres changent ; mot de passe normalisé en NFKC avant hachage. Politique : 15 à 128 points de code après NFKC, aucune règle de composition, une liste locale de mots de passe compromis (extrait de SecLists `xato-net-10-million-passwords-1000000`, licence MIT, filtré aux entrées de 15 à 128 points de code : 10 898 entrées dans `compromised-passwords.txt`, livré avec sa `LICENSE` comme asset Nest ; `.gitattributes` : `*.txt text eol=lf`), refus s'il contient l'email ou le nom (fragments de 3 caractères au moins), pas d'appel à HIBP. **Elle remplace les critères de la maquette d'accueil** (10 caractères, une majuscule, un chiffre ; choix du porteur, 2026-11-20) : la jauge et les critères en direct mesurent la longueur (bloquant à 15) ; la liste de compromis et l'identité sont vérifiées par l'API à l'envoi (`fieldErrors.password`). **Limitation maison en mémoire** (`LoginThrottle`) : deux seaux à jetons, par IP (30 d'un coup, puis 1 toutes les 20 s ; une IPv6 compte par /64) et par email normalisé (5, puis 1 toutes les 2 min), clé `HMAC-SHA256` de l'email avec une clé aléatoire par processus, que le compte existe ou non ; horloge monotone, au plus 100 000 seaux (éviction LRU). Réponse 429 `too-many-attempts` avec `Retry-After`. Login : toujours `401 invalid-credentials`, avec un hash factice calculé si l'email est inconnu.                                                                                                                                                                                                                                                         | Disponible nativement sur Node 26.13 (vérifié), donc aucune dépendance et aucun `allowBuilds` (D5). Paramètres conformes à OWASP. Longueur conforme à NIST 800-63B rev. 4 (au moins 15 en facteur unique, au moins 64 acceptés) et à la CNIL. La limitation par email existe aussi pour un email inconnu : un 429 ne révèle donc pas l'existence d'un compte. Une instance unique suffit ; un redémarrage remet les compteurs à zéro, c'est accepté.                                                                                                              |
| D36 | **Table `accounts` séparée de `divers`** (`diver_id` UNIQUE nullable, `CASCADE`). Email en `text` normalisé (`lower` + `btrim`, `CHECK`, UNIQUE), sans `citext` ; ASCII seulement pendant la bêta. Rôle `diver \| support \| admin` en `text` + `CHECK`, avec la contrainte `(role = 'diver') = (diver_id IS NOT NULL)` : **un compte staff n'a pas de plongeur**. **Amende D28** : `Diver` reste le propriétaire des données, et `Account` n'est qu'un moyen de connexion. **Profil incomplet** : l'inscription minimale de la maquette (prénom, email, mot de passe) crée le plongeur sans nom ni niveau ; la migration `AllowIncompleteDiverProfile` rend `divers.last_name` et `divers.certification_level_id` nullables. Le niveau est obligatoire à `/welcome` (D38) avant tout accès au carnet ; les lectures du carnet passent par un type `CompleteDiver`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Sépare l'authentification du profil : le futur pull de `divers` ne portera jamais de hash. Le compte staff est distinct du compte plongeur (séparation des privilèges). L'effacement (art. 17) reste un `DELETE divers` qui descend en cascade. Une migration purement additive : impossible de remplir un email pour les plongeurs existants.                                                                                                                                                                                                                    |
| D37 | **Refus par défaut.** Trois gardes globaux (`APP_GUARD`, `AccessControlModule`), dans cet ordre : `OriginGuard` (D34), `JsonBodyGuard` (D34), puis `SessionGuard`, qui exige une session sur toute route. Exceptions explicites : `@Public()`, `@Roles(...)` (restreint les rôles de l'audience, ne les élargit jamais ; `@Public()` + `@Roles()` sur une même route refusé au boot par `AccessMetadataCheck`) et `@AllowIncompleteProfile()` (routes du compte accessibles avant `/welcome` ou sans consentement à jour). L'audience se déduit du chemin déclaré de la route, jamais de l'URL reçue : `/api/admin/*` n'accepte que le cookie admin, le reste que le cookie web. `Cache-Control: no-store` est posé sur toute route non publique (et par `NoStoreGuard` sur les routes publiques d'authentification). `@CurrentDiverId()` remplace `CurrentDiverGuard`, renvoie un `DiverId` typé (brandé, fabriqué par l'`AuthContext` seul ; `asDiverId` interdit par ESLint hors tests, seed et `src/cli`), et répond 403 pour un compte staff. Un **test d'inventaire** énumère toutes les routes et les compare à la liste figée des routes publiques. On garde la 404 générique. Le 403 est réservé à un rôle insuffisant, au profil incomplet (`onboarding-required`) et au consentement périmé (`consent-required`). _Amendée par D52 (2026-11-27) : hors `/api/admin/*`, l'audience est déduite du crédit (cookie → `web`, Bearer → `mobile`) ; `@Audiences(...)` restreint une route._                                                                                                                                                                                                                                                                                                                                                                | Un oubli de décorateur ne peut plus exposer une route. Le type `DiverId` empêche de passer un id venu du client à un service (à étendre avec la synchronisation, §11). Le test casse dès qu'une route publique est ajoutée sans être déclarée. L'`OriginGuard` passe en premier : une requête forgée est refusée avant toute lecture de session.                                                                                                                                                                                                                  |
| D38 | **Consentement santé** (art. 9.2.a) : table `consents` (`purpose`, `policy_version`, `granted_at`, `withdrawn_at`). **Recueilli à `/welcome`** (premier lancement), avec le niveau et le nom facultatif, par une case dédiée, non pré-cochée et obligatoire ; l'inscription ne porte que la mention CGU et confidentialité de la maquette, car aucune donnée de santé n'existe avant `/welcome`. La version est un **type littéral** dans `@e-deep/shared` (`HealthPolicyVersion`) ; le texte affiché vient de `healthConsentText` (`@e-deep/client/consent`), indexé par version, avec le nom du produit fourni par l'app. Sans niveau ou sans consentement, réponse `403 onboarding-required` (redirection vers `/welcome`) ; avec un consentement d'une version périmée, `403 consent-required` (re-consentement à `/consent`). **Retirer son consentement = supprimer son compte** (`DELETE /api/me`, après re-saisie du mot de passe : `AccountsService.deleteAccount` → `DiversService.deleteAccountIn(manager, …)`, où s'insérera le transfert RG-22).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Sans base légale, le carnet ne peut plus être conservé : un seul chemin, sans état intermédiaire ni planificateur. Une version typée oblige le texte du front et l'API à évoluer ensemble.                                                                                                                                                                                                                                                                                                                                                                        |
| D39 | **V1 sans email** : bêta fermée (`REGISTRATION_ENABLED=false` par défaut, sinon `403 registration-closed`). La réinitialisation passe par une commande d'exploitation (`account:reset-password`). `409 email-taken` à l'inscription (énumération acceptée en bêta fermée). **Le lot email** (vérification, réinitialisation, inscription non énumérante en 202, fournisseur UE appelé par `fetch`) **doit être livré avant d'ouvrir l'inscription au public**. Côté web, le drapeau `features.signup` (`shared/config/app.ts`), aligné à la main sur `REGISTRATION_ENABLED`, remplace l'onglet et les boutons d'inscription de l'accueil par « Inscriptions bientôt ouvertes », et `/signup` redirige vers `/login` ; l'API reste l'autorité. « Mot de passe oublié ? » mène à une page placeholder qui invite à contacter le support.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Évite en V1 un fournisseur, des DNS SPF/DKIM/DMARC et un lot. La dette est bornée par le flag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| D40 | **Journalisation** : logs Nest réduits au nom de l'événement et à un code de raison, **sans** id, email, IP, user-agent ni token. Table `auth_events` (`account_id` nullable, `type`, `occurred_at`), sans IP, purgée après 180 jours par `PurgeService`. Types : `login_succeeded`, `login_failed`, `login_throttled`, `logout`, `sessions_revoked`, `password_changed`, `password_reset_by_operator`, `consent_granted`, `account_deleted` (sans compte), `account_created` (inscription d'un plongeur et création d'un compte staff par `account:create-staff`, migration `AddAccountCreatedAuthEvent`) et `totp_reset` (`AddStaffTotp`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Traçabilité recommandée par la CNIL (6 mois à 1 an) sans donnée réseau. Pseudonymiser l'id n'apporterait rien : il resterait une donnée personnelle.                                                                                                                                                                                                                                                                                                                                                                                                              |
| D41 | **Web** : `GET /api/me` est la source de l'identité. Un loader `requireSession` sur le layout protégé lit `/me` par `queryClient.fetchQuery(meQueryOptions)` (`loadSession`, `staleTime: Infinity`, relu après invalidation) et renvoie vers `/welcome` ou `/consent` selon `me.onboarding`. Un 401 renvoie vers `/login?next=` (`next` interne uniquement). Tout 401 attrapé globalement vide le cache puis renvoie au login. Le logout est une action de route (`/logout`) ; logout, « déconnecter tous les appareils » et suppression du compte passent par le même `endSession` : il vide le cache, purge les brouillons et prévient les autres onglets par `BroadcastChannel`. Brouillons rangés sous `e-deep:dive-draft:<diverId>:<mode>`, avec une époque avancée à chaque purge (un formulaire ouvert avant ne réécrit pas). `mockUser` disparaît du code de prod. Entrée publique `/`, `/login`, `/signup` avec un loader `redirectIfAuthenticated` : une session ouverte part vers `next` (interne, `safeNext`), sinon vers la page d'onboarding de son statut, sinon `/dashboard` ; `/forgot-password` et les pages légales se lisent avec ou sans session ; après inscription, `/welcome`. Les appels passent par le port **`authClient`** (`me`, `login`, `signup`, `logout`, `logoutAll`, `completeOnboarding`, `grantConsent`, `changePassword`, `deleteAccount`, `certificationLevels`, sans `refresh`) : adaptateur HTTP en prod, faux en mémoire pour les tests et le forçage `?state=` en dev, **jamais de session simulée dans le bundle** (vérifié par `check:public-bundle`). L'identité se lit par `useMe()` / `useCurrentDiver()` au-dessus de TanStack Query, sans état propre ; les actions par des hooks dédiés (`useLogin`, `useSignup`, `useCompleteOnboarding`…). _Le hook `useAuth()` prévu par le plan a été retiré au lot 6a._ | Ferme les points ouverts §11 « identité » et « brouillon RGPD (clé) ». Pas de token côté JS, donc pas de refresh ni de file de rejeu.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| D42 | **Admin** : React Router en mode data (fin de D9 côté admin), sans TanStack Query ; routes `/login`, `/`, `/forbidden`, l'action `/logout` et une page introuvable (`*`, `NotFoundPage`), garde par loader rejoué à chaque navigation (`GET /api/admin/me` : 401 → `/login?next=`, 403 → `/forbidden`) et `canAccess` (fonction pure) sur `handle.allowedRoles` (`apps/admin/src/app/access-control/README.md`). Sessions staff courtes (30 min d'inactivité, 8 h au maximum). **TOTP obligatoire pour le staff** (RFC 6238 natif, HMAC-SHA1, 6 chiffres, pas de 30 s, ±1 pas) : secret dans `accounts.totp_secret`, chiffré en AES-256-GCM avec `TOTP_ENCRYPTION_KEY` et l'id du compte en données authentifiées ; **anti-rejeu** par `accounts.totp_last_used_step`, accepté atomiquement seulement s'il est plus récent que le dernier pas et si le secret lu est toujours celui en base. Enrôlement par `account:create-staff`, ré-enrôlement par `account:reset-totp`, URI `otpauth://` affichée une seule fois sur le terminal. Boot refusé sans clé (ou avec une clé qui ne déchiffre pas) dès qu'un compte staff existe. **Aucune route admin ne lit de données de santé.** _Amendée par D46 (2026-11-27) : la session web longue ne se justifie plus par une PWA hors ligne, portée désormais par l'app mobile ; les durées ne changent pas._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Deuxième page admin (login), condition de D9. Les sessions web sont longues (30 jours d'inactivité, 180 jours au maximum) parce que la PWA hors ligne (D22) en a besoin ; le staff n'a pas ce besoin. L'id du compte en données authentifiées empêche de recopier un secret sur un autre compte.                                                                                                                                                                                                                                                                  |
| D43 | **Partage hors périmètre** : la règle « un seul participant » est maintenue, et aucune route ne permet de chercher ou de lier un autre compte. Le modèle cible (§8 du plan) est consigné dans D-08. _Amendée par D76 (2026-12-01) : le partage entre plongeurs passe par une proposition pré-remplie (connexions, `dive_shares`) ; D-08 reste la cible du mode club._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Le partage demande son propre consentement (données de santé d'un tiers), RG-22 et le pull élargi : c'est une feature à part entière.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| D44 | **`DEV_AUTH_STUB` supprimé** (variable, validation, branche du garde) au lot 6b (2026-11-26). Les tests sans base remplacent `SessionService` par un faux. Le seed crée de vrais comptes (`@example.test`, mot de passe lu dans `SEED_PASSWORD`, sans valeur par défaut). Le staff est créé par la commande `account:create-staff`. **`NODE_ENV` devient obligatoire** (lot 0).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Supprime le risque d'un `NODE_ENV` oublié qui accepterait le stub (§11). Aucun secret dans le dépôt.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| D45 | **Accueil public** (spec `design/pages/accueil.md`, captures 50 à 53) : une page publique de présentation avec la carte d'authentification dans le hero (≥ 1024 px), des écrans dédiés `/login` et `/signup` en dessous. L'accueil **n'importe aucun code de l'app connectée** (routes de l'app chargées à la demande ; vérifié par `pnpm --filter web run check:public-bundle`, en CI) ; aperçu produit en images WebP dans `public/marketing/` ; promesses pilotées par `features.offline`, `features.signup` et `privacy.copy` ; méta SEO et Open Graph, sans pré-rendu.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Le premier écran vu par un visiteur doit rester léger (éco-conception) et ne rien promettre que le produit ne livre pas.                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Décisions prises pour la mise en ligne de la bêta fermée (**2026-11-28**). Détail : §12. D46 à
D60 sont réservées au plan mobile (`docs/plans/mobile-foundations.md`).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Raison                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D61 | **Caddy** est le reverse proxy **et** le serveur des fichiers statiques de la prod (`deploy/Caddyfile`, image `caddy:2.11-alpine`).                                                                                                                                                                                                                                                                                                                                                                           | HTTPS automatique (Let's Encrypt, renouvellement, HTTP/3) sans certbot ni cron, et une configuration de quelques dizaines de lignes. Un seul processus pour le TLS, le proxy, la compression et les en-têtes.                                                                                                                                                                           |
| D62 | **Fronts sans conteneur Node** : web et admin sont construits dans un stage de `deploy/caddy/Dockerfile`, et seuls leurs `dist/` sont copiés dans l'image Caddy (`/srv/web`, `/srv/admin`).                                                                                                                                                                                                                                                                                                                   | Éco-conception : deux SPA statiques n'ont besoin d'aucun runtime. Une image de 69 Mo, aucun processus Node de plus à surveiller.                                                                                                                                                                                                                                                        |
| D63 | **Même origine en prod** : `/api/*` est proxifié vers `api:3000` sur le domaine web **et** sur le domaine admin, chemin inchangé (préfixe global `api` conservé). Aucun CORS ; `ALLOWED_ORIGINS` vaut `https://${WEB_DOMAIN},https://${ADMIN_DOMAIN}`. Les fronts utilisent `/api` par défaut, sans variable `VITE_*` au build.                                                                                                                                                                               | Prolonge D34 : cookies `__Host-` propres à chaque domaine, `SameSite=Strict` sans exception, aucun en-tête CORS à maintenir. Pas de réécriture de chemin : dev (proxy Vite) et prod se comportent de la même façon.                                                                                                                                                                     |
| D64 | **Seul Caddy publie des ports** (80, 443, 443/udp). `api` et `db` n'ont pas de `ports:` et ne sont joignables que sur le réseau du compose.                                                                                                                                                                                                                                                                                                                                                                   | Docker écrit ses propres règles iptables et contourne ufw : un port publié serait exposé à Internet quoi que dise le pare-feu.                                                                                                                                                                                                                                                          |
| D65 | **Migrations de prod sans build** : `migration:run:prod` lance la CLI TypeORM (dépendance de prod) sur `dist/database/data-source.js`, par `docker compose … run --rm api npm run migration:run:prod`. C'est une étape explicite du déploiement (`migrationsRun: false` reste la règle).                                                                                                                                                                                                                      | L'image ne contient ni sources ni `nest build`. npm est livré avec l'image Node : pnpm reste absent du runtime, et le script de `package.json` reste la seule définition de la commande.                                                                                                                                                                                                |
| D66 | **pnpm sans corepack** dans les images : `npm install -g` de la valeur exacte de `packageManager` (lue par `node -p`), `pnpm fetch` puis `install --offline --frozen-lockfile` filtré, et `pnpm deploy --prod` pour l'api (`files: ["dist", "!dist/**/*.map"]`).                                                                                                                                                                                                                                              | Corepack n'est plus livré avec Node ≥ 25. Une seule source de version. `fetch` met les paquets en cache sur le seul lockfile. L'api n'a aucune dépendance workspace de prod (`@e-deep/shared` = types effacés au build) : `deploy` fonctionne sans `injectWorkspacePackages`. Seul `deploy` reste en ligne, car il revérifie la politique supply-chain sur les métadonnées du registre. |
| D67 | **`trust proxy` = 1** en prod (`TRUST_PROXY=1`, Caddy étant le seul saut).                                                                                                                                                                                                                                                                                                                                                                                                                                    | `req.ip` (limitation par IP, D35) et `req.protocol` viennent du `X-Forwarded-*` de Caddy, qui ignore celui du client ; un nombre de sauts exact empêche un client de choisir son IP.                                                                                                                                                                                                    |
| D68 | **`LogSafeLogger`** passé à `NestFactory.create` : aucune stack dans les logs hors `development` et `test` (§9.10).                                                                                                                                                                                                                                                                                                                                                                                           | Le log de `@nestjs/typeorm` à l'échec de connexion contient l'hôte et le port de la base dans sa stack. Un `NODE_ENV` inconnu compte comme la production (fail-safe).                                                                                                                                                                                                                   |
| D69 | **Basic auth Caddy devant tout le domaine admin** pendant la bêta, API comprise (hash bcrypt fourni par l'environnement), en plus de la connexion staff et du TOTP. L'en-tête `Authorization` est retiré avant le proxy. L'allowlist `remote_ip` est l'alternative documentée.                                                                                                                                                                                                                                | Défense en profondeur : le back-office n'est même pas atteignable sans un premier secret, et aucune surface de l'API admin n'est exposée aux scanners. Les identifiants basic n'atteignent jamais l'API.                                                                                                                                                                                |
| D70 | **Compose de prod** : un seul `deploy/.env.prod` (interpolation par `--env-file`), un bloc `environment:` **par service** avec ses seules variables, et chaque service buildable a à la fois `build:` et `image: ghcr.io/…:${TAG:-latest}`.                                                                                                                                                                                                                                                                   | Moindre privilège : Caddy ne voit pas le mot de passe de la base, l'API ne voit pas le hash basic. Les mêmes fichiers servent au build sur le VPS aujourd'hui et au pull depuis GHCR demain.                                                                                                                                                                                            |
| D71 | **Sauvegardes chiffrées hors du serveur** : `pg_dump -Fc` quotidien (timer systemd de l'hôte), chiffré par `age` vers une clé publique dont la clé privée reste chez l'exploitant, 7 jours sur le VPS et 30 jours sur OVH Object Storage (région GRA) via `rclone`. Le déchiffrement d'une restauration se fait sur la machine de l'exploitant.                                                                                                                                                               | Données de santé (§9) : ni un serveur compromis ni le stockage ne peuvent lire une sauvegarde. Hors du VPS, en France. `age` et `rclone` sont deux binaires simples, sans démon ; aucun conteneur de plus.                                                                                                                                                                              |
| D72 | **Déploiement continu au merge dans `main`** : la CI construit les images api et caddy à chaque PR (sans push) et, sur `main`, les pousse sur GHCR (**publiques**, tag = SHA complet) ; si les 6 checks sont verts, le job `deploy` les installe sur le VPS. `main` est protégée (PR et checks obligatoires, admins compris).                                                                                                                                                                                 | Un merge validé par toutes les gates part en prod sans geste manuel ni build sur le VPS (fin du pic de ~950 Mo). Images publiques : dépôt public, aucun secret dedans, aucun jeton de lecture à gérer sur le serveur. Une PR non mergée ne déploie jamais.                                                                                                                              |
| D73 | **Migrations rétrocompatibles (expand/contract) obligatoires** : une migration doit laisser fonctionner le code de la version précédente (ajouter avant d'utiliser, cesser d'utiliser avant de supprimer, en deux déploiements).                                                                                                                                                                                                                                                                              | Le retour arrière automatique remet l'image précédente sur le schéma déjà migré, sans `migration:revert` : seul un schéma compatible avec les deux versions rend ce retour sûr.                                                                                                                                                                                                         |
| D74 | **Déploiement par SSH avec une clé à commande forcée** (`restrict,command="/usr/local/bin/edeep-deploy"`) : le script n'accepte qu'un SHA de `origin/main` dont les images existent, sauvegarde la base (D71) avant de migrer, vérifie la santé et revient à la version précédente en cas d'échec. Clé d'hôte épinglée dans les secrets de l'environnement `production`.                                                                                                                                      | Une clé volée ne donne ni shell ni tunnel : au pire, redéployer un commit déjà mergé. Pas d'agent ni de service tiers sur le VPS (au contraire d'un outil qui tire les images) ; les migrations gardent un ordre maîtrisé.                                                                                                                                                              |
| D75 | **L'inscription proposée par le front vient de l'API** : `GET /api/auth/registration` (public, `no-store`) renvoie `{ open }` d'après `REGISTRATION_ENABLED`. Le loader de l'entrée publique la charge après la vérification de session (qui vide le cache sans session), avant le premier rendu, et renvoie `/signup` vers `/login` si elle est fermée ; les composants la lisent par `useRegistrationOpen`. Inconnue (API en panne, plus de 3 s) = fermée. Le drapeau de build `features.signup` disparaît. | Ouvrir ou fermer l'inscription pour une campagne de bêta-testeurs ne demande plus ni PR ni build : une variable et un redémarrage de l'API. Plus de double source à aligner à la main. L'API reste l'autorité (`403 registration-closed`).                                                                                                                                              |

Décisions prises pour les connexions entre plongeurs et les propositions de plongée
(**2026-12-01 → 2026-12-03**, **livrées** : lots 0 à 5, PR #46 à #50 ; migrations
`AddDiverConnections` et `AddDiveShares`). Détail : `docs/plans/buddy-connections.md` ; modèle
de données : `docs/data-model/decisions.md` (D-46 à D-53).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Raison                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D76 | **Partage entre plongeurs par proposition pré-remplie, pas par événement partagé.** Quand une plongée est enregistrée avec, dans sa palanquée, un contact relié à une connexion acceptée, cette connexion reçoit une proposition : les données de l'**événement** (date, heure, conditions, site) et la palanquée filtrée (l'expéditeur, plus les membres eux-mêmes connectés au destinataire). Le destinataire saisit **ses propres** mesures et enregistre par le `POST /api/dives` habituel. **Aucune donnée de participation** (profondeur, durée, bloc, notes…) n'est transmise. L'invariant « un événement = une participation », le `CASCADE` de `fk_dive_events__creator_id` et RG-22 restent vrais ; le pull n'est pas élargi ; aucun consentement spécifique. **Amende D43** ; D-08 reste la cible du **futur mode club** (un directeur de plongée saisit pour la palanquée).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Couvre le besoin (« mon binôme retrouve notre plongée sans tout ressaisir ») sans saisir la donnée de santé d'un tiers, donc sans consentement propre, sans pull élargi ni transfert de propriété. Perte assumée : chaque binôme garde sa copie, qui peut diverger ; parade : la provenance « Proposée par … ». Décision du porteur. |
| D77 | **Connexions entre comptes** (`diver_connections`, « connexions » dans l'interface ; « binômes » et `buddies` restent les contacts privés) : relation symétrique, demande puis acceptation, une ligne par paire ordonnée, refus et rupture = suppression, non synchronisée. **Lien ou QR = connexion acceptée** (montrer son QR vaut consentement, celui qui scanne confirme à l'écran). **Recherche par pseudo exact** (`handle`), seulement si la cible est `discoverable` (désactivé par défaut) : elle crée une demande. Blocages silencieux dans les deux sens. Ni recherche floue ni annuaire. Un contact n'est relié (`linked_diver_id`) qu'à une connexion acceptée sans blocage, quel que soit le chemin d'écriture (une seule règle de service, `assertLinkableDiverIn`, D-53 révisée au lot 2). Routes d'aperçu d'invitation, d'acceptation et de recherche limitées par plongeur (seau en mémoire sur le modèle de `login-throttle.ts`) ; **une même 404** pour un token inconnu, régénéré, à soi ou bloqué.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Mise en relation explicite et minimale (RGPD, protection dès la conception) : on ne trouve que quelqu'un qui l'a voulu. Le QR suffit dans le cas courant (sur le bateau), sans e-mail. La réponse unique ne révèle ni un blocage ni l'existence d'un compte.                                                                         |
| D78 | **`INVITE_TOKEN_KEY`** et **`WEB_PUBLIC_URL`** : deux variables obligatoires de l'API, validées par `config/` (clé : base64 canonique d'**au moins 32 octets** ; origine : nue, sans chemin), dans les `.env.example` et `deploy/` (bloc `environment:` de l'api, D70 ; `WEB_PUBLIC_URL` y vaut `https://${WEB_DOMAIN}`). Le token d'invitation est le HMAC-SHA256, par la clé, de la chaîne `<diver_id>:<version>`, en base64url : jamais stocké, recalculable pour réafficher le QR ; la base garde son SHA-256 (`diver_invite_codes`). Un code par plongeur, permanent, régénérable (`version + 1`, l'ancien QR ne marche plus). **Changer la clé invalide tous les QR** (assumé). L'URL du QR vaut `<WEB_PUBLIC_URL>/invite/<token>` (l'API ne peut pas déduire l'origine du web d'`ALLOWED_ORIGINS`). Le token n'apparaît dans aucun log ; aucun log d'accès ne doit être activé sur les chemins `/invite/…` et `/api/invites/…` sans masquage.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Un QR permanent doit pouvoir se réafficher sans stocker de secret réutilisable : une fuite de la base ne donne aucun token valide. Même logique de hash que les sessions (D33).                                                                                                                                                      |
| D79 | **Boîte in-app** `/notifications` (fin du placeholder) avec un **badge** = nombre de propositions en attente (compteur unique de la cloche `GET /api/notifications/count`, lot 2 bis, rafraîchi au focus et après une écriture, sans polling serré ni WebSocket). Pas d'e-mail (lot e-mail, D39) ni de push pour l'instant. _Amendée par D81 : la cloche compte aussi les demandes de connexion reçues._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Le seul événement à notifier en V1 est une proposition ; une boîte suffit et ne demande aucune infrastructure.                                                                                                                                                                                                                       |
| D80 | **API des propositions** : `GET /api/shares`, `GET /api/shares/:id` (pré-remplissage lu dans l'événement source, sans copie, limité à une liste blanche : expéditeur, événement, instantané du site, palanquée filtrée), `POST /api/shares/:id/decline` (rejeu sans effet, `409 share-unavailable` si acceptée) ; `DiveWriteRequest.fromShareId` (accepte la proposition dans la transaction de `POST /api/dives`, idempotent avec le rejeu D29 ; sinon **une seule** erreur, `409 share-unavailable`), `DiveWriteSite.details` (site repris de l'expéditeur, règles de l'API des sites) et `DiveWriteBuddy.linkedDiverId` (nouveau contact seulement) ; `DiveDetail.sharedBy`. Le compteur de la cloche est `GET /api/notifications/count` (D81). Les propositions sont **rapprochées dans `upsertDiveIn`**, même transaction : ajout des manquantes, retrait des en attente sans destinataire, jamais de changement d'une proposition acceptée ou refusée ; une plongée issue d'une proposition ne propose rien en retour à sa source. Migrations purement additives (D73).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Une seule écriture de plongée, quel que soit le canal (web, sync D-39) : le rapprochement ne peut pas être oublié. Aucune file ni tâche de fond. Un refus n'est pas représenté à chaque nouvel enregistrement.                                                                                                                       |
| D81 | **La cloche compte les propositions en attente et les demandes de connexion reçues, par un seul endpoint** : `GET /api/notifications/count` → `{ proposals, connectionRequests }` (contrat `NotificationCountResponse`). `proposals` : propositions `pending` du plongeur dont l'événement source est vivant (règle de `GET /api/shares`) ; `connectionRequests` : connexions `pending` dont il est la cible (`requested_by_id` ≠ lui), sans blocage dans un sens ni dans l'autre. Deux `count` dans une transaction `REPEATABLE READ` (comme D23), sur les index existants : mesurés par `EXPLAIN ANALYZE` (base seedée + 10 000 plongeurs, 150 000 connexions, 200 000 propositions, transaction annulée) sous 0,2 ms chacun, donc **pas d'index de plus**. Module `modules/notifications/` en SQL, sans service des features `connections` ni `dive-shares`. Le badge affiche la somme ; le bandeau « demandes de connexion » de `/notifications` lit le même appel. `no-store` (`SessionGuard`). Pas de `GET /api/shares/count`. Amende D79.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Un seul appel léger, rafraîchi au focus et après une écriture, pour tout ce qui attend le plongeur ; une notification de plus = un champ de plus. Pas de dépendance croisée entre les deux features. Décision du porteur (2026-12-01).                                                                                               |
| D82 | **QR d'invitation par `lean-qr`, route `/invite/:token`** : `lean-qr` (2.7, MIT, aucune dépendance, types fournis, maintenue) produit la matrice ; le composant `shared/ui/QrCode` la trace en **un seul `<path>` SVG** (pas de `dangerouslySetInnerHTML`), correction **M** fixée, marge de **4 modules**, modules `abyss` sur fond `textHigh`, `role="img"`. La lib n'est importée que par les routes connectées chargées à la demande (hors du bundle public, `check:public-bundle`). Écartées : `uqr` (0.x, moins active), `qrcode` (dépendances Node). Pas de scanner dans l'app (l'appareil photo du téléphone suffit). Plein écran mobile : Wake Lock si disponible, relâché à la fermeture et sur `visibilitychange`. La route d'invitation reste **`/invite/:token`**, déjà construite par l'API (D78) et imprimée dans des QR permanents : jamais de redirection depuis un autre chemin. Page sous `requireSession` (`safeNext` l'accepte), mise en page épurée hors `AppShell` ; le token ne vit que dans la clé de l'aperçu (`gcTime: 0`), jamais loggé ni persisté.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | QR en SVG net à toute taille, sans dépendance ni code exécuté hors React ; correction M + marge standard = lecture fiable par les appareils photo, vérifiée en décodant une capture. Une URL imprimée ne peut plus changer.                                                                                                          |
| D83 | **`GET /api/buddies`** : contacts vivants du plongeur → `{ buddies: [{ id, firstName, lastName, linkedDiverId, diveCount }] }` (`BuddyListResponse`). `diveCount` = plongées vivantes du plongeur dont la palanquée contient le contact (même règle que le dashboard). Tri : `diveCount` décroissant, puis nom et prénom en collation ICU `und-x-icu` (casse et accents ignorés, présente dans toutes les images `postgres:18`), puis id. Sert l'association d'une connexion à un contact (suggestion « même prénom et nom », « Déjà associé à … »), la ligne « Contact : … · N plongées » de `/buddies` et le badge « E-Deep » de la palanquée du formulaire. Contrôleur GET seul dans `modules/buddies` ; `PUT /api/buddies/:id/link` reste avec les connexions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Aucun endpoint ne listait les contacts (le formulaire les déduit du carnet, sans ceux qui n'ont aucune plongée ni `linkedDiverId`). Un seul appel léger, plutôt que d'élargir `ConnectionView` et `DiveBuddyRef`. La collation par défaut de la base trie par octets (« Élise » après « Zola »).                                     |
| D84 | **Boîte des propositions et vraie cloche** : `GET /api/shares` enrichi (additif, D73) : chaque `ShareSummary` porte `site { name, locality, region, latitude, longitude }`, `entryType`, `seaState`, `diveCenter` et `team` (palanquée filtrée de RG-52, l'expéditeur en premier, **même requête** que `GET /api/shares/:id`, ensembliste pour toute la liste) ; `siteName` reste. Le web lit la boîte en **un seul appel**. « Nouveau site pour toi » et le pré-remplissage partagent **une seule** règle pure, `findMatchingSite` (`@e-deep/client/sites`, lot 1c ; `shared/sites/lib/` à l'origine) (même nom, casse et accents ignorés, et moins de 200 m quand les deux sites ont une position), sur la liste des sites déjà en cache. La cloche (`shared/notifications` : `useNotificationsCount`, `NotificationsBell`, `NotificationsAnnouncer`) affiche la somme de D81 sur la barre mobile, l'en-tête du dashboard et la sidebar ; nom « Notifications » à 0, sinon « Notifications, N en attente » ; annonce polie seulement quand la somme change ; rafraîchie au retour du focus, comme la liste des propositions (`GET /api/shares`, pour que la boîte suive la cloche ; seules exceptions au défaut de D24), sans polling. **Fin du `dot` codé en dur** (la prop `dot` d'`IconButton`/`IconLink` devient `count`). Formulaire `/dives/new?share=:id` : mode `share`, brouillon `share:<id>`, `fromShareId` à la création, `site.details` pour un nouveau site, `linkedDiverId` pour un nouveau contact ; il attend `GET /api/buddies` (jamais de contact deviné) ; `409 share-unavailable` → bandeau, saisie gardée, envoi suivant sans proposition. | Une boîte en N+1 appels ou une règle « même site » dupliquée finiraient par diverger ; la cloche ne doit plus annoncer ce qui n'existe pas.                                                                                                                                                                                          |

Décisions des fondations de l'app mobile compagnon, prises avec le plan fondations (2026-11-27,
`docs/plans/mobile-foundations.md`, D46 à D60) et le plan de l'app (2026-12-12 et 2026-12-15,
`docs/plans/mobile-app.md`, D85 à D90, puis D91). Celles qui encadrent le code de l'app (D56, D57, D58,
D60, D87, D88, D90) sont entrées avec le lot 0 de l'app (**M0**, 2026-12-15), avant la première
ligne de `apps/mobile` (D90) ; les autres avec F4 (2026-12-22), après les lots 1 à 3. Celles du
modèle de données (D-39 à D-45, D-54) sont dans `docs/data-model/decisions.md`. D86 est entrée
avant la phase D (2026-12-22), D91 avec la session S1 de cette phase (2026-12-22) ; D89 avec
le lot 1f (2026-12-29).

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Raison                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D46 | **Le hors ligne est porté par l'app mobile ; le web reste en ligne.** Le web n'ajoute ni IndexedDB, ni file d'écriture, ni service worker de données. Les justifications « PWA hors ligne » de D22, D25 et D42 se lisent désormais « app mobile hors ligne » ; les identifiants client (D22, D-02) et le carnet complet (D25) restent valables pour le web. Les durées de session web (D42) ne changent pas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | L'usage hors ligne est un usage de terrain (bateau, site isolé), naturellement mobile ; un seul client hors ligne divise par deux le code de sync à maintenir pour une personne seule. Amende D22, D25, D42.                                                                                                                                                                                                             |
| D47 | **Deux paquets runtime : `@e-deep/client` et `@e-deep/design-tokens`, en sources TS exposées par `exports` (`types` et `default` vers `src/…`), sans build.** `@e-deep/client` est découpé en sous-chemins (`./http`, `./guards`, `./session`, `./consent`, `./format`, `./model`, `./contracts`, `./dives`, `./dive-form`, `./sites`, `./ids`, `./sync`, `./testing` ; `./model` ajouté au lot 1c, `./dive-form` au lot 1f, D89), `sideEffects: false`, imports internes sans extension. **Ni React, ni DOM, ni TanStack, ni router** dans les paquets : hooks, contextes, `ErrorBoundary`, loaders, stockage, SCSS et `env` restent dans chaque app. L'API n'importe jamais ces paquets (`no-restricted-imports` dans le bloc `apps/api/**`).                                                                                                                                                             | Vite et Metro transpilent les paquets workspace : un build ESM (prévu par §6) ajouterait une étape de build et de watch avant `typecheck` et `dev` dans trois apps, sans consommateur CommonJS. Sans React dans les paquets, aucun risque de double instance de React. Deux paquets plutôt qu'un : l'admin n'utilise pas les tokens, et leur cycle de vie (générateur SCSS) est différent. Amende D13 et §6.             |
| D48 | **Transport injectable, sans DOM.** `createApiClient({ baseUrl, fetch, auth, timeoutMs, onSessionError })`, avec `auth` = `{ kind: 'same-origin-cookie' }` (web, admin : `credentials: 'same-origin'`) ou `{ kind: 'bearer', token }` (mobile : `credentials: 'omit'` et en-tête `Authorization`). `fetch` est injecté et typé par une interface minimale du paquet ; URL par concaténation après validation de la base ; timeout par `AbortController`. Garde-fous : `lib: ["ES2023"]` sans `DOM` et `types: []` dans `packages/client/tsconfig.json` ; `no-restricted-globals` (`window`, `document`, `navigator`, `location`, `localStorage`, `sessionStorage`, `fetch`, `crypto`, `BroadcastChannel`, `requestAnimationFrame`), `no-restricted-imports` (`react*`, `react-native`, `@tanstack/*`, `react-router`), `import.meta` interdit ; tests Vitest en `environment: 'node'`.                      | Le même client sert le cookie same-origin et le Bearer sans branche par plateforme. Le typage sans DOM rend une dépendance au navigateur impossible à compiler, l'ESLint couvre les globaux typés ailleurs (`crypto`, `fetch`). Aucune dépendance nouvelle.                                                                                                                                                              |
| D49 | **UUIDv7 écrit dans `@e-deep/client/ids`** : `uuidv7(now, fillRandom)`, aléa injecté (`crypto.getRandomValues` côté web, `expo-crypto` côté mobile). Le web passe ses ids de plongée et de site au v7 ; le serveur tire la participation en v7 ; le canal de sync exige le v7 pour un id créé par le client (D-45).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | D-02 demande du v7, le code tire du v4. `crypto.randomUUID` n'est pas garanti sous Hermes et `expo-crypto` ne fournit que du v4 ; une vingtaine de lignes évitent la dépendance `uuid`.                                                                                                                                                                                                                                  |
| D50 | **Tokens dans `packages/design-tokens/src/tokens.ts`** (source unique). `apps/web/scripts/generate-tokens.ts` les importe et produit le même SCSS ; le mobile importe les sous-objets compatibles. Dans un second temps, les courbes de `motion.ease` deviennent des tuples `[x1, y1, x2, y2]` (lus par `Easing.bezier`), converties en `cubic-bezier()` par le générateur ; `shadow` reste en chaînes CSS, que React Native accepte dans `boxShadow` depuis la 0.76 (nouvelle architecture). Amendée le 2026-12-15 (lot 1e) : la structuration de `shadow` est abandonnée. Polices système sur mobile en V1.                                                                                                                                                                                                                                                                                               | Évite une seconde source à recopier à la main. Amende la règle de `CLAUDE.md` (« tokens édités uniquement dans `src/design/tokens.ts` ») et §5.                                                                                                                                                                                                                                                                          |
| D51 | **Audience `mobile` par Bearer opaque**, dans la table `sessions` (CHECK étendu). Token de 32 octets base64url préfixé `edm_`, SHA-256 en base comme D33. Routes dédiées `POST /api/mobile/auth/login` et `POST /api/mobile/auth/logout` : le token est renvoyé **dans le corps** (`MobileLoginResponse` : `{ token, expiresAt, me }`, `expiresAt` ajouté au lot 2), jamais en cookie, et stocké par l'app dans le Keychain / Keystore. Pas de JWT, pas de refresh token. Rôle `diver` seulement. Le contrôle onboarding et consentement s'applique à toute audience autre que `admin`.                                                                                                                                                                                                                                                                                                                     | D33 tient : une seule API, révocation immédiate (perte du téléphone, « déconnecter tous les appareils », suppression du compte), et sans refresh token aucune course access/refresh pendant un rejeu hors ligne. Le préfixe permet aux scanners de secrets de repérer une fuite. Amende D33 (« le corps ne contient jamais le token ») et §6 (« aucun token dans ces types ») pour cette seule réponse.                  |
| D52 | **Audience déduite du crédit hors `/api/admin/*`.** Les routes métier sont partagées : sur un chemin non admin, un cookie web donne `web`, un `Authorization: Bearer` donne `mobile`. **Cookie de session et Bearer dans la même requête : `401 unauthenticated`**. En mode Bearer, les cookies sont ignorés. Décorateur `@Audiences(...)` pour restreindre une route (`/api/sync/*` : `mobile` ; fusion de sites, dashboard : `web`). `OriginGuard` laisse passer une méthode non sûre sans `Sec-Fetch-Site` ni `Origin` seulement si la requête porte un Bearer **sans** cookie de session, ou si la route porte `@NativeClient()` (le seul login mobile) ; un `Sec-Fetch-Site` présent doit toujours valoir `same-origin`.                                                                                                                                                                               | Un Bearer n'est pas un crédit ambiant : un site tiers ne peut ni l'ajouter (pas de CORS, donc pas de preflight accepté), ni envoyer du JSON (`JsonBodyGuard`), ni lire la réponse du login. Refuser le mélange cookie + Bearer ferme le contournement où un navigateur ajouterait un Bearer pour échapper à l'`OriginGuard` tout en portant un cookie. Amende D34 et D37.                                                |
| D53 | **Durées mobiles : 90 jours d'inactivité, 180 jours au maximum**, `touch` au plus une fois par heure ; pas de `rememberMe`. Rotation au login (et au changement de mot de passe fait depuis le mobile, hors V1) ; pas de rotation à l'usage. Limitation des tentatives : seaux `LoginThrottle` existants, seau IP plus large sur `@NativeClient` (rafale 60), seau email inchangé. `auth_events` : types existants, sans colonne d'audience.                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Un téléphone hors ligne ne fait pas de `touch` : 30 jours couperaient une saison d'expédition. 90 jours s'alignent sur `SYNC_PURGE_HORIZON_DAYS` (au-delà, une sync complète est exigée de toute façon). 180 jours bornent l'exposition d'un appareil perdu. Une rotation à l'usage créerait une course avec les requêtes rejouées. Les opérateurs mobiles mettent beaucoup d'utilisateurs derrière une même IP (CGNAT). |
| D54 | **Canal de synchronisation `/api/sync/*`**, réservé à l'audience `mobile` : `POST /api/sync/push` et `GET /api/sync/pull` (protocole : D-39 à D-41). Débit limité **par session** (seaux à jetons généralisés depuis `LoginThrottle` dans `common/rate-limit/`, en mémoire comme D35) : push en rafale de 10 puis 1 toutes les 6 s, pull en rafale de 60 puis 1 par seconde (`SyncThrottle`, clé HMAC de la session) ; **un seul push en cours par plongeur** (`SyncPushGate`, en mémoire : `429`, ajouté à la revue sécurité du lot 3c) ; corps du push à 16 niveaux d'imbrication au plus. Limite du corps JSON rendue explicite dans `configure-app.ts` (100 kB). Compression des réponses par le reverse proxy, pas de middleware. `Cache-Control: no-store` (déjà posé par `SessionGuard`, plus `NoStoreGuard` sur le contrôleur mobile public). Aucun log du push ni du pull.                         | La clé par session évite de pénaliser un CGNAT. 100 kB couvrent un lot de 25 plongées complètes. Sans dépendance (`@nestjs/throttler`, `compression`).                                                                                                                                                                                                                                                                   |
| D55 | **Purge planifiée par une commande** `pnpm --filter api run purge` (même modèle que `account:*`), lancée chaque jour par un timer systemd (`deploy/purge/`, 04:30 UTC, modèle D71). Pas de `@nestjs/schedule`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `PurgeService` existe mais n'est jamais appelé ; une commande est testable et ne tourne pas dans chaque instance de l'API.                                                                                                                                                                                                                                                                                               |
| D56 | **App mobile : Expo (SDK 58) en CNG**, dev builds (SQLCipher et MapLibre sont absents d'Expo Go), builds locaux, EAS Submit pour les stores, pas d'EAS Update en V1. **Expo Router** (routes dans `apps/mobile/src/app/`), **TanStack Query au-dessus de SQLite** (`networkMode: 'always'`, aucun cache persisté), **expo-sqlite en SQL brut** (migrations par `PRAGMA user_version`, pas d'ORM), **MapLibre React Native** avec une carte **en ligne** en V1. Pas de NetInfo : sync au retour au premier plan, après chaque écriture locale et par tirer-pour-rafraîchir. Pas de sync en arrière-plan en V1. SDK 59 : une PR dédiée dès sa sortie stable, après vérification de MapLibre et SQLCipher (amendée par D93).                                                                                                                                                                                   | Le moins de dépendances possible, toutes de premier parti sauf MapLibre (même moteur que le web, pas de clé Google). Même modèle mental et mêmes clés que le web pour TanStack. WatermelonDB impose son propre protocole, incompatible avec D-03 et D-12 ; op-sqlite est hors SDK. Monter de SDK avant les écrans coûte le moins.                                                                                        |
| D57 | **Données de santé sur l'appareil** : une base SQLCipher **par plongeur** (`useSQLCipher`), clé de 32 octets aléatoires dans `expo-secure-store` en `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, base refusée à l'ouverture si `PRAGMA cipher_version` est vide. Purge (base, `-wal`, `-shm`, clé, token, cache de requêtes, cache de tuiles) au logout, à la suppression du compte, au changement de plongeur et au premier lancement après réinstallation (le Keychain iOS survit à la désinstallation). Base et SecureStore exclus des sauvegardes iCloud et Android. Un seul compte actif. Sélecteur d'apps masqué (`expo-screen-capture`), captures autorisées.                                                                                                                                                                                                                                              | RGPD art. 9 : chiffrement au repos et clé non migrable. Sans SQLCipher, `PRAGMA key` est ignoré sans erreur : le contrôle `cipher_version` couvre cet échec silencieux. Apple 5.1.3(ii) interdit les données de santé dans iCloud.                                                                                                                                                                                       |
| D58 | **Exception de style : `StyleSheet.create` dans `apps/mobile` uniquement** (§5), valeurs tirées de `@e-deep/design-tokens`, aucune couleur, taille ou espacement en dur, pas d'objet de style en ligne dans le JSX. `react-native` est interdit hors `apps/mobile` ; SCSS, Tailwind et `react-dom` sont interdits dans `apps/mobile`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | React Native n'a ni CSS ni SCSS ; l'exception est bornée comme celle de Tailwind dans l'admin, avec un garde-fou ESLint (`no-restricted-syntax` sur les littéraux de couleur hors `src/theme/` et sur `style={{…}}`).                                                                                                                                                                                                    |
| D59 | **Périmètre V1 compagnon.** Inclus : connexion, carnet (recherche, filtres, groupage par mois de `selectDives`), détail, saisie et édition hors ligne (site créé par son nom, binômes existants ou par nom), suppression d'une plongée, carte des sites (en ligne) et liste hors ligne, état de la sync et conflits, **re-consentement natif**, réglages minimaux (déconnexion, déconnecter tous les appareils, **suppression du compte native** avec mot de passe ressaisi, effacer les données de cet appareil, version, mentions et attributions). Exclus : inscription, onboarding initial (message et lien vers le web), dashboard et statistiques, gestion fine des sites, gestion des binômes, changement de mot de passe, export, partage.                                                                                                                                                          | Apple (5.1.1(v)) et Google Play exigent un chemin de suppression du compte dans l'app. Le re-consentement est bloquant pour la sync (`403 consent-required`) : le renvoyer au web couperait le terrain. Le reste de la gestion fine reste sur le web.                                                                                                                                                                    |
| D60 | **`apps/mobile` dans le monorepo** : `nodeLinker` reste `isolated` (`hoisted` est global au workspace, en dernier recours seulement) ; Metro configuré par `expo/metro-config` ; ESLint et Prettier centralisés (D15), sans `eslint-config-expo` ; tests Jest 30 + `jest-expo` + `@testing-library/react-native` pour l'UI, logique métier et protocole de sync testés en Vitest dans `packages/client` ; CI : `lint`, `typecheck`, `test` et `expo export` (pas de build natif). Exclusions `minimumReleaseAge` et entrées `allowBuilds` ajoutées au lot 0, chacune justifiée dans `pnpm-workspace.yaml`.                                                                                                                                                                                                                                                                                                  | Une seule configuration de lint et de format. `expo export` prouve la résolution des paquets workspace par Metro sans chaîne native en CI.                                                                                                                                                                                                                                                                               |
| D85 | **Le push de sync rapproche les propositions comme le web** (validée le 2026-12-15). `DiveWriteService.writeIn(manager, diverId, request, mode)` (D-39) appelle `reconcileSharesIn` dans la transaction de l'enregistrement, en modes `create`, `replace` et `sync` ; un `dive-delete` poussé traite les propositions de l'événement comme `DELETE /api/dives/:id` (`tombstoneDiveIn`, D-43). Un enregistrement `rejected` ou `invalid` ne touche aucune proposition. Le contrat du push n'a ni `fromShareId` (pas d'acceptation de proposition depuis le mobile en V1) ni `linkedDiverId` (envoyés : `_unknown`). Modèle : D-54.                                                                                                                                                                                                                                                                           | Sans cela, une plongée saisie sur le bateau ne proposerait rien à la palanquée connectée, et une modification faite sur le mobile laisserait des propositions périmées. Un seul chemin d'écriture (D-39) garde une seule règle de rapprochement.                                                                                                                                                                         |
| D87 | **Build et distribution.** Dev builds locaux (`npx expo run:ios`, `npx expo run:android`) ; builds de release locaux (`eas build --local`) ; soumission par EAS Submit, lancée par le porteur (jamais par un agent). Bêta : **TestFlight** (testeurs internes puis externes) et **test interne Google Play**, puis test fermé. Publication publique seulement quand l'inscription ouvre (D39). Version marketing `x.y.z` dans `app.config.ts`, numéro de build incrémenté par EAS (`autoIncrement`, source distante ; compte Expo et `projectId` à partir de M7). Pas d'EAS Update (D56).                                                                                                                                                                                                                                                                                                                   | Une personne seule, sans Mac en CI : les builds natifs restent sur le poste. TestFlight et le test interne ne demandent pas d'ouvrir l'inscription. Un numéro de build géré par EAS évite les collisions de soumission.                                                                                                                                                                                                  |
| D88 | **Configuration de l'app.** Variante lue dans `APP_VARIANT` (`development`, `preview`, `production`) ; **absente ou inconnue = `production`**. `EXPO_PUBLIC_API_BASE_URL` par variante : `development`, API du poste sur le réseau local en http, lue dans `apps/mobile/.env.local` (ignoré par git, `.env.example` commité) ; `preview` et `production`, `https://edeep-diving.com/api` (domaine web seul). Le trafic en clair n'est autorisé que pour `development` : sur iOS par l'exception ATS que pose `app.config.ts` selon la variante ; sur Android par le seul build debug (`expo run:android`), le build release l'interdisant ; et le client HTTP refuse une base non HTTPS hors `development`, ce qui ferme le cas d'un build debug d'une autre variante. La variante `development` a son propre identifiant (suffixe `.dev`) et son nom. Aucun secret dans `EXPO_PUBLIC_*` ni dans le bundle. | Le Bearer ne doit jamais circuler en clair hors du poste de dev ; le domaine admin retire `Authorization` (§11). Une variable oubliée retombe sur la configuration la plus stricte (comme D68). Un identifiant distinct laisse le dev build et la bêta cohabiter sur un même téléphone.                                                                                                                                  |
| D86 | **Maquettes natives dans `apps/mobile/design/`**, même forme que le web : `README.md` (spec, mapping maquette → composants), `pages/*.md` (spec par écran), `screenshots/*.png`, `mockups/` (code exporté par Claude Design, **lecture seule**, jamais importé). Ordre de priorité en cas de conflit : `README.md` § écarts > captures > code. **Captures** : tous les états sur iPhone 6,1" ; sur Android 412 dp, seulement ce qui diffère (onglets, en-tête et retour, sheets, clavier) ; texte à 200 % sur les écrans clés (connexion, carnet, détail, formulaire). **Tous les écrans de la V1 avant M1** (une seule campagne). Un skill projet `implement-native-screen` (§9) en tire les écrans.                                                                                                                                                                                                       | Le web a montré que le handoff dans le dépôt, avec une spec qui prime, évite les allers-retours ; l'agent RN refuse de deviner un visuel. Android ne diffère que par ses conventions de navigation : le maquetter partout doublerait le travail pour peu d'information.                                                                                                                                                  |
| D89 | **Formulaire de plongée pur dans `@e-deep/client/dive-form`** (validée le 2026-12-12, livrée le 2026-12-29, lot 1f) : les modules `form/{model,validation,convert,derived,prefill,sources,timeLink,diveFormReducer}` et `fieldErrorMapping` quittent `apps/web/src/features/dives/` pour le paquet, sans réécriture (règle du lot 1). `useDiveForm`, `draftStore` et `draftPurge` restent dans le web. Nouveau sous-chemin, qui complète D47. Suivent aussi ce dont ces modules dépendent : le port `SaveDive` et ses types (`saveDive.ts`), et `parseNumberInput` / `normalizeNumberInput` (dans `./format`). `sharePrefill` (propositions, web seulement) reste dans le web.                                                                                                                                                                                                                              | Le lot 1c ne déplace que les contrats, `selectDives`, les sites et le format. Sans ce déplacement, M2 réécrirait les règles de validation et de conversion du formulaire : deux sources pour la même règle métier.                                                                                                                                                                                                       |
| D90 | **Ordre et documentation progressive de l'app mobile.** Le lot 0 de l'app (M0) démarre après F1 et F2, en parallèle de F3 (sync). Les décisions qui encadrent le code de l'app (D56, D57, D58, D60) entrent ici avec M0, avant la première ligne de `apps/mobile` ; le reste de D46 à D60 et D-39 à D-45 suit F4. Amende le calendrier documentaire du plan fondations (§9).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Ce document est la source de vérité : une app en `StyleSheet` mergée avant l'exception D58 violerait §5 pendant tout F3. Paralléliser M0 et F3 gagne le temps des dev builds et de SQLCipher, qui ne dépendent pas de la sync.                                                                                                                                                                                           |
| D91 | **Barre d'onglets native** (validée le 2026-12-22, avec la session S1 des maquettes). Les 3 onglets (Carnet, Sites, Réglages) passent par les onglets natifs d'Expo Router (`expo-router/native-tabs`), pas par une barre faite à la main. L'app ne fixe que l'ordre, les libellés, les icônes (SF Symbols sur iOS, Material Symbols sur Android) et la teinte `accent` ; sur iOS 26, le système dessine le fond.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Comportement, accessibilité et apparence du système sans code à maintenir. Coût accepté : fond et hauteur non réglables sur iOS 26, hauteur non mesurable ; ceux des maquettes sont indicatifs (`apps/mobile/design/README.md` § 9).                                                                                                                                                                                     |
| D92 | **Tokens natifs** (validés le 2026-12-22, après la critique des maquettes). Les valeurs propres à l'app mobile (échelle typographique iOS et Android, tailles minimales dont la cible tactile de 44 pt / 48 dp, icônes de 24 et 28, opacité pressée) forment le groupe `native` de `packages/design-tokens/src/tokens.ts`, en deux branches `ios` et `android` aux mêmes clés. `apps/mobile/src/theme/` choisit la branche selon `Platform.OS` (`theme.size`, `theme.hitTarget`, `nativeTextVariant`). Aucune couleur nouvelle : le mobile lit `color` tel quel.                                                                                                                                                                                                                                                                                                                                            | Le générateur SCSS du web ne lit que les groupes qu'il nomme : `native` n'en sort pas, sans toucher au script, alors que des entrées dans `type` ou `layout` seraient apparues dans le SCSS du web. Une seule source reste (D50). Détail des valeurs : `apps/mobile/design/critique.md` § 3.                                                                                                                             |
| D93 | **M1 de l'app mobile démarre sur le SDK 58** (validée le 2026-12-22). La montée au SDK 59 se fait dans une PR dédiée dès sa sortie stable, entre deux lots de M1 au besoin, après vérification de MapLibre et de SQLCipher (`/_dev/db`). Amende D56 (« avant le premier écran »).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `expo@59` est encore sous le tag `next` : attendre bloquerait M1 sans date connue.                                                                                                                                                                                                                                                                                                                                       |
| D94 | **Logo edeep-diving** (validé le 2026-12-21). Un « e » en anneau `textHigh` dont la barre est une vague `accent`, suivi du mot « edeep-diving » : « edeep » en `textHigh` graisse 600, « -diving » en `textLow` graisse 500, sans espace. Ce mot (`BRAND_WORDMARK`, `shared/config/app.ts`) est **distinct d'`APP_NAME`**, qui reste « E-Deep » (titres, textes, consentement santé). Web : `LogoMark` dessine le symbole seul, sans tuile (trait `iconStroke.brand`), `Brand` et l'en-tête de `/welcome` et `/consent` affichent le mot par `Wordmark`, lu d'un seul tenant ; favicons SVG et ICO (web, admin), `apple-touch-icon`, `og:url` et `og:image` (1200 × 630) sur `https://edeep-diving.com/`. Sources et règles d'usage dans le kit du porteur, hors dépôt ; l'app mobile suit dans une PR dédiée.                                                                                              | Le mot reprend le domaine de production. `APP_NAME` entre dans `healthConsentText`, indexé par version (D38) : le changer modifierait le texte d'une version déjà acceptée.                                                                                                                                                                                                                                              |
| D95 | **Icônes et écran de démarrage de l'app mobile** (2026-12-29, suite de D94). Images du kit dans `apps/mobile/assets/`, déclarées dans `app.config.ts` pour toutes les variantes : icône iOS claire, sombre et teintée, icône adaptative Android et sa version monochrome, sur `surface1`. Dépendance `expo-splash-screen` : symbole seul, 120 de large, sur `abyss` ; `StartupScreen` reprend la même image à la même taille tant que l'app se prépare (écran 50).                                                                                                                                                                                                                                                                                                                                                                                                                                          | Le nom affiché reste « E-Deep ». L'écran natif et celui de l'app se suivent sans saut ni flash clair.                                                                                                                                                                                                                                                                                                                    |
| D96 | **Fond de carte : OpenFreeMap, app et web** (2026-12-29, remplace le fournisseur de D30). Style sombre, sans clé ni quota ; attribution « OpenFreeMap © OpenMapTiles Data from OpenStreetMap » affichée sur chaque carte. Web : fait le 2026-12-29 (`MapView`, CSP) ; app : fait le 2026-12-29 (`shared/ui/map/`). Noms de lieux en français, sinon en alphabet latin ; sans noms, les couches de texte sont masquées.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | CARTO exige une clé et limite le cache à 30 jours. OpenFreeMap n'offre aucune garantie de service : l'adresse du style doit pouvoir changer sans publier l'app (à prévoir avant les stores) ; héberger nos tuiles reste possible en V2. Le fournisseur reçoit les zones regardées, jamais une plongée : à dire dans la politique (M7).                                                                                   |

## 11. Points ouverts

Issus de la revue de l'initialisation (2026-11-06). Ils ne sont pas bloquants.

- **Client API (`@e-deep/client/http`)** : un timeout ou une annulation survenant pendant `response.json()`
  est classé `invalid-response` au lieu de `timeout` / propagé.
- **Accessibilité** : le `role="status"` du fallback Suspense est remplacé par une nouvelle région
  live, donc le premier résultat peut ne pas être annoncé. Il faut garder une région live
  persistante autour de la limite Suspense. _Résolu pour `/dives`_ (région persistante dans
  `DivesPage`) ; reste ouvert pour `HealthPanel`.
- ~~**API avant la prod**~~ : soldé à la mise en ligne (2026-11-28, §12). `X-Powered-By` désactivé
  (`configure-app.ts`, test `health.e2e-spec.ts`) et JSON malformé neutralisé
  (`400 validation-failed`, `_body: ['malformed']`, sans extrait du corps : `raw-middleware-errors.ts`,
  test `auth.e2e-spec.ts`) étaient déjà livrés ; logger sans stack : `LogSafeLogger` (D68, §9.10).
  L'option `ssl` de PostgreSQL est sans objet tant que la base reste sur le réseau Docker interne du
  même hôte (à rouvrir pour une base managée ou distante).
- **Tests à ajouter** : ~~rejet CORS d'une origine non autorisée~~ (plus de CORS depuis D34 ; le
  refus d'une origine est couvert par `origin.guard.e2e-spec.ts`) ; ~~timeout d'`apiClient` côté
  admin~~ (le client est commun depuis `@e-deep/client`, dont les tests couvrent le timeout ;
  `validateEnvironment` est couvert depuis le carnet).

Issus du schéma du carnet (2026-11-08) :

- **Contrat front** : `UserLevel` (`'N1'…'N4'`) devra s'élargir dès qu'un niveau non FFESSM sera
  inséré (`toUserLevel` refuse aujourd'hui ces niveaux). (`utcOffsetMinutes` et la date locale ISO
  sont exposés par `DashboardDive` et `DiveSummary`.)
- ~~**Endpoints** : erreurs métier en 500 générique~~ : traduites par `LogSafeExceptionFilter`
  (`common/errors/domain-error-http.ts`, D29).
- ~~**Authentification réelle à brancher avant toute exposition hors dev.**~~ : livrée (D33 à
  D45, lots 0 à 8, 2026-11-20 → 2026-11-27). `NODE_ENV` est obligatoire (lot 0) ; `CurrentDiverGuard`
  a disparu au lot 4 (2026-11-24, D37), le stub `DEV_AUTH_STUB` et son garde-fou au lot 6b
  (2026-11-26, D44) ; le plongeur courant vient du `SessionGuard` (D37).
- ~~**Purge** : `PurgeService.purge()` existe sans planificateur~~ : commande `purge` et timer
  systemd quotidien (D55, lot 3a du plan fondations mobile, §12). Elle purge aussi les sessions
  expirées et les `auth_events` de plus de 180 jours (D40). **Effet assumé** (choix du porteur,
  2026-12-15) : purger un événement source supprimé depuis plus de 90 jours supprime en `CASCADE`
  ses propositions, acceptées comprises ; le destinataire garde sa plongée mais perd « Proposée
  par » (`DiveDetail.sharedBy`).
- ~~**Tombstone renvoyée supprimée**~~ (relevé au lot 3a, 2026-12-16, soldé au lot 3c) : un `upsertIn` qui renvoie
  comme supprimée une ligne déjà supprimée garde son `deleted_at` (D-42), mais l'upsert réécrit la
  ligne et le trigger avance son `updated_at` ; une écriture fondée sur l'ancien `updated_at`
  serait alors refusée comme restauration périmée. Comportement antérieur au lot 3a, inatteignable
  par la sync en V1 (une plongée se supprime par `dive-delete`, donc `tombstoneDiveIn`, qui
  n'écrit rien sur une plongée déjà supprimée ; le mobile ne supprime ni site ni binôme). Ne pas
  « ne rien écrire sur une tombstone » sans précaution : `updateBuddyLevel` réécrit volontairement
  un contact supprimé avec un nouveau niveau avant de le restaurer. **Soldé au lot 3c** (choix du
  porteur, 2026-12-18) : `updateBuddyLevel` n'écrit plus un contact supprimé ; la plongée vivante le
  restaure (`restoreParents`, contrôle `BuddyLinkConflict` compris), puis son niveau est écrit sur
  la ligne vivante. Un test `test:db` vérifie qu'aucun chemin du push ne réécrit une tombstone.
- **Sauvegarde sans délai maximal** (relevé à la revue du lot 3a) : `edeep-backup.service` n'a pas
  de `TimeoutStartSec` ; un `pg_dump` ou un envoi bloqué laisserait l'unité active et empêcherait
  les sauvegardes suivantes. La purge en a un (15 min) ; à ajouter à la sauvegarde.
- **Partage des plongées** (D-08) : transfert des événements partagés à insérer dans
  `DiversService.deleteAccount`, avant le `DELETE`, et passage de `fk_dive_events__creator_id` en
  `RESTRICT`.

Issus du dashboard (phases 1 à 5, 2026-11-07) :

- ~~**Carte** : placeholder SVG~~ : `MapView` en lecture seule (2026-11-19, D31), cadrée sur les sites placés, repères regroupés. Écarts acceptés : l'emprise réelle (Bretagne → Corse) montre toute la France au lieu de la Méditerranée serrée de la maquette ; les grappes sont inertes (« Tous les sites » mène à `/map`) ; le popover n'est plus recadré près des bords ; l'état vide garde un fond CSS (maplibre n'est pas chargé sans site).
- **Données** : le dashboard lit `GET /api/dashboard` (D23, via `useQuery` depuis D24) ; ses chiffres
  sont désormais ceux du carnet des maquettes « Mes plongées » (seed). Les mocks ne servent plus qu'au forçage
  `?state=loading|empty|ready` en dev et aux tests. ~~Le `UserCard` du shell affiche encore
  `mockUser`~~ : il lit `GET /api/me` (`useCurrentDiver()`, D41). La carte placeholder place hors cadre
  les sites éloignés (Lavezzi). Les captions sans donnée de la maquette (« pace stable », « +1h42 ce mois ») ne sont pas affichées. `stats.mainArea` a été ajouté aux types pour « Méditerranée occidentale ».
- **Filtres de période** de la carte : visuels uniquement (état local).
- **i18n** : textes en français écrits dans les composants. Une lib i18n sera à prévoir si une deuxième langue arrive.
- **Pages** : Statistiques, Binômes, Recherche et Notifications sont des placeholders (Carte : D31 ;
  Paramètres : `/settings`, lot 6b de l'authentification). La page Statistiques demandera une lib de graphiques (Visx ou ECharts, couleurs via `tokens.ts`).
- **Accessibilité** : audit fait à la main et par scripts Playwright (axe-core n'est pas installé : à ajouter en CI si on accepte la dépendance). Le menu du compte se ferme au clic extérieur via `focusout`, sans écouteur global.

Issus du carnet « Mes plongées » (revue et audits, 2026-11-13) :

- ~~**API avant la prod** (suite)~~ : soldé à la mise en ligne (§12) :
  - ~~compression HTTP absente~~ : `encode zstd gzip` de Caddy, API comprise (`GET /api/dives` :
    56 kB bruts pour 127 plongées, ~4 kB en gzip, ~2,2 MB bruts au plafond) ;
  - ~~régler `random_page_cost≈1.1` (SSD)~~ : `command: postgres -c random_page_cost=1.1` dans
    `deploy/docker-compose.prod.yml`. Mesure d'origine : avec la valeur par défaut, la liste fait un Seq Scan de
    `dive_events` + Hash Join (36–40 ms pour 4 900 plongées dans une table de 204 000 lignes,
    13 ms avec le réglage). L'index `(creator_id, started_at DESC, id DESC)` a été mesuré : il
    n'est **pas** utilisé, il n'est donc pas créé.
- **Carnet** :
  - le plafond de 5 000 plongées (D25) coupe la liste **sans le signaler** ; le front calculerait
    alors résumé et facettes sur une liste tronquée. Ajouter `total` ou `truncated` au contrat le
    jour où un carnet s'en approche ;
  - `findOne` calcule la numérotation sur tout le carnet pour une seule plongée (acceptable au
    volume prévu) ;
  - la jointure des sites se fait sur le créateur de l'événement, celle du dashboard sur le
    plongeur : même résultat dans le MVP, à aligner avec le partage des plongées (D-08) ;
  - ~~sync des sites : un `locality` omis devient `null` dans l'upsert LWW~~ : tranché par D-22
    (`decisions.md`), tous les champs sont obligatoires à l'écriture ; porté par les DTO de
    `POST` / `PUT /api/dives` (D29), reste à faire pour l'endpoint de synchronisation en lot ;
  - recherche : `normalize('NFD')` refait à chaque frappe sur tout le carnet (0,25 ms pour 127
    plongées, 8,4 ms pour 5 000) ; précalculer le texte normalisé si un gros carnet le justifie.
- **Seed** : pas de transaction globale (les services ouvrent leurs propres transactions) ; un
  échec en cours laisse un état partiel, et relancer le seed le répare. Ses refus (production,
  base non locale, migrations en attente) ne sont pas testés.
- **Tests API** : départage par `id` de deux plongées au même instant, cohérence du numéro
  liste/détail avec des tombstones intercalés, plafond vérifié en base ; l'assertion « 404 sans
  l'id » de l'e2e ne peut pas échouer (le vrai test est en base).
- ~~**Web, identité** : `mockUser` sert encore de propriétaire du carnet et au `UserCard` ;
  `queryClient.clear()` au logout~~ : soldé par D41 (lots 5 et 6) : `useCurrentDiver()` lit
  `GET /api/me`, `mockUser` ne reste que dans les mocks des tests et du forçage `?state=`, et
  `endSession` vide le cache de requêtes et de mutations à chaque fin de session (les clés de
  requête ne contiennent toujours pas l'utilisateur). Reste : le memo de `useDives` dépend de
  l'identité de l'objet `owner`.
- **Web, chargement** : `useHealth` reste sur `use()` + Suspense + `promiseCache` ; deux mécanismes
  coexistent (migration non triviale). Les guards génériques sont communs aux deux
  fronts dans `@e-deep/client/guards` (lot 1a).
- **Web, accessibilité** : un changement de page n'est pas annoncé (la région live garde « N
  plongées dans la sélection ») et, sur mobile, le focus reste en bas de page ; le conteneur focalisé
  après un retry n'a ni rôle ni nom ; les selects « Trier » et « Par page » font moins de 44 px sur
  mobile (AA respecté, pas la règle du projet).
- **Web, divers** : en mode forcé `?state=error` (dev), « Réessayer » appelle l'API ;
  `isDateString` accepte d'autres formats que celui du contrat ; les couleurs d'avatar sont
  dérivées de l'id dans `/dives` mais pas dans le dashboard ; commentaire « white initials » de
  `tokens.ts` inexact (les initiales sont en `textHigh`, ≥ 4,52:1) ; `docs/data-model/schema.md`
  ne mentionne pas encore `locality`.
- **Écarts visuels acceptés** par rapport aux maquettes : couleurs et ordre des avatars des
  binômes, « Agay · Esterel » et « Saint-Raphaël · Esterel » au lieu de « … · Var », initiales
  « ÉM » (le formateur garde les accents).
- **Tests web** : un échec isolé de `pnpm test`, non reproduit, a été attribué à l'attente de 1 s
  sous charge et corrigé (3 s) ; `useDashboard.test.tsx` utilise `vi.waitFor`, qui reste à 1 s.

Issus du détail de plongée (`/dives/:diveId`, front, 2026-11-16) :

- **Champs du détail** : modélisés (D-13 à D-22), servis par l'API (`AddDiveDetailFields`) et
  **rendus** par la page (2026-11-17). Le guard `isDiveDetail` vérifie chaque champ : un ensemble de
  littéraux par union (`satisfies readonly X[]`), `isCertificationLevelRef`, `isDiveObservation` et
  le niveau des binômes. Toute valeur ajoutée à une union se déploie donc **front d'abord** (D-14).
  `DiveDetailView` groupe les champs par carte (`conditions`, `equipment`, `safetyStop`). Le niveau
  passe par `DiveDetailMember` (propre au détail) : `DiveMember` ne change pas, le dashboard et la
  liste non plus. Dérivés calculés par le front, **jamais servis** : heure de sortie, bar consommés
  (rien si fin > début), % O₂ d'Air ou de Nitrox (21, 32, 36), segment « palier » de la barre de
  temps. Les lignes composées viennent de `diveFacts` (`@e-deep/client/dives`). Décisions et reste :
  - **qualificatif de visibilité** (« Bonne ») : **décidé, non affiché** (2026-11-17) ; aucun
    barème, la perception dépend du milieu ;
  - **libellés des unions** : valeurs et libellés H-18 **validés** (2026-11-17) ;
  - un palier saisi à moitié (contraire au contrat) est traité comme non saisi, et non rejeté ;
  - non modélisés : détail des paliers de déco. (reporté, D-16), hélium, plusieurs blocs.
- **Actions** : « Modifier ma plongée » (`/dives/:id/edit`) et « Dupliquer » (bouton icône à la
  place du menu « … », dont c'est la seule action avec un écran) sont rendus depuis le formulaire
  (2026-11-17). Restent non rendus : Exporter et Supprimer (pas d'endpoint), le lien « Compléter »
  des champs vides (« — · Non renseignée »), « Toutes mes plongées ici » (la query de `/dives` n'a
  pas de filtre par site) et les raccourcis `←` / `→` / `e`.
- ~~**Carte** : décor placeholder~~ : `MapView` en lecture seule centrée sur le site (2026-11-19),
  coordonnées en haut à gauche, pas de carte (ni maplibre) pour un site sans position.
- **`placeholderData` non retenu** : `useQuery` attend un `DiveDetail` complet, que le résumé du
  carnet ne fournit pas (coordonnées, visibilité, paliers) sans valeur inventée ni cast. À la place,
  l'état `loading` de `useDive` porte un `preview` lu dans le carnet en cache, qui affiche l'en-tête
  réel pendant le chargement.
- **Lecture du carnet** : `useDive` lit aussi `GET /dives` (même cache que la liste, non bloquant)
  pour précédente / suivante, record personnel, « Tes plongées ici », « Ta prof. max ici » et
  « N plongées ensemble ». Une API dédiée (voisins, compteurs) éviterait de charger tout le carnet
  sur un accès direct ; à revoir avec la PWA (D22), où le carnet sera local.
- **404 et 400** donnent le même état `not-found` (message neutre, sans l'id).
- **Date locale d'une plongée** : deux mécanismes coexistent. La liste lit le jour dans la chaîne
  ISO (`calendarDay`, `@e-deep/client/format`), le détail décale l'instant de `utcOffsetMinutes`
  (`diveTime` de `@e-deep/client/dives`). Ils divergeraient si le décalage de `date` et
  `utcOffsetMinutes` ne concordaient plus : à unifier dans `@e-deep/client/format`. `teamSizeLabel`
  double en partie `formatDiverCount` (libellés différents).
- **Ordre de lecture sous 1280 px** (écart accepté) : la spec fait remonter la palanquée juste
  après le Déroulé sur mobile et tablette ; les colonnes passent en `display: contents` et `order`
  réordonne les cartes, donc l'ordre visuel (Déroulé, Palanquée, Équipement & gaz, Conditions,
  Notes, Site) diffère de l'ordre du DOM (Déroulé, Équipement & gaz, Conditions, Notes, Site,
  Palanquée). Les cartes n'ont aucun élément focalisable (ordre du focus intact) et sont des
  sections indépendantes ; une grille à aires couplerait les hauteurs des deux colonnes sur desktop.
- **FAB** : masqué dans `AppShell` par `useMatch('/dives/:diveId')` (qui couvre aussi
  `/dives/new`). Un `handle: { fab: false }` sur les routes, lu par `useMatches()`, éviterait un cas
  particulier par page.
- **Carnet converti deux fois** : `useDive` refait `toDiveLog` sur tout le carnet, déjà converti
  par `useDives` (memo distincts, `toSelfMember` recalculé). Négligeable à 127 plongées ; un
  `select` partagé sur `divesKeys.log()` mutualiserait la conversion entre la liste et le détail.
- **Mobile** : la barre du haut est celle de l'application, pas la barre dédiée de la spec (retour,
  modifier, « … »), qui demanderait un slot de page dans `AppShell` ; le FAB est masqué sur
  `/dives/:id`. La maquette met le h1 mobile en 26/30 et les KPI desktop en 40 : on garde `h1` et le
  `KpiCard` partagé (44).
- **Bundle** : +4,5 kB gzip de JS et +1,8 kB gzip de CSS (route non chargée à la demande, comme les
  autres pages) ; les sections du détail ajoutent +3,0 kB gzip de JS et +0,2 kB gzip de CSS.
- **Écarts visuels acceptés des sections du détail** :
  - « — » reste en `textMuted` (≈ 2:1) mais en `aria-hidden` : l'information passe par
    « Non renseigné(e) » en `textLow` (AA) ; la mention des dates est en `textLow`, pas en
    `textMuted` ;
  - la zone (« Méditerranée ») s'affiche aussi sur mobile, où la maquette l'omet ;
  - la carte Conditions est « vide » (« Rien de renseigné ») tant qu'aucune condition n'est
    saisie : la température de fond seule ne compte pas (c'est déjà un KPI). Une fois une
    condition saisie, la ligne « Eau » l'affiche (« 14 °C · fond ») ;
  - icônes du Déroulé et des Notes : `clock` et `book` (maquette : profil et note) ;
  - à 375 px, le titre « Déroulé de la plongée » passe sur deux lignes et « — Non renseigné(e) »
    se replie dans les cellules étroites du Déroulé.
- **Doc design** : `apps/web/design/README.md` (lecture seule) situe encore `KpiCard` dans
  `features/dashboard`.

Issus du formulaire de plongée (`/dives/new`, `?from=:id`, `/dives/:id/edit`, phases 1 à 5,
2026-11-17) :

- **Écriture** (2026-11-18, D29) : `saveDive` passe par `httpDiveRepository` (`POST /api/dives`,
  `PUT /api/dives/:id`, contrat `DiveWriteRequest`), qui remplace le dépôt en mémoire. Après
  l'enregistrement, le carnet et le détail sont invalidés (relus depuis l'API), et le dashboard par
  `DiveFormPage` (une feature n'importe pas l'autre) ; les détails d'autres plongées en cache gardent
  leur ancien n° jusqu'à leur `staleTime`. Erreurs : `400 validation-failed` → champs du formulaire
  (`fieldErrorMapping.ts`, chemin du corps → champ, messages du formulaire) ; `422
invalid-reference` → le site s'il vient du carnet, la palanquée si elle a des membres (l'API ne
  dit pas quelle référence manque) ; le reste (404, 409, réseau…) → « L'enregistrement n'a pas
  abouti ». Les bornes du formulaire sont égales ou plus strictes que les `CHECK` (une décimale,
  entiers, palanquée de 50 au plus). Les ids de la plongée et d'un site créé par son nom sont tirés
  une fois par formulaire et **gardés dans le brouillon** (`DRAFT_VERSION` 3) : un nouvel essai,
  même après rechargement, renvoie les mêmes (idempotence du `POST`) ; un `409
identifier-conflict` en création est rejoué en `PUT` (la plongée a été enregistrée par un essai
  précédent). Les ids sont des UUIDv7 (D22, `newId` du web sur `uuidv7` de `@e-deep/client/ids`,
  lot 1d) ; les lignes créées avant (plongées, sites, binômes) et un brouillon plus ancien gardent
  leurs v4, que les routes en ligne acceptent sans échéance (`@IsUUID('all')`). Un site créé
  par son nom n'a ni région ni position (D-23) : « Position non renseignée » sur le détail, pas de
  marqueur sur la carte du dashboard.
- **N° de plongée** (écart avec la spec, D26 prime) : la spec en fait un champ libre prérempli à
  max + 1, avec un avertissement « n° déjà pris ». Le n° étant calculé et jamais stocké, le champ est
  en lecture seule (« Calculé selon la date ») et montre le rang qu'aura la plongée (`diveNumberFor`,
  même règle que l'API : instant d'immersion puis id ; sans heure, fin de la journée). L'aperçu,
  l'overline et la barre du haut le suivent ; le toast annonce le n° renvoyé par `saveDive`.
  L'avertissement de doublon est supprimé. Un décalage « carnet papier » reste à prévoir (D26).
- **`canEditEvent`** : toujours vrai en V1 (`DiveFormPage`). L'usage en club devra le calculer
  (créateur de l'événement) ; le verrouillage des champs (É) est prêt et testé. La palanquée suit le
  modèle (participation), pas la spec (événement) : point ouvert 18 du modèle de données.
- **Champs hors modèle** (saisis, non enregistrés) : lignes de paliers de déco. (D-16), intervalle
  de surface d'une successive, niveau par membre de la palanquée (le repository le copie sur la
  fiche du binôme, D-21). Exclus du test d'aller-retour formulaire → détail. Un binôme choisi parmi
  les « Déjà rencontrés » arrive sans niveau (le résumé du carnet n'en porte pas) : `levelCode: null`
  veut dire « inchangé », le repository garde le niveau connu d'un détail en cache. Servir le niveau
  dans le carnet permettrait de le préremplir.
- **« Successive » inconnue** : une plongée dont `isRepetitive` vaut `null` le garde tant que
  l'interrupteur reste éteint (le formulaire n'a pas de troisième état).
- **Choix facultatifs** (mise à l'eau, moment, mer, courant, matériau, type de combinaison) : une
  fois choisis, ils ne reviennent plus à « non renseigné » (`radiogroup`, qu'un clic ne décoche pas).
  Une option « — » ou un bouton « Effacer » est à décider au design.
- **Suggestions vides** : structures et espèces déjà saisies ne sont pas servies par l'API (champs
  du détail, absents de `GET /dives`) ; la liste reste vide.
- ~~**Niveau du plongeur** (avertissement de profondeur, palanquée) : vient de `mockUser`~~ : vient
  de `useCurrentDiver()` (D41).
- **RGPD** : le brouillon contient des données de santé **en clair** dans `localStorage`. ~~Clé
  sans id de plongeur, pas de purge au logout~~ : soldé par D41, clé
  `e-deep:dive-draft:<diverId>:<mode>`, purge de tous les brouillons à chaque fin de session (avec
  une époque qui empêche un formulaire ouvert avant de réécrire) ; les anciennes clés sans plongeur
  ne sont jamais restaurées et disparaissent à la purge suivante. Reste à chiffrer ou à passer en IndexedDB (D22). Le
  brouillon est écrit 1 s après la dernière frappe, et tout de suite à la sortie confirmée, sur
  `pagehide` et au démontage (pas sur `beforeunload`, qui peut priver la page du back-forward
  cache). Les brouillons de plus de 30 jours, ou sans date lisible, sont supprimés à chaque
  ouverture du formulaire (tous modes et toutes plongées) ; un échec d'écriture n'affiche plus la
  mention « Brouillon enregistré ».
- **Saisie** : le clavier `decimal` d'iOS n'a pas de signe moins (températures négatives) ; il
  faudra un bouton ± ou `inputMode="text"` sur ces champs.
- **Mise en page** : deux colonnes (colonne collante à droite) à partir de 1280 px et non 1024
  comme la spec : entre les deux, la barre collante du bas est gardée (formulaire trop étroit).
- **Accessibilité** (audit phase 5) : une erreur de palanquée (nom incomplet) est portée par le
  champ « Ajouter un plongeur », pas par la ligne du membre ; un second enregistrement sans
  modification ne réannonce pas le résumé d'erreurs (même contenu, le focus va quand même au
  premier champ) ; un segmented verrouillé (`canEditEvent` faux) n'est plus focalisable et passe à
  45 % d'opacité. Vérification clavier faite avec Playwright (pas d'axe-core). Revue de la PR :
  liseré des champs en `lineField` (≥ 3:1, au lieu du `lineStrong` de la maquette, ≈ 1,3:1) ;
  focus d'un champ = outline 2px `accent` quel que soit son état (le halo de la maquette est
  retiré) ; les contrôles gardent une marge de défilement sous les barres collantes (SC 2.4.11) ;
  le résumé d'erreurs reste tant qu'un de ses champs est en erreur ; Entrée seule n'enregistre
  plus (seuls le bouton et `Ctrl/⌘ + Entrée`), et le raccourci est inactif sous la boîte « Quitter
  sans enregistrer ? ».
- **Import** de fichiers ou d'un ordinateur de plongée : V2.

Issus de l'API d'écriture des plongées (PR #17, 2026-11-18) :

- ~~**Synchronisation en lot** hors ligne (D22, D-12)~~ : pull au lot 3b, push
  (`POST /api/sync/push`), outbox, resynchronisation complète et rebase au lot 3c
  (`@e-deep/client/sync`). L'horizon de purge est contrôlé une fois par lot de push, à la
  microseconde ; les `upsertIn` ne le contrôlent plus. Limites assumées : un brouillon de conflit
  et une entrée d'outbox bloquée (`invalid`, `failed`, `too-large`) attendent un choix du plongeur
  (écran à venir au M2) ; l'édition d'un site fusionné depuis est abandonnée sans brouillon ; une
  plongée qui cite un binôme purgé reste bloquée (`invalid-reference`).
- **Un push à la fois par plongeur** (revue de sécurité du lot 3c, 2026-12-18) : le seau du push
  compte les lots, pas leur coût, et une session pouvait envoyer sa rafale de 10 lots en parallèle.
  `SyncPushGate` refuse un second push du même plongeur tant qu'un premier tourne (`429
too-many-attempts`, `Retry-After: 1`), après le seau et avant la lecture du corps, et le libère
  quoi qu'il arrive. En mémoire, une seule instance, remis à zéro au redémarrage, comme la
  limitation de débit (D35). Un corps imbriqué au-delà de 16 niveaux est refusé (`400`,
  `_body: too-deep`) avant toute lecture récursive. ~~`statement_timeout` et
  `idle_in_transaction_session_timeout`~~ : posés dans les options de connexion du serveur HTTP
  (15 s et 30 s). Aucune requête seule n'a besoin de 15 s sur ce schéma, et au-delà des délais des
  clients (10 s par défaut, 30 s pour une requête de sync, qui enchaîne plusieurs requêtes bornées
  chacune) personne n'attend plus la réponse : une requête emballée ou une attente de verrou est
  annulée au lieu de garder une connexion du pool. Pas sur le rôle en base : le même rôle joue les
  migrations, la purge et les commandes `account:*`, qui gardent leurs requêtes sans limite (§7).
- ~~**Suppression** d'une plongée~~ (question #19, fermée par D-43) : `DELETE /api/dives/:id` livrée
  au lot 3a du plan fondations mobile ; aucune interface web ne l'appelle encore.
  ~~**Client périmé**~~ (#20, fermée par D-44) : `409 client-outdated` sur le pull (lot 3b) et le
  push (lot 3c).
- **Ids** : le front tire des UUIDv7 depuis le lot 1d (D22, D49) ; la participation est tirée en
  v7 par le serveur depuis le lot 3a (`SELECT uuidv7()`, D-45). Les lignes créées avant gardent
  leurs v4 pour toujours : les routes en ligne acceptent tout UUID sans échéance, et la sync n'exige
  le v7 que pour un id créé par le client (`uuid-v7`, D-45 amendée le 2026-12-15).
- **LWW strict** (D-25) : deux onglets qui modifient la même plongée s'écrasent sans
  avertissement ; un contrôle `updatedAt > baseUpdatedAt` → 409 s'ajouterait sans migration.
- **`422 invalid-reference`** ne nomme pas la référence manquante (site, binôme ou niveau) : le
  front met en cause le site et la palanquée. Un chemin dans la réponse permettrait de cibler.
- **Niveau des binômes** : `levelCode` est cherché dans l'agence FFESSM seule ; à faire porter
  l'agence au contrat dès qu'un autre référentiel partage un code.
- `GET /api/dives/abc` répond encore la 400 par défaut de `ParseUUIDPipe` (le `PUT` répond
  `validation-failed`), conservée parce que le front s'appuie sur elle.
- Le canal de synchronisation dédoublonne désormais les `buddyIds` sans tenir compte de la casse
  (`canonicalUuids`) : `['A', 'a']` donne un binôme au lieu d'une 422 (non testé).
- Test `test:db` d'interblocage : délai porté à 30 s après un dépassement isolé de 5 s, sans
  interblocage observé (cause non identifiée).

Issus des sites (création express, page Carte, fiche site, phases 0 à 5, 2026-11-19) :

- ~~Écritures non persistées, API sites à créer, fusion locale non répercutée, mise à l'eau et
  structure habituelles absentes, `?state=` non géré, placeholders carte~~ : soldés par l'API des
  sites (D31, D32, 2026-11-19).
- **Géocodage** : V2. La région est suggérée depuis le site placé le plus proche (< 15 km) ; la
  zone est déduite de la position (boîtes) ou des mots de la région (côtes françaises surtout).
  Les boîtes ne distinguent pas la terre de la mer : un site intérieur dans une boîte (lac près
  d'Avignon, carrière près de Rouen) prend la mer de la boîte ; il faudra un trait de côte.
- **Tuiles** : OpenFreeMap, sans clé, sans quota et sans SLA (D96). Hors ligne, la carte affiche « La carte n'a pas pu
  se charger » et la liste reste utilisable. Dans l'app : « Carte indisponible » et le chemin vers la liste. Les règles de
  teinte du fond existent deux fois (`apps/web`, `apps/mobile`) : à réunir dans `packages/client` si elles bougent encore.
- **Accessibilité** : vérifiée par tests et au clavier (pas d'axe-core). Proportions du téléphone
  (carte 40 % en édition, sheet à 50 %) écrites en pourcentages dans le SCSS, pas en tokens.

Issus de l'API des sites (2026-11-19) :

- ~~**Synchronisation en lot** des sites~~ : pull (lot 3b, `mergedIntoId`) et push (lot 3c,
  `rejected: merged` sur un site fusionné) livrés.
- **Interblocage rare** : une plongée existante réécrite pendant la fusion de son site peut
  provoquer un interblocage PostgreSQL (500, `40P01`, aucune donnée corrompue).
- **Lien vers un site fusionné** (`/sites/:sourceId` en favori) : 404 « Ce site n'existe pas ou a
  été supprimé » ; `mergedIntoId` n'est pas servi en REST.
- **Création de site rejouée** : l'id est tiré à chaque essai ; une création qui expire puis est
  relancée peut créer un doublon (il faudrait garder l'id dans le panneau, comme le brouillon de
  plongée).
- **Libellé de région** (D-32) : découpé au premier « · » ; une région qui contient elle-même « · »
  serait mal coupée. Un champ « Localité » dans les panneaux le remplacera.
- **Suppression refusée** : le dialogue garde le nombre de plongées connu au moment du refus.
- **`?state=ready`** de `/map` et `/sites/:id` lit l'API (pas de mocks) ; en `?state=error`
  forcé, « Réessayer » ne fait rien.
- **Création express** : `isNew: true` reste envoyé pour un nom tapé sans passer par le panneau et
  pour un brouillon restauré dont le site n'est plus dans mes sites (l'API le crée par son nom,
  `quick`).
- **Mini-cartes** : celle du détail de plongée et celle de la fiche site (lecture seule) restent
  deux composants (hauteurs, surimpressions et voisins différents).
- **Captures** : `pnpm --filter web run screenshot <route> <largeur>` fusionne les deux arguments ;
  lancer `node scripts/screenshot.mjs` depuis `apps/web`.

Issus de l'authentification (lots 0 à 8, PR #22 à #31, 2026-11-20 → 2026-11-27 ; plan
`docs/plans/auth.md` §8) :

- **Checklist de mise en production** (à écrire avec l'hébergement) : `TRUST_PROXY` égal au nombre
  réel de proxys devant l'API (sinon toutes les requêtes partagent l'IP du proxy, ou une IP se
  forge par `X-Forwarded-For`) ; le proxy doit transmettre `Origin` et `Sec-Fetch-*` ;
  `SESSION_COOKIE_SECURE` laissé à `true` ; `REGISTRATION_ENABLED=false` tant que le lot email
  n'est pas livré ; `TOTP_ENCRYPTION_KEY` propre à l'environnement ; `ALLOWED_ORIGINS` limité aux
  origines de prod.
- **Pas d'email** (D39) : récupération de compte par `account:reset-password`, adresse non
  vérifiée, `409 email-taken` qui permet l'énumération, « Mot de passe oublié ? » vers un
  placeholder. Borné par `REGISTRATION_ENABLED=false` ; le **lot email est obligatoire** avant
  l'ouverture publique. ~~`features.signup` aligné à la main sur `REGISTRATION_ENABLED`~~ : le front
  lit l'état de l'inscription dans l'API depuis le 2026-12-01 (D75).
- **Limitation de débit en mémoire** (D35) : remise à zéro au redémarrage, une seule instance
  (stockage partagé à prévoir si l'API est répliquée). Les seaux par IP regroupent une IPv6 par
  /64 : des clients derrière un même NAT64 ou CGNAT partagent un seau, et un attaquant qui dispose
  de plusieurs /64 en a autant.
- **Hachage Argon2id sans borne de concurrence** : chaque vérification réserve ~19 MiB et occupe un
  fil du pool libuv ; seule la limitation par IP et par email borne le nombre de hachages
  simultanés.
- **TOTP** : avec le mot de passe connu, le code à 6 chiffres n'est protégé que par la limitation
  par email (environ 30 par heure, rafale de 5, en mémoire), sans verrouillage persistant du compte. Pas de
  `CHECK (totp_last_used_step >= 0)` en base.
- **Course login / `account:reset-password`** : un login qui a lu le compte avant la
  réinitialisation peut encore, après elle, réécrire l'ancien hash (re-hachage) et ouvrir une
  session. La même course a été fermée pour le TOTP (pas accepté seulement si le secret lu est
  toujours en base), pas pour le mot de passe.
- **Coût par requête** : environ 4 requêtes d'authentification par appel du carnet (session,
  `touch` borné, plongeur et consentement pour le statut d'onboarding). La purge des sessions
  inactives lit l'index `(audience, last_seen_at)` depuis le lot 2 du plan fondations mobile.
- **`DiverId`** : seules les signatures des services du carnet (dashboard, lecture et écriture des
  plongées, sites) le portent ; à étendre aux services de synchronisation avec le lot de sync.
- **Liste de mots de passe compromis statique** : à rafraîchir à chaque version majeure, avec la
  procédure et les empreintes d'en-tête de `compromised-passwords.ts`.
- **`crypto.argon2`** est récent dans Node : en cas de régression, repli prévu sur `crypto.scrypt`
  (N = 2^17) en gardant le format PHC.
- **Connexion** : un mot de passe de plus de 128 caractères tapé à la connexion reçoit
  `400 validation-failed` (`too-long`), et le formulaire affiche le message de la politique du
  nouveau mot de passe (« 128 caractères maximum. ») au lieu d'un refus neutre.
- **Profil incomplet possible en base** (`divers` sans niveau) : borné par `onboarding-required` et
  le type `CompleteDiver` ; le `down()` d'`AllowIncompleteDiverProfile` échoue tant qu'il en existe.
- **Accueil** (D45) : pas de pré-rendu de `/` (SEO limité au `<title>` et aux méta) ; ~~`og:image`
  et `og:url` à ajouter quand un domaine existera~~ : soldé par D94 ; aperçu produit tiré des
  captures de maquette, à remplacer par de vraies captures : celles de `apps/web/public/marketing/`
  montrent encore l'ancien logo (deux vagues sur une tuile, « E-Deep »). Rolldown découpe
  l'accueil en 6 chunks. La liste autorisée de `check:public-bundle` accepte encore tout
  `shared/session/(api|lib|hooks)` : à resserrer par nom de module.
- **Admin** : le shell (layout, titres) reste en partie en anglais. Code dupliqué entre web et admin
  (réaction au 401, `promiseCache`, `ErrorBoundary`…) : factorisation dans `@e-deep/client` (§6) ;
  le client API, les guards, `safeNext` et `formatRetryDelay` y sont déjà (lots 1a et 1b),
  `formatCountdown` depuis le lot 1c ; le reste est à planifier.
- ~~**CI** : les jobs ne sont pas encore des contrôles requis~~ : `main` est protégée depuis le
  2026-12-01 (§12).
- **Partage** (D43, amendée par D76) : par proposition pré-remplie entre connexions, livré
  (`docs/plans/buddy-connections.md`, lots 0 à 5, PR #46 à #50). Le mode club (événement partagé, D-08) reste hors
  périmètre. Points ouverts du plan :
  - **notice de confidentialité** : promesse de l'accueil mise à jour le 2026-12-03
    (`privacy.copy` : les binômes connectés ne reçoivent que la date, le site et les conditions des
    plongées partagées, jamais les mesures) ; la notice complète est sur `/privacy`
    (§9.11) ; restent les mentions légales et les conditions d'utilisation, encore provisoires ;
  - **contact relié sans nom de famille** (D-38) : nom demandé à l'écran, schéma inchangé ;
  - **pas d'état « lu »** des propositions : le point « non lu » des maquettes n'est pas implémenté
    (toute proposition affichée est en attente, D84) ;
  - **invitation sans compte** : inscription fermée pendant la bêta (D75), un visiteur qui scanne
    un QR sans compte arrive sur `/login` sans moyen de s'inscrire ; écran non maquetté ;
  - **palanquée du formulaire** : un contact sans aucune plongée n'y est pas proposé (les membres
    viennent du carnet) ; le badge « E-Deep » vient de `GET /api/buddies` (D83) ;
  - **lecture du QR** : vérifiée par décodage d'une capture ; un essai sur de vrais téléphones
    (iOS, Android) reste à faire avant la mise en production ;
  - **copies divergentes** : chaque binôme garde sa version de la plongée (D76) ;
  - **variable du compose de prod** : une variable `:?` (comme `INVITE_TOKEN_KEY`) s'ajoute dans
    `~/e-deep/deploy/.env.prod` **du VPS** avant le merge (CD, D72), sinon le déploiement s'arrête
    sans rien changer (vécu au lot 1) ;
  - **transition D73** : `fromShareId`, `site.details` et `linkedDiverId` sont facultatifs dans
    `POST /api/dives` ; le front des lots 3 et 4 est déployé (PR #49, #50) : les rendre
    obligatoires (D-22) dans une PR suivante ;
  - **limitation de débit** des routes d'invitation et de recherche en mémoire (seaux de
    `common/rate-limit/token-buckets.ts`, partagés avec la connexion), une seule instance
    (voir « Plusieurs instances de l'API ») ;
  - **log d'accès** : ne jamais activer celui de Caddy sans masquer `/invite/*` et `/api/invites/*`
    (token dans le chemin, D78) ;
  - pas d'e-mail ni de push pour les propositions (lot e-mail D39, app mobile) ;
  - **cloche** (D81) : compteur sans temps réel (focus et écritures) ; une future notification
    s'y ajoute comme un champ de `NotificationCountResponse`, lu dans le même instantané ; reconsidérer
    un index partiel `WHERE status = 'pending'` sur `diver_connections` si `EXPLAIN ANALYZE` le
    justifie un jour (inutile au volume mesuré).
  - **revue de clôture** (2026-12-03, lentilles archi, a11y et perf sur les PR #49 et #50 ; aucun
    P0 ni P1 ; P2 corrigés dans la PR de clôture), reportés :
    - changer le contact associé à une connexion enchaîne deux `PUT /api/buddies/:id/link` côté
      client (dissocier puis associer, compensation au mieux) : une route atomique côté API
      éviterait une connexion sans contact en cas de double échec, et servira à l'app mobile ;
    - le formulaire annonce le badge « E-Deep » d'après `linkedDiverId` seul, une copie partielle
      de la règle de rapprochement (connexion acceptée, pas de blocage) ;
    - le token d'invitation passe dans `/login?next=/invite/…` pour un visiteur sans session :
      même règle que D78 (aucun log d'accès sans masquage) ;
    - le contrôle du bundle public ne nomme pas `lean-qr` (il est absent du bundle public, mesuré :
      3,5 kB gzip dans le seul chunk de `/buddies`) ;
    - P3 d'accessibilité et de lisibilité : nom des boutons « Ignorer » et « Ajouter à mon carnet »
      identiques d'une carte à l'autre, deux annonces polies à la suite après une action,
      titres de la colonne « Ajouter un binôme », nom du dialogue du QR, décodage de
      `409 share-unavailable` dupliqué entre `dives` et `shares`, chargement en cascade de la
      proposition, couleur de l'expéditeur dépendant de l'ordre de la palanquée.
    - annonce du chargement : les squelettes de `/buddies` et `/notifications` montent leur
      région `role="status"` déjà remplie, comme `DashboardSkeleton` ; certains lecteurs d'écran
      ne l'annoncent pas. Un annonceur unique au niveau de l'app, monté vide puis rempli, réglerait
      les trois écrans d'un coup ;
    - après la confirmation d'une invitation, le titre reçoit le focus et la région live annonce le
      même texte : lu deux fois par certains lecteurs d'écran ;
    - à partir de 1280 px, « Plongeurs bloqués » (colonne de gauche) vient après la colonne
      « Ajouter un binôme » dans l'ordre de tabulation : compromis pour que l'ordre du DOM suive
      l'ordre visuel sur mobile, où l'écart était réel.

Issus du cadrage de l'app mobile (2026-11-27) :

- **App mobile** : une app compagnon React Native (Expo), hors ligne ; le web reste en ligne.
  **Fondations terminées** (`docs/plans/mobile-foundations.md`, F1 à F4, PR #54 à #63 et #65, docs
  le 2026-12-22) : paquets runtime `@e-deep/client` et `@e-deep/design-tokens` (fin de D13) ;
  audience `mobile` en Bearer opaque ; pull et push de synchronisation avec détection de conflit,
  outbox, rebase et resynchronisation complète ; suppression d'une plongée ; purge planifiée.
  Décisions D46 à D60 et D85 au §10, D-39 à D-45 et D-54 dans `docs/data-model/decisions.md` (F4,
  2026-12-22). Feuille de route jusqu'aux stores (M0 à M8, outillage, points à trancher) :
  `docs/plans/mobile-app.md`, validé le 2026-12-12 ; M0 terminé le 2026-12-22 (squelette, thème
  et CI : PR #64 ; connexion Bearer, base SQLCipher et SecureStore, §9 point 14 : PR #67) ; D86
  validée (maquettes natives, phase D avant M1) ; D89 livrée (lot 1f, 2026-12-29). Reportés :
  - **Tuiles CARTO** (conflit 9 du plan fondations) : les conditions CARTO (clé obligatoire, cache
    de 30 jours au plus) concernent déjà le web ; tranché le 2026-12-29 : OpenFreeMap (D96).
  - **Exploitation** : ~~le timer de purge (`deploy/purge/`) à installer sur le VPS~~ : installé
    le 2026-12-28 (§12). ~~`statement_timeout` et `idle_in_transaction_session_timeout`~~ : 15 s
    et 30 s dans les options de connexion du serveur HTTP, pas sur le rôle (migrations, purge et
    commandes CLI).

Issus de la mise en ligne (2026-11-28) :

- ~~**CI + GHCR**~~, ~~**`TAG` à épingler**~~ : déploiement continu depuis le 2026-12-01 (D72 à D74,
  §12) ; images construites en CI, `TAG` = SHA déployé, Dependabot suit `node` et `caddy`. Restent :
  pas d'environnement de préproduction (un merge part directement en prod) ; `postgres:18-alpine`
  n'est pas suivi par Dependabot (une majeure demande un dump et une restauration) ; aucune alerte si
  un déploiement échoue en dehors de l'email de GitHub Actions.
- ~~**Sauvegardes** : aucune~~ : quotidiennes et chiffrées depuis le 2026-12-01 (D71, §12). Restent :
  aucune alerte en cas d'échec (à surveiller avec `journalctl -u edeep-backup`, ou un ping vers un
  service de supervision) ; le serveur détient des clés S3 qui peuvent supprimer (élagage), donc un
  serveur compromis peut effacer les copies distantes : à durcir par une règle de cycle de vie du
  bucket et une clé en écriture seule, ou par le verrouillage d'objets ; exercice de restauration à
  refaire régulièrement, avec de vraies données.
- ~~**Durcissement du VPS**~~ : fait le 2026-12-01 (Ubuntu 26.04) : SSH par clé seulement, sans root
  (`/etc/ssh/sshd_config.d/00-hardening.conf`, lu avant le `50-cloud-init.conf` d'OVH), ufw (22, 80,
  443/tcp et 443/udp), mises à jour de sécurité automatiques, Docker du dépôt officiel. Le groupe
  `docker` de `ubuntu` équivaut à root : à réserver à l'exploitant.
- **Limites mémoire** : pas de `mem_limit` par service ; à fixer une fois la taille du VPS choisie
  (au repos : api ~56 Mio, Caddy ~67 Mio, PostgreSQL ~33 Mio).
- **Plusieurs instances de l'API (scaling horizontal)** : l'API n'est pas prête à être répliquée.
  Deux adaptations sont nécessaires avant de lancer une deuxième instance :
  - la **limitation de débit** (D35) est en mémoire, comme la garde d'un push à la fois par
    plongeur (`SyncPushGate`) : chaque instance aurait ses propres compteurs,
    ce qui multiplie les essais permis par le nombre d'instances. Il faut un stockage partagé
    (PostgreSQL, ou Redis si la charge le justifie) ;
  - la **purge** (`PurgeService.purge()`, sessions expirées, `auth_events` de plus de 180 jours,
    tombstones) devra tourner sur **une seule** instance : tâche planifiée unique, ou verrou
    (`pg_try_advisory_lock`) si chaque instance la planifie.

  Les sessions sont déjà en base (D33) : elles fonctionnent avec plusieurs instances. Chemin de
  montée en charge envisagé, une étape seulement quand une mesure l'exige :
  1. supervision (CPU, RAM, latence p95, requêtes lentes) ;
  2. VPS plus gros (aucun changement de code) ;
  3. build en CI + GHCR ;
  4. PostgreSQL managé (restauration à un instant donné, réplica en lecture ; option `ssl` à
     rouvrir) ;
  5. plusieurs instances derrière Caddy, après les deux adaptations ci-dessus ;
  6. CDN pour les fichiers statiques.

  Kubernetes n'est pas envisagé tant qu'une seule personne exploite l'app.

- **Basic auth admin** : Caddy ne limite pas les essais ; seul le coût de bcrypt les ralentit. Mot de
  passe long et aléatoire obligatoire.
- ~~**CSP** à élargir pour MapLibre~~ : fait le 2026-12-01. Seul `connect-src` s'élargit, à
  l'hôte des tuiles (CARTO, puis `https://tiles.openfreemap.org` depuis le 2026-12-29, D96) : MapLibre récupère le style, les
  tuiles, les sprites et les glyphes par `fetch`, son worker est un asset de l'app (`setWorkerUrl`)
  et ses images passent par `createImageBitmap` (ni `img-src` ni `worker-src blob:`). Vérifié sur
  `/map` dans un stack de prod local : carte rendue sans violation, et refus du `style.json` avec
  l'ancienne CSP. Tout changement d'hôte change aussi la CSP. HSTS reste sans `includeSubDomains` ni `preload`.
- **Auth mobile** : l'audience `mobile` en `Authorization: Bearer` existe depuis le lot 2 du plan
  fondations mobile (token opaque `edm_`, gardé dans `expo-secure-store` par l'app depuis le M0,
  exempté de l'`OriginGuard` sans cookie de session). Le domaine admin retire `Authorization` :
  l'app mobile doit viser le domaine web.
- **Test local** : en `localhost`, Caddy (non-root) logge l'échec de l'installation de sa CA dans le
  magasin du conteneur, sans effet ; `curl -k` ou un navigateur qui ignore le certificat.

## 12. Déploiement

Bêta fermée sur un VPS, un seul hôte, Docker Compose (D61 à D70). Fichiers : `deploy/` et
`apps/api/Dockerfile` ; le `docker-compose.yml` racine reste l'infra de dev.

```
   Internet ──► :80 / :443 (tcp+udp) ──► caddy  (seul service qui publie des ports, D64)
                                         │  {$WEB_DOMAIN}    /srv/web    (SPA plongeur)
                                         │  {$ADMIN_DOMAIN}  /srv/admin  (SPA admin, basic auth, D69)
                                         │  /api/* sur les deux domaines (même origine, D63)
                                         ▼
                                     api:3000   NestJS (node dist/main.js, utilisateur node)
                                         │
                                         ▼
                                     db:5432    PostgreSQL 18 (volume db-data)
```

- **Même origine** : chaque front appelle `/api` sur son propre domaine. Caddy proxifie `/api/*` vers
  `api:3000` sans réécrire le chemin. Pas de CORS ; l'`OriginGuard` accepte les deux origines HTTPS.
- **`www`** : `www.{$WEB_DOMAIN}` redirige en `301` vers `{$WEB_DOMAIN}`, chemin et paramètres conservés
  (une seule adresse canonique pour les cookies et les moteurs de recherche). Le DNS de `www` doit
  donc pointer vers le VPS, comme la racine et `admin`.
- **Statique** : `try_files {path} /index.html` (rechargement direct de `/dashboard`), `/assets/*`
  en `immutable` (fichiers hachés, 404 s'ils manquent), le reste en `no-cache`, `encode zstd gzip`.
  En-têtes : HSTS, `nosniff`, `Referrer-Policy`, CSP `default-src 'self'`, élargie au seul hôte OpenFreeMap
  dans `connect-src` pour la carte, sans `Server` ni `X-Powered-By`.
- **Ports** : seul Caddy en publie. Docker contourne ufw, donc ni `api` ni `db` n'ont de `ports:`
  (`docker compose ps` le vérifie).
- **Images** : `apps/api/Dockerfile` (236 Mo) et `deploy/caddy/Dockerfile` (69 Mo), contexte = racine
  (`.dockerignore`). Chaque service a `build:` et `image: ghcr.io/${GHCR_OWNER}/e-deep-<service>:${TAG}`.

### Déploiement continu (D72 à D74)

```
branche → PR vers main → CI : static · test · build · test-db · images (build sans push)   checks requis
merge → push main → CI : les mêmes, images poussées sur GHCR (:<sha complet>, publiques)
      → deploy (.github/workflows/deploy.yml, environnement « production », branche main seule)
           ssh, clé à commande forcée → /usr/local/bin/edeep-deploy <sha> sur le VPS
           → smoke test public https://edeep-diving.com/api/health
```

- **`main` est protégée** : PR obligatoire, les 6 checks verts, branche à jour, aucun push direct
  ni force-push, admins compris. Un merge **est** une mise en production.
- **`edeep-deploy`** (`deploy/ci/edeep-deploy.sh`, installé en root dans `/usr/local/bin`) refuse
  tout ce qui n'est pas un SHA complet de `origin/main` dont les deux images existent sur GHCR, puis :
  1. `checkout` du commit ;
  2. `pull` des images ;
  3. **sauvegarde chiffrée** (D71) ;
  4. migrations avec la nouvelle image ;
  5. `up --wait` et `/api/health` via Caddy ;
  6. `TAG=<sha>` dans `.env.prod`, purge des images hors courante et précédente.

  Un échec à partir des migrations remet l'ancien `TAG` et l'ancien commit, sans annuler les
  migrations (D73). Un verrou `flock` évite deux déploiements simultanés.

- **Clé de CI** : ed25519 dédiée, `restrict,command="/usr/local/bin/edeep-deploy"` dans
  `~ubuntu/.ssh/authorized_keys` (ni shell, ni PTY, ni transfert de port). Secrets de
  l'environnement `production` : `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` (clé d'hôte épinglée),
  `DEPLOY_HOST`.
- **Retour arrière** : Actions → **Deploy** → _Run workflow_ avec le SHA d'un commit précédent de
  `main` (ses images sont toujours sur GHCR).
- **Mise à jour du script serveur** : un changement de `deploy/ci/edeep-deploy.sh` ne s'applique
  qu'après `sudo install -o root -g root -m 755 deploy/ci/edeep-deploy.sh /usr/local/bin/edeep-deploy`
  (le déploiement le signale).

Commandes manuelles, en secours (CI indisponible), depuis la racine du dépôt (`DC` = `docker compose --env-file deploy/.env.prod -f deploy/docker-compose.prod.yml`) :

```bash
cp deploy/.env.prod.example deploy/.env.prod && chmod 600 deploy/.env.prod   # puis le remplir
export TAG=$(git rev-parse HEAD)               # SHA complet, comme la CI ; ou TAG= dans .env.prod
$DC pull api caddy                             # images publiées par la CI (ou $DC build en dernier recours)
$DC up -d db
$DC run --rm api npm run migration:run:prod    # à chaque déploiement, avant up (D65)
$DC up -d
$DC run --rm -it api node dist/cli/create-staff-account.js admin <email>   # premier compte staff (TOTP)
$DC run --rm -it api node dist/cli/reset-password.js <email>              # idem reset-totp.js
$DC ps                                          # seul caddy a des ports
$DC logs -f api
```

Variables (`deploy/.env.prod`, jamais versionné ; chaque service ne reçoit que les siennes, D70) :

| Variable                                            | Service    | Rôle                                                                                                                                                                                                             |
| --------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TAG`, `GHCR_OWNER`                                 | compose    | Tag et propriétaire des images (`latest` et `lebowvsky` par défaut).                                                                                                                                             |
| `WEB_DOMAIN`, `ADMIN_DOMAIN`                        | caddy, api | Domaines nus ; `localhost` et `admin.localhost` pour un test local. L'api en tire `ALLOWED_ORIGINS`.                                                                                                             |
| `ADMIN_BASIC_AUTH_USER`, `ADMIN_BASIC_AUTH_HASH`    | caddy      | Barrière admin (D69) ; hash par `caddy hash-password`, entre apostrophes.                                                                                                                                        |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | db, api    | Base, reprise par l'api en `DATABASE_*` (`DATABASE_HOST=db`).                                                                                                                                                    |
| `TOTP_ENCRYPTION_KEY`                               | api        | Obligatoire en prod (comptes staff, D42).                                                                                                                                                                        |
| `REGISTRATION_ENABLED`                              | api        | `false` pendant la bêta (D39). Ouvrir ou fermer : modifier la valeur, puis `$DC up -d api` (D75).                                                                                                                |
| `INVITE_TOKEN_KEY`                                  | api        | Obligatoire (D78) : base64 d'au moins 32 octets, propre à la prod. **À ajouter avant le déploiement du lot 1 des connexions** : sans elle, le compose refuse de démarrer l'api. La changer invalide tous les QR. |

Fixées par le compose pour l'api : `NODE_ENV=production`, `PORT=3000`, `TRUST_PROXY=1` (D67),
`SESSION_COOKIE_SECURE=true`, `WEB_PUBLIC_URL=https://${WEB_DOMAIN}` (D78).

**Barrière admin** : basic auth Caddy sur tout `{$ADMIN_DOMAIN}`, `/api/*` compris, avant la
connexion staff et le TOTP. L'en-tête `Authorization` est retiré avant l'API. L'alternative est une
allowlist `remote_ip` (commentée dans le `Caddyfile`).

### Sauvegardes de la base (D71)

`deploy/backup/` : `edeep-backup.sh` (lancé chaque jour à 03:30 UTC par `edeep-backup.timer`, en
`ubuntu`), `edeep-restore.sh`, et les unités systemd.

- **Chaîne** : `pg_dump -Fc` dans le conteneur `db` → chiffrement `age` vers `BACKUP_AGE_RECIPIENT`
  avant toute écriture → `/var/backups/edeep` (7 jours) → `rclone copy` vers `BACKUP_RCLONE_REMOTE`
  (OVH Object Storage, région GRA, 30 jours, élagués seulement après un envoi réussi).
- **Clé privée** : chez l'exploitant (`~/.config/edeep/backup-age.key` et gestionnaire de mots de
  passe), **jamais sur le serveur**. Sa perte rend toutes les sauvegardes illisibles.
- **Sans destination externe**, le service échoue exprès : une sauvegarde qui ne vit que sur le
  serveur n'en est pas une.
- **Outils de l'hôte** : `age` et `rclone` (apt) ; remote rclone dans
  `~ubuntu/.config/rclone/rclone.conf` (`600`, clés S3 jamais versionnées).

```bash
# Installation (une fois, sur le serveur)
sudo apt install -y age rclone
sudo install -d -o ubuntu -g ubuntu -m 700 /var/backups/edeep
sudo cp deploy/backup/edeep-backup.service deploy/backup/edeep-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now edeep-backup.timer
systemctl list-timers edeep-backup.timer
sudo systemctl start edeep-backup.service && journalctl -u edeep-backup -n 20   # essai immédiat

# Restauration (depuis le Mac : le déchiffrement se fait chez l'exploitant)
age -d -i ~/.config/edeep/backup-age.key edeep-<date>.dump.age \
  | ssh hermesvps '~/e-deep/deploy/backup/edeep-restore.sh edeep_restore_test'   # base jetable
# Pour remplacer la prod : arrêter l'api, restaurer vers POSTGRES_DB, relancer l'api.
```

### Purge planifiée (D55)

`deploy/purge/` : `edeep-purge.service` lance `node dist/cli/purge.js` dans un conteneur api
jetable (`docker compose run --rm -T`, image déployée et environnement de l'api, même pendant un
arrêt de l'api), chaque jour à 04:30 UTC par `edeep-purge.timer`, après la sauvegarde de 03:30 (la
sauvegarde contient encore ce que la purge supprime). Bornée à 15 minutes (`TimeoutStartSec`) :
une purge bloquée sur un verrou ne bloque pas les jours suivants. Elle n'affiche que des compteurs.
**Installée le 2026-12-28** : premier passage manuel après une sauvegarde fraîche, réussi.

```bash
# Installation (une fois, sur le serveur, après le merge du lot 3a)
sudo cp deploy/purge/edeep-purge.service deploy/purge/edeep-purge.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now edeep-purge.timer
systemctl list-timers edeep-purge.timer
sudo systemctl start edeep-purge.service && journalctl -u edeep-purge -n 20   # essai immédiat
```

**Restauration testée le 2026-12-01** : un dump de prod déchiffré sur le Mac et restauré dans une
base jetable donne les mêmes nombres de lignes sur les 13 tables.

**Vérifié en local le 2026-11-28** : migrations appliquées par `migration:run:prod` ;
`/api/health` → `ok` via Caddy ; `/dashboard` rechargé directement → `index.html` ; pas
d'`X-Powered-By` ; JSON malformé → `400` générique ; admin → `401` sans identifiants basic, `200`
avec ; HTTP → `308` vers HTTPS ; aucune violation de CSP dans la console (accueil, `/login`, admin) ;
seul caddy publie des ports.
