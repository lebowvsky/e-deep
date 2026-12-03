# Plan : connexions entre plongeurs et propositions de plongée

Statut : **terminé (2026-12-03)**, validé le 2026-12-01. Lots 0 à 5 livrés et en production (PR #46
à #50 ; lot 5 sur la branche de clôture). Ce plan prime sur les prompts de lot. Il est subordonné à `CLAUDE.md`
puis à `ARCHITECTURE.md` : un conflit se signale, il ne se tranche pas en silence.

> **Skills** : `modeling-databases` (mode évolution) et `writing-clean-code`. Le skill de
> modélisation prévoit un troisième livrable, `backend-prompt.md` ; il n'est pas produit, la mission
> ne demande que ce plan, `decisions.md`, `schema.md` et `ARCHITECTURE.md` (instructions projet >
> skills). Les §4 et §6 de ce plan tiennent lieu de cahier pour l'agent backend.

Décisions : **D76 à D84** (`ARCHITECTURE.md` §10) et **D-46 à D-53** (`docs/data-model/decisions.md`).
D46 à D60 et D-39 à D-45 restent réservées au plan mobile. Règles de gestion : **RG-44 à RG-55**
(`docs/data-model/schema.md` §2).

## 0. État des lieux (résumé)

| Zone     | Constat                                                                                                                                                                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contacts | `buddies.linked_diver_id` existe depuis la migration initiale : FK `SET NULL`, `ck_buddies__not_self`, unicité partielle `(owner_id, linked_diver_id)` sur les contacts vivants (`409 buddy-link-conflict`), index partiel. **Aucune route ne l'écrit** : `DiveWriteService.createBuddy` le force à `NULL`, `updateBuddyLevel` garde la valeur existante. |
| Lien     | `BuddiesService.upsertIn` (primitive de synchronisation, sans route) accepte un `linkedDiverId` et ne vérifie que l'existence du plongeur (`assertLinkableDiver`). La sync mobile V1 ne pousse pas de binôme autonome (D-39) : aucune exposition aujourd'hui, mais la règle RG-45 devra s'y appliquer.                                                    |
| Plongées | `DivesService.upsertDiveIn(manager, …)` est le point commun de `DiveWriteService.create` et `replace` (et du futur `writeIn` de la sync, D-39). Un événement a une seule participation, celle de son créateur (RG-17).                                                                                                                                    |
| Compte   | `DiversService.deleteAccountIn` = un seul `DELETE FROM divers` ; toutes les FK vers `divers` sont en `CASCADE` sauf `buddies.linked_diver_id` (`SET NULL`). `fk_dive_events__creator_id` est en `CASCADE`.                                                                                                                                                |
| Profil   | `divers` : `first_name`, `last_name` (facultatif, D-38), `avatar_url`, trigger `set_updated_at()`. Ni pseudo ni réglage de visibilité.                                                                                                                                                                                                                    |
| Throttle | `modules/auth/login-throttle.ts` : seaux à jetons en mémoire, clés HMAC à clé aléatoire par processus, LRU borné, horloge monotone, une seule instance (D35). Le plan mobile prévoit de le généraliser dans `common/rate-limit/` (D54).                                                                                                                   |
| Logs     | Aucun log de chemin, de query string ni d'identifiant (§9, D40). Caddy n'a **pas** de log d'accès (`deploy/Caddyfile`) ; `Referrer-Policy: strict-origin-when-cross-origin`.                                                                                                                                                                              |
| Web      | `/buddies` et `/notifications` sont des placeholders (`app/routes.tsx`). Le formulaire de plongée a déjà des modes de pré-remplissage (`features/dives/form/prefill.ts` : nouvelle, dupliquée, éditée, « Reprendre ») et des listes de suggestions (`sources.ts`) ; la palanquée est saisie par `PalanqueeSection`.                                       |
| Contrat  | `DiveWriteSite` = un site du plongeur ou un **nouveau site par son nom seul** (D-23) ; `DiveWriteBuddy` = un contact existant ou nouveau, **sans** compte lié.                                                                                                                                                                                            |

**Aucune contradiction** entre le schéma réel et les décisions du porteur (§1). Points relevés et
traités dans ce plan : la primitive `upsertIn` (RG-45), RG-10 et H-05 à amender, le paragraphe
« FK créateur en `RESTRICT` » de D-08 qui ne vaut plus que pour le mode club, et la proposition
retournée à l'expéditeur (RG-51, voir §5).

## 1. Résumé et décisions

Deux features liées, livrées dans cet ordre :

1. **Connexions** entre comptes (`diver_connections`, « connexions » dans l'interface) : relation
   symétrique avec demande et acceptation ; QR code ou lien d'invitation (acceptation directe) ;
   recherche par pseudo exact si la cible l'autorise ; blocages. « Binôme » et `buddies` restent les
   **contacts privés** ; un contact peut être **relié** à une connexion.
2. **Propositions de plongée** (`dive_shares`) : quand j'enregistre une plongée dont la palanquée
   contient un contact relié à une connexion acceptée, cette connexion reçoit une proposition
   pré-remplie avec les données de **l'événement** (date, heure, conditions, site) et une palanquée
   filtrée. Elle saisit **ses propres** mesures et enregistre par le `POST /api/dives` habituel.
   **Aucune donnée de participation n'est transmise.**

Décisions validées par le porteur (2026-12-01), consignées telles quelles :

| #   | Décision                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Partage par proposition pré-remplie, pas par événement partagé.** D-08 n'est pas abandonnée : elle reste la cible du **futur mode club** (un directeur de plongée saisit pour la palanquée). Amende D43. L'invariant « un événement = une participation », le `CASCADE` de `fk_dive_events__creator_id` et RG-22 restent vrais ; le pull n'est pas élargi ; aucun consentement spécifique (personne ne saisit la donnée de santé d'un tiers). |
| 2   | **Connexion** = `diver_connections`, symétrique, demande puis acceptation. **Lien ou QR = connexion acceptée directement** (montrer son QR vaut consentement, celui qui scanne confirme à l'écran). **Recherche par pseudo exact** (`handle`) seulement si la cible est `discoverable` (désactivé par défaut) : elle crée une demande `pending`. Blocages. Ni recherche floue ni annuaire.                                                      |
| 3   | **Code d'invitation permanent et régénérable**, un par plongeur ; le régénérer invalide l'ancien QR.                                                                                                                                                                                                                                                                                                                                            |
| 4   | **On ne tague que ses connexions** : une proposition n'est créée que pour un contact de la palanquée relié à un compte avec une connexion **acceptée**. Les autres membres restent de simples contacts.                                                                                                                                                                                                                                         |
| 5   | **Palanquée pré-remplie** = l'expéditeur + les autres membres **seulement s'ils sont aussi connectés au destinataire**. Les autres contacts de l'expéditeur sont des données de tiers : non transmis.                                                                                                                                                                                                                                           |
| 6   | **Boîte in-app** `/notifications` avec badge. Ni e-mail (lot e-mail, D39) ni push pour l'instant.                                                                                                                                                                                                                                                                                                                                               |

Ce qu'on perd par rapport à D-08 : une seule version de la plongée (chaque binôme garde sa copie,
qui peut diverger), la saisie par une personne pour toute la palanquée, la jointure native « même
plongée ». Parade : la provenance (« Proposée par … ») sur le détail.

Lignes de `ARCHITECTURE.md` §10 (écrites dès ce lot, statut « planifiée ») : D76 (partage par
proposition, amende D43), D77 (connexions, invitation, recherche, blocages), D78
(`INVITE_TOKEN_KEY`), D79 (boîte in-app), D80 (API des propositions), puis D81 (cloche, lot 2 bis), D82
(QR par `lean-qr` et route d'invitation, lot 3), D83 (`GET /api/buddies`, lot 3) et D84 (boîte et
cloche, lot 4) ; toutes livrées. Fiches du modèle : D-46 à D-53.

## 2. Périmètre

**Dans le périmètre** :

- pseudo et visibilité dans la recherche (`/settings` ou `/buddies`) ;
- code d'invitation : affichage (QR et lien), régénération ;
- aperçu et acceptation d'une invitation (`/invite/:token`) ;
- recherche par pseudo exact, demandes envoyées et reçues, acceptation, refus, annulation, rupture ;
- blocages et liste des personnes bloquées ;
- relier un contact à une connexion, ou créer un contact relié depuis une connexion ;
- propositions : création et retrait automatiques à l'enregistrement d'une plongée, boîte
  `/notifications` et badge, refus, pré-remplissage du formulaire, acceptation par
  `POST /api/dives`, provenance sur le détail.

**Hors périmètre** :

- mode club et événement partagé (D-08 : statut d'invitation sur la participation, consentement
  propre, pull élargi, transfert RG-22, FK créateur en `RESTRICT`) ;
- e-mail (lot e-mail, D39) et notifications push (app mobile) ;
- recherche floue, par nom ou par e-mail, annuaire, suggestions de connexions ;
- synchronisation hors ligne des connexions, blocages et propositions (en ligne seulement) ;
- connexions et propositions dans l'app mobile V1 (D59) ;
- signalement d'abus et modération par le staff ;
- export RGPD (art. 20), toujours réservé.

## 3. Modèle de données

Deux migrations **purement additives** (D73, expand/contract) : le code de la version précédente
les ignore. Aucune donnée existante n'est réécrite. Détail : `docs/data-model/schema.md`, fiches
D-46 à D-53.

### Migration 1 (lot 1) : `AddDiverConnections`

```sql
ALTER TABLE divers
  ADD COLUMN handle text NULL,
  ADD COLUMN discoverable boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT ck_divers__handle CHECK (handle IS NULL OR handle ~ '^[a-z0-9_]{3,30}$'),
  ADD CONSTRAINT uq_divers__handle UNIQUE (handle),
  ADD CONSTRAINT ck_divers__discoverable_needs_handle CHECK (NOT discoverable OR handle IS NOT NULL);

CREATE TABLE diver_invite_codes (
  diver_id   uuid PRIMARY KEY REFERENCES divers(id) ON DELETE CASCADE,  -- fk_diver_invite_codes__diver_id
  version    integer NOT NULL DEFAULT 1 CHECK (version > 0),            -- ck_diver_invite_codes__version
  token_hash bytea NOT NULL CHECK (octet_length(token_hash) = 32),      -- ck_diver_invite_codes__token_hash
  issued_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_diver_invite_codes__token_hash UNIQUE (token_hash)
);

CREATE TABLE diver_connections (
  diver_a_id      uuid NOT NULL REFERENCES divers(id) ON DELETE CASCADE,
  diver_b_id      uuid NOT NULL REFERENCES divers(id) ON DELETE CASCADE,
  status          text NOT NULL CHECK (status IN ('pending', 'accepted')),
  requested_by_id uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  accepted_at     timestamptz NULL,
  CONSTRAINT pk_diver_connections PRIMARY KEY (diver_a_id, diver_b_id),
  CONSTRAINT ck_diver_connections__ordered CHECK (diver_a_id < diver_b_id),
  CONSTRAINT ck_diver_connections__requested_by CHECK (requested_by_id IN (diver_a_id, diver_b_id)),
  CONSTRAINT ck_diver_connections__accepted_at CHECK ((status = 'accepted') = (accepted_at IS NOT NULL))
);
CREATE INDEX idx_diver_connections__diver_b_id ON diver_connections (diver_b_id);

CREATE TABLE diver_blocks (
  blocker_id uuid NOT NULL REFERENCES divers(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES divers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_diver_blocks PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT ck_diver_blocks__not_self CHECK (blocker_id <> blocked_id)
);
CREATE INDEX idx_diver_blocks__blocked_id ON diver_blocks (blocked_id);
```

### Migration 2 (lot 2) : `AddDiveShares`

```sql
CREATE TABLE dive_shares (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  source_event_id uuid NOT NULL REFERENCES dive_events(id) ON DELETE CASCADE,
  recipient_id    uuid NOT NULL REFERENCES divers(id) ON DELETE CASCADE,
  status          text NOT NULL CHECK (status IN ('pending', 'accepted', 'declined')),
  result_event_id uuid NULL REFERENCES dive_events(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  responded_at    timestamptz NULL,
  CONSTRAINT uq_dive_shares__source_event_id_recipient_id UNIQUE (source_event_id, recipient_id),
  CONSTRAINT ck_dive_shares__result_needs_accepted CHECK (result_event_id IS NULL OR status = 'accepted'),
  CONSTRAINT ck_dive_shares__responded_at CHECK ((status = 'pending') = (responded_at IS NULL))
);
CREATE INDEX idx_dive_shares__recipient_id_created_at_pending
  ON dive_shares (recipient_id, created_at) WHERE status = 'pending';
CREATE INDEX idx_dive_shares__recipient_id ON dive_shares (recipient_id);
CREATE INDEX idx_dive_shares__result_event_id ON dive_shares (result_event_id) WHERE result_event_id IS NOT NULL;
```

Les deux index non demandés par le brief se justifient comme `idx_consents__diver_id` (D-36) :
`idx_dive_shares__recipient_id` couvre la FK `CASCADE` pour toutes les lignes (l'index partiel
ignore les propositions acceptées et refusées), `idx_dive_shares__result_event_id` couvre la FK
`SET NULL` et la lecture de `DiveDetail.sharedBy`.

Choix structurants (fiches D-46 à D-53) :

- **paire ordonnée** `a < b` dans `diver_connections` : une seule ligne par paire, l'unicité de la
  relation symétrique est garantie par la PK sans trigger ; `requested_by_id` dit qui a demandé ;
- **pas de statut `declined` ni de tombstone** pour les connexions et les blocages : un refus, une
  annulation ou une rupture **supprime** la ligne ; ces tables ne sont **pas synchronisées**
  (pas de `SyncedEntity`, ni `updated_at` ni `deleted_at`) ;
- **token d'invitation jamais stocké** : `base64url(HMAC-SHA256(INVITE_TOKEN_KEY, diver_id || ':' || version))`,
  recalculable pour réafficher le QR ; la base garde son SHA-256 pour le retrouver ;
- **pas de `sender_id`** sur `dive_shares` : il se déduit de `dive_events.creator_id` (3FN) ;
- **aucune donnée copiée** dans `dive_shares` : le pré-remplissage est lu dans l'événement source
  au moment de l'ouverture (une correction de l'expéditeur est vue par le destinataire tant qu'il
  n'a pas accepté).

## 4. Contrat d'API

Types dans `packages/shared/src/connections.ts`, `shares.ts` et `notifications.ts` (types seulement, `import type`).
Toutes les routes sont **authentifiées** (session web, profil complet et consentement courant,
D37) ; aucune n'est `@Public`. Le plongeur courant vient toujours de `@CurrentDiverId()`. Erreurs au
format existant `{ statusCode, code, fieldErrors? }` (D-26).

⏱ = limité **par plongeur** : seaux de `common/rate-limit/token-buckets.ts`
(`DiverActionThrottle`, `modules/connections/diver-action-throttle.ts`), clé = HMAC de l'id du
plongeur (clé aléatoire par processus), LRU borné, rafale de 10 puis 1 toutes les 30 s, commun aux
trois routes ; `429 too-many-attempts` avec `Retry-After`.

**404 générique** : un token inconnu, régénéré, à soi ou dont le propriétaire m'a bloqué ou que
j'ai bloqué, un plongeur inconnu, non découvrable ou bloqué donnent **la même réponse**
(`404 not-found`) : on ne révèle jamais un blocage ni l'existence d'un compte.

### Connexions (lot 1)

| Route                                    | Corps                                               | Succès                                                                                                                                                                                                                                             | Erreurs                                                                                                                        |
| ---------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/me/invite-code`                | —                                                   | 200 `{ url }` ; crée le code au premier appel (`INSERT … ON CONFLICT DO NOTHING`)                                                                                                                                                                  | —                                                                                                                              |
| `POST /api/me/invite-code/rotate`        | —                                                   | 200 `{ url }` : `version + 1`, nouveau `token_hash`, `issued_at = now()`                                                                                                                                                                           | —                                                                                                                              |
| `PUT /api/me/handle`                     | `{ handle: string \| null, discoverable: boolean }` | 200 `{ handle, discoverable }` ; `handle` normalisé (`btrim` + `lower`)                                                                                                                                                                            | 400 `fieldErrors.handle` (`invalid-handle`, `reserved-handle`) ; 409 `handle-taken` ; 400 `discoverable` sans pseudo           |
| ⏱ `GET /api/invites/:token`              | —                                                   | 200 `InvitePreview { diver: DiverCard { id, firstName, lastName, avatarUrl }, connection: 'none' \| 'sent' \| 'received' \| 'accepted' }`                                                                                                          | 404 générique, 429                                                                                                             |
| ⏱ `POST /api/invites/:token/accept`      | —                                                   | 200 `ConnectionView` (acceptée) ; une demande `pending` dans un sens ou l'autre passe en `accepted` ; idempotent si déjà acceptée                                                                                                                  | 404 générique, 429                                                                                                             |
| ⏱ `GET /api/divers/search?handle=`       | —                                                   | 200 `{ results: DiverSearchResult[] }`, 0 ou 1 (`{ diver: DiverCard, connection: ConnectionState }`), correspondance exacte après normalisation                                                                                                    | 400 (pseudo mal formé), 429. Pas de 404 : liste vide                                                                           |
| `GET /api/connections`                   | —                                                   | 200 `ConnectionsResponse { accepted, received, sent }`, chaque entrée avec le profil et `linkedBuddyId` (contact vivant relié, ou `null`)                                                                                                          | —                                                                                                                              |
| `POST /api/connections/requests`         | `{ diverId }`                                       | 201 `ConnectionView` `pending` ; si la cible m'a déjà envoyé une demande : 200, acceptée ; déjà connectés : 200, inchangée                                                                                                                         | 404 générique (inconnu, non découvrable, bloqué, soi-même) ; 409 `too-many-pending-requests` (20 envoyées)                     |
| `POST /api/connections/:diverId/accept`  | —                                                   | 200 `ConnectionView` ; idempotent                                                                                                                                                                                                                  | 404 (aucune demande reçue de ce plongeur)                                                                                      |
| `DELETE /api/connections/:diverId`       | —                                                   | 204 : refuser, annuler ou rompre (RG-47) ; idempotent                                                                                                                                                                                              | —                                                                                                                              |
| `POST /api/blocks`                       | `{ diverId }`                                       | 204 ; idempotent ; applique RG-47 puis RG-48                                                                                                                                                                                                       | 404 (plongeur inconnu ou soi-même)                                                                                             |
| `DELETE /api/blocks/:diverId`            | —                                                   | 204 ; idempotent ; ne recrée aucune connexion                                                                                                                                                                                                      | —                                                                                                                              |
| `GET /api/blocks`                        | —                                                   | 200 `{ blocked: { diver: DiverCard, blockedAt }[] }`                                                                                                                                                                                               | —                                                                                                                              |
| `GET /api/buddies` (lot 3, D83)          | —                                                   | 200 `{ buddies: [{ id, firstName, lastName, linkedDiverId, diveCount }] }` : contacts vivants, plongées en commun décroissantes puis nom (collation ICU)                                                                                           | —                                                                                                                              |
| `PUT /api/buddies/:id/link`              | `{ diverId: string \| null }`                       | 200 `ContactResponse { id, firstName, lastName, linkedDiverId }` : contact relié ou délié (`updated_at` avance, synchro)                                                                                                                           | 404 (contact absent, supprimé ou d'un autre) ; 422 `invalid-reference` (pas de connexion acceptée) ; 409 `buddy-link-conflict` |
| `POST /api/connections/:diverId/contact` | `{ firstName, lastName }`                           | 201 `ContactResponse`, contact créé (id `uuidv7()` serveur), relié ; prénom et nom pré-remplis par le front depuis le profil, modifiables, **nom obligatoire** (saisi à l'écran si le profil n'en a pas) ; 200 si un contact vivant est déjà relié | 400 `fieldErrors` (bornes du contact) ; 404 (pas de connexion acceptée)                                                        |

`GET /api/me` expose en plus `handle` et `discoverable`.

### Propositions (lot 2)

| Route                             | Succès                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Erreurs                                                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/shares`                 | 200 `{ shares: ShareSummary[] }` : propositions `pending` reçues dont l'événement source est vivant, les plus récentes d'abord (`{ id, sender: { firstName, lastName, avatarUrl }, startedAt, utcOffsetMinutes, siteName, site: { name, locality, region, latitude, longitude }, entryType, seaState, diveCenter, team, createdAt }` ; enrichi par D84 : `team` = palanquée filtrée de RG-52, l'expéditeur en premier, même requête ensembliste que `GET /api/shares/:id` ; `siteName` gardé pour les clients de D80)    | —                                                                                                                                                          |
| `GET /api/shares/:id`             | 200 `SharePrefill`, **liste blanche** : expéditeur (`firstName`, `lastName`, `avatarUrl` de son profil), événement (`startedAt`, `utcOffsetMinutes`, `entryType`, `timeOfDay`, `weather`, `airTemperatureC`, `seaState`, `currentStrength`, `diveCenter`), instantané du site (`name`, `locality`, `region`, `area`, `latitude`, `longitude`, `type`), palanquée filtrée (RG-52 : `{ diverId, firstName, lastName }[]`, l'expéditeur en premier). Aucun champ de `dive_participations`, `dive_observations` ni `buddies` | 404 générique (inconnue, d'un autre, déjà traitée, source supprimée)                                                                                       |
| `POST /api/shares/:id/decline`    | 204 ; rejouer un refus : succès sans changement                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 404 générique (inconnue ou d'un autre) ; 409 `share-unavailable` si elle a été acceptée                                                                    |
| `POST /api/dives` + `fromShareId` | inchangé (201 ; 200 au rejeu, D29) ; la proposition passe en `accepted` avec `result_event_id` dans la même transaction. Rejouer la même acceptation (même plongée, même proposition, déjà acceptée vers elle) → 200                                                                                                                                                                                                                                                                                                     | 409 `share-unavailable` : proposition inconnue, d'un autre, refusée, acceptée vers une autre plongée, ou source supprimée (un seul code, rien n'est écrit) |

Le compteur du badge n'est **pas** dans ce lot : c'est le compteur unique de la cloche (lot 2 bis,
ci-dessous) ; il n'y a pas de `GET /api/shares/count`.

`DiveWriteRequest` gagne `fromShareId?: string | null` (`null` ou absent hors proposition, refusé
sur un `PUT` : `400 fieldErrors.fromShareId = ['create-only']`) ;
`DiveDetail` gagne `sharedBy: { firstName, lastName } | null` (expéditeur de la proposition
acceptée dont c'est le résultat, `null` si son compte a été supprimé).

Le site proposé est un site du destinataire **ou** un nouveau site. Le pré-remplissage propose le
site du destinataire de même nom s'il existe ; sinon un **nouveau site qui reprend les données du
site de l'expéditeur** (décision du porteur, 2026-12-01) : `DiveWriteSite` gagne
`details: { locality, region, area, latitude, longitude, type } | null`, accepté seulement avec
`isNew: true` (sinon `400 fieldErrors['site.details'] = ['new-only']`), validé par les **mêmes règles
que l'API des sites** (classe `SitePlaceDto`, partagée avec `SiteWriteRequestDto` : position complète
ou absente, D-23 ; type dans la liste fermée, D-27) ; `created_via = 'quick'`, l'origine de tout site
créé depuis le formulaire de plongée (RG-34). Le destinataire peut corriger ces valeurs avant d'enregistrer : le
site créé est le sien (Q1), sans lien avec celui de l'expéditeur.

**Contacts reliés à la création** (décision du porteur, 2026-12-01) : `DiveWriteBuddy` gagne
`linkedDiverId?: string | null`, accepté **seulement sur un nouveau contact** (`isNew`, sinon
`400 fieldErrors['buddies.<i>.linkedDiverId'] = ['new-only']` : un contact existant se relie par
`PUT /api/buddies/:id/link`). Le diver doit être une connexion acceptée sans blocage (sinon
`422 invalid-reference`) ; un compte déjà relié à un autre contact vivant donne
`409 buddy-link-conflict` (le front réutilise alors ce contact).

**Transition (D73)** : `fromShareId`, `site.details` et `linkedDiverId` sont **facultatifs** dans le DTO pendant au
moins une version (un ancien front encore en cache ne les envoie pas, et D-22 rejetterait sa
requête), absents valant `null` ; ils deviennent obligatoires dans une PR suivante, comme les autres
champs (D-22).

### Cloche (lot 2 bis, D81)

| Route                          | Succès                                                                                                                                                                                                                                                                                          | Erreurs |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `GET /api/notifications/count` | 200 `{ proposals, connectionRequests }` (`NotificationCountResponse`), `no-store` : propositions `pending` reçues dont l'événement source est vivant (règle de `GET /api/shares`) ; demandes de connexion `pending` reçues (`requested_by_id` ≠ moi), sans blocage dans un sens ni dans l'autre | —       |

Le badge (sidebar, cloche mobile, cloche du dashboard) affiche la **somme** ; le bandeau « demandes
de connexion » de `/notifications` lit le même appel.

## 5. Règles de gestion

Numérotées dans `schema.md` (RG-44 à RG-55) ; RG-06 et RG-10 amendées.

- **RG-44** — Connexion : symétrique, une ligne par paire (`a < b`), `pending` puis `accepted`. Un
  refus, une annulation ou une rupture supprime la ligne.
- **RG-45** _(amendée le 2026-12-01)_ — La règle porte sur la **donnée**, quel que soit le chemin :
  `buddies.linked_diver_id` ne désigne un plongeur que si son propriétaire a avec lui une connexion
  **acceptée** et qu'aucun blocage n'existe dans un sens ou l'autre. Une seule fonction de service,
  `assertLinkableDiverIn` (`buddies.service.ts`), est appelée par **tous** les chemins qui écrivent
  le champ : `PUT /api/buddies/:id/link`, `POST /api/connections/:diverId/contact`, un nouveau
  contact d'une écriture de plongée (`linkedDiverId`), et `BuddiesService.upsert` (synchronisation :
  sans `linkedDiverId`, la valeur stockée est gardée ; `null` délie).
- **RG-46** — Entrée par QR ou lien : crée (ou fait passer en `accepted`) la connexion, sans
  demande ; refusée avec la 404 générique si le token est inconnu, régénéré, à soi, ou si un
  blocage existe dans un sens ou l'autre.
- **RG-47** — Rompre (ou refuser, ou annuler) une connexion, ou bloquer : dans **une transaction**,
  `linked_diver_id = NULL` sur les contacts vivants **des deux côtés** qui pointent l'autre
  (`updated_at` avance, donc la synchro) ; suppression des propositions `pending` dans **les deux
  sens** ; suppression de la connexion. Les propositions acceptées ou refusées et les plongées déjà
  enregistrées ne changent pas.
- **RG-48** — Un blocage empêche, dans les deux sens : la demande, l'entrée par QR, l'apparition dans
  la recherche, les propositions. La personne bloquée n'est jamais prévenue : elle reçoit la même
  réponse que pour un inconnu. Débloquer ne recrée rien.
- **RG-49** — Pseudo : `^[a-z0-9_]{3,30}$` après `btrim` + `lower`, unique, facultatif ; liste de
  pseudos réservés dans le service (`modules/connections/handle.ts` : `admin`, `administrator`,
  `support`, `edeep`, `e_deep`, `root`, `staff`, `moderator`, `help`, `security`, `system`). `discoverable` exige un pseudo, désactivé par
  défaut. Retirer le pseudo retire la visibilité.
- **RG-50** — Code d'invitation : un par plongeur, créé au premier affichage, permanent jusqu'à sa
  régénération (`version + 1`), qui invalide l'ancien QR. Changer `INVITE_TOKEN_KEY` invalide tous
  les QR.
- **RG-51** — **Rapprochement des propositions** dans `upsertDiveIn`, même transaction, à chaque
  écriture d'une plongée :
  - destinataires voulus = `linked_diver_id` des contacts **vivants** de la palanquée, avec une
    connexion acceptée et aucun blocage, **moins** (si la plongée écrite est elle-même le résultat
    d'une proposition) le créateur de l'événement source et les autres destinataires de ce même
    événement source ; plongée tombstonée → ensemble vide ;
  - insertion des propositions manquantes en `pending` (`ON CONFLICT (source_event_id, recipient_id) DO NOTHING`) ;
  - suppression des propositions `pending` qui ne correspondent plus à personne ;
  - une proposition `accepted` ou `declined` n'est **jamais** modifiée ni recréée.
- **RG-52** — Palanquée pré-remplie : l'expéditeur, plus les membres de la palanquée source reliés à
  un compte **connecté (acceptée) au destinataire**, hors destinataire et hors blocage. Rien d'autre
  (ni noms de contacts privés, ni niveaux déclarés, ni données de participation).
- **RG-53** — Une proposition dont l'événement source est tombstoné n'apparaît plus (boîte, badge,
  lecture : 404) ; elle part avec la purge de l'événement (`CASCADE`).
- **RG-54** — Accepter = `POST /api/dives` avec `fromShareId`, dans la transaction de l'écriture :
  la proposition doit être au destinataire, `pending` et sa source vivante, sinon
  `409 share-unavailable` (un seul code, rien n'est écrit) ; elle passe en `accepted`,
  `responded_at = now()`, `result_event_id` = l'événement créé. Rejeu (D29) : même plongée et
  proposition déjà acceptée vers elle → 200 `replayed`. Refuser : `declined` ; rejouer un refus ne
  change rien ; refuser une proposition acceptée → `409 share-unavailable`. Un `PUT` ne porte jamais
  de proposition.
- **RG-55** — Suppression de compte : connexions, blocages, code d'invitation et propositions reçues
  partent en cascade ; les propositions envoyées partent avec les événements source ; un
  `result_event_id` passe à `NULL` (`SET NULL`). `deleteAccountIn` ne change pas.

**Proposition retournée à l'expéditeur** (exclusion de RG-51) : sans elle, le destinataire qui
enregistre la plongée proposée (avec l'expéditeur dans sa palanquée, relié) déclencherait aussitôt
une proposition vers l'expéditeur, qui a déjà cette plongée, et vers les autres destinataires.

## 6. Découpage en lots

Ordre imposé par le projet : entité → migration → service → controller → DTO → gardes, puis web :
client API → hooks → pages. Chaque lot est une PR qui laisse `main` déployable (un merge part en
prod, D72) ; `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, plus
`pnpm --filter api run test:db` dès qu'un lot touche la base, plus
`pnpm --filter web run check:public-bundle` pour un lot web. Commits conventionnels.

Agents : backend `Backend NestJS Expert` (skills `writing-clean-code`, `developing-typescript`) ;
web `react-developer` (`developing-react`, `developing-scss`, `developing-typescript`, skill
projet `implement-screen` si une maquette existe) ; relecture en contexte neuf.

### Lot 0 : documents (ce lot)

Ce plan, `decisions.md` (D-46 à D-53), `schema.md` (RG-44 à RG-55, MCD, MLD, `erDiagram`) et
`ARCHITECTURE.md` (D76 à D80, D43 amendée, §11).

### Lot 1 : API des connexions

- Entités `DiverInviteCode`, `DiverConnection`, `DiverBlock` (`*.entity.ts`, sans `SyncedEntity`) ;
  colonnes `handle` et `discoverable` sur `Diver` ; migration `AddDiverConnections` (§3),
  générée puis relue (CHECK par nom).
- `WEB_PUBLIC_URL` (origine publique du front plongeur, sans chemin ni `/` final, obligatoire
  hors `test` ; l'URL d'invitation vaut `${WEB_PUBLIC_URL}/invite/<token>`) et `INVITE_TOKEN_KEY` :
  `config/environment.ts` (base64 canonique, **au moins 32 octets**, obligatoire
  hors `test`), `apps/api/.env.example`, `.env.example` racine si besoin, `deploy/.env.prod.example`,
  bloc `environment:` de l'api dans `deploy/docker-compose.prod.yml` (D70), tableau §4 et §12
  d'`ARCHITECTURE.md`. Le token n'est **jamais** loggé.
- Module `connections` : `InviteCodesService` (création paresseuse, rotation, résolution
  `SHA-256(token)` par index unique, comparaison en temps constant inutile : la recherche est par
  hash), `ConnectionsService` (demande, acceptation, suppression, quota de 20, RG-44 à RG-48),
  `BlocksService`, `HandleService` (normalisation, réservés) ; une méthode
  `assertAcceptedConnectionIn(manager, a, b)` réutilisée par les contacts et les propositions.
- `BuddiesService` : `linkIn` (RG-45) et création d'un contact relié ; `upsertIn` garde la valeur
  serveur de `linked_diver_id`.
- Contrôleurs et DTO (§4), throttle ⏱, test d'inventaire des routes, matrice d'autorisation
  (`authorization` e2e).
- Tests `test:db` : contraintes (paire ordonnée, `requested_by_id`, `accepted_at`, pseudo,
  `discoverable`), cascades à la suppression de compte, RG-47 des deux côtés, réponses identiques
  (token inconnu / régénéré / à soi / bloqué), rotation.

### Lot 2 : API des propositions

- Entité `DiveShare`, migration `AddDiveShares` (§3).
- `reconcileSharesIn(manager, creatorId, eventId)` (`modules/dive-shares/`), appelé par
  `upsertDiveIn` après la palanquée, et seulement pour une écriture appliquée (RG-51) : trois requêtes
  ensemblistes ; lecture de la boîte et du pré-remplissage (RG-52, RG-53) ; refus. Pas de compteur
  (lot 2 bis).
- `DiveWriteRequest.fromShareId`, `DiveWriteSite.details` et `DiveWriteBuddy.linkedDiverId` (DTO,
  facultatifs pendant la transition) ; acceptation dans `DiveWriteService.create` (RG-54), rejeu
  D29 ; `PUT` : `fromShareId` refusé. Règle de lien unique (`assertLinkableDiverIn`, RG-45).
- `DiveDetail.sharedBy` (lecture par `idx_dive_shares__result_event_id`).
- RG-47 complétée : suppression des propositions `pending` dans les deux sens.
- Tests : rapprochement (ajout, retrait, contact supprimé, connexion rompue, blocage, refus jamais
  recréé, plongée supprimée, écriture `stale`), exclusion du retour à l'expéditeur, acceptation
  idempotente, concurrence (deux acceptations, deux écritures d'une même plongée), liste blanche
  des champs, règle de lien sur chaque chemin, cascades.

### Lot 2 bis : compteur de la cloche

`GET /api/notifications/count` (D81, §4) : un compteur unique pour la cloche, les propositions en
attente **et** les demandes de connexion reçues (décision du porteur), d'autres notifications demain.

- Module `modules/notifications/` : deux `count` en SQL dans une transaction `REPEATABLE READ` (D23),
  sans service de `connections` ni de `dive-shares` (pas de dépendance croisée).
- Index existants : `idx_dive_shares__recipient_id` / `…_created_at_pending`, `pk_diver_connections`
  et `idx_diver_connections__diver_b_id` (BitmapOr), `idx_diver_blocks__blocked_id` pour l'anti-jointure.
  `EXPLAIN ANALYZE` sur la base seedée augmentée de 10 000 plongeurs, ~150 000 connexions,
  ~5 000 blocages et ~200 000 propositions (transaction annulée) : 0,10 ms et 0,13 ms. **Aucun index
  ajouté.**
- Tests : `notifications.db-spec.ts` (exclusions : événement supprimé, refusée, acceptée, demande
  envoyée, acceptée, blocage dans chaque sens) ; matrice d'autorisation et inventaire des routes.

### Lot 3 : web, connexions

Prérequis : **maquettes** de `/buddies` et `/invite/:token` (commandées par le porteur), implémentées
avec le skill `implement-screen` ; **notice de confidentialité** mise à jour (§9) avant le merge.

- Client API et hooks (`features/connections/api`, clés dans `queryKeys.ts`, guards de contrat).
- `/buddies` (remplace le placeholder) : mon QR et mon lien (copie, régénération confirmée), pseudo
  et visibilité, recherche par pseudo exact, demandes reçues et envoyées, connexions (relier un
  contact, créer un contact relié, rompre, bloquer), liste des blocages.
- `/invite/:token` : sous `requireSession` (un visiteur non connecté passe par `/login?next=`, avec
  `safeNext`), aperçu puis **confirmation à l'écran** avant `accept`. La page ne garde pas le token
  au-delà de l'appel.
- Génération du QR côté client (dépendance à choisir et justifier au lot, ou SVG maison) ; chargée
  à la demande, hors du bundle public → `lean-qr`, D82.

**Réalisé** (D82, D83) : route `/invite/:token` (celle du lot 1, aucune redirection) ; QR par `lean-qr`
(correction M, marge 4, un `<path>` SVG, décodage d'une capture vérifié) ; `GET /api/buddies` ajouté pour
l'association à un contact, la ligne « Contact : … · N plongées » et le badge « E-Deep » de la palanquée ;
groupe « Binômes » dans la navigation, sans badge (lot 4) ; seed : pseudos, connexion non associée,
demandes reçue et envoyée, blocage. Écarts restants avec les maquettes : pas d'icône dans le titre des
dialogues 63 et 64 (`ConfirmDialog`), liste du dialogue 65 en popup de la combobox, overline masquée sur
mobile, lien du QR tronqué au début. Notice de confidentialité : promesse de l'accueil mise à jour le
2026-12-03 (`privacy.copy`) ; la page `/privacy` reste un placeholder, la notice complète reste à
rédiger (§9).

### Lot 4 : web, propositions

Prérequis : **maquettes** de `/notifications`, du badge et du formulaire ouvert depuis une
proposition.

- Badge sur l'entrée « Notifications » (`GET /api/notifications/count`, lot 2 bis : somme des
  propositions et des demandes reçues, rafraîchi au focus et après une écriture de plongée ou de
  connexion, pas de polling serré) ; bandeau « demandes de connexion » de `/notifications` sur le
  même appel.
- `/notifications` : liste des propositions, refus, « Saisir ma plongée ».
- Formulaire : nouveau mode `{ kind: 'share'; shareId }` dans `prefill.ts` (événement et site
  pré-remplis, nouveau site avec ses `details`, mesures vides) ; palanquée : membres déjà reliés à un
  contact → ce contact ; sinon, **nouveau contact avec `linkedDiverId`** dans la même requête (un
  membre sans nom de profil affiche un champ « nom » obligatoire avant l'enregistrement ; un
  `409 buddy-link-conflict` fait réutiliser le contact existant) ;
  `fromShareId` envoyé ; brouillon séparé par proposition.
- Détail : « Proposée par Prénom Nom » quand `sharedBy` est renseigné.

**Réalisé** (D84) : `GET /api/shares` enrichi (site, conditions, palanquée filtrée) pour une boîte en
un seul appel ; règle unique `findMatchingSite` (« Nouveau site pour toi » et pré-remplissage) ; cloche =
somme de D81 sur la barre mobile, l'en-tête du dashboard et la sidebar, fin du `dot` codé en dur ;
bandeau des demandes lu dans le même compteur ; mode `share` du formulaire (`fromShareId`, `site.details`,
`linkedDiverId`, brouillon séparé, `409 share-unavailable` sans perte de saisie) ; « Proposée par » sur le
détail ; seed : deux propositions pour Marine (Revellata, site connu ; Grand Congloué, nouveau site).
Écarts : pas de point « non lu » (aucun état lu), surtitre = somme, avatar 40 px au lieu de 44.

### Lot 5 : documentation

`ARCHITECTURE.md` : statut des décisions D76 à D84 (« livrée »), §1, §2 (modules), §4 et §12
(`INVITE_TOKEN_KEY`), §6 (contrats), §7 (migrations), §8 (tests) ; ce plan passe au statut
« terminé ».

**Réalisé** (2026-12-03) : statuts mis à jour, tables de contrat alignées sur `@e-deep/shared`,
seed, revue de clôture (archi, a11y, perf), corrections, points ouverts.

## 7. Tests d'autorisation transverses

- Chaque route : 401 sans session, 403 pour le staff, `onboarding-required` et `consent-required`.
- Aucune route ne permet de lire le carnet d'un autre plongeur (aperçu et recherche : prénom, nom,
  avatar seulement).
- Un `diverId` ou un `:id` d'un autre donne la 404 générique ; un token d'autrui régénéré, bloqué
  ou inconnu donne la même réponse, au même code et au même corps.
- Propositions : seul le destinataire lit, refuse ou accepte ; l'expéditeur ne voit jamais le statut
  (pas de route « envoyées » en V1).

## 8. Risques, dette assumée

| Dette ou risque                                                                      | Bornée par                                                                                                                                                               |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Limitation de débit en mémoire, une seule instance (comme D35)                       | Déjà au §11 (« Plusieurs instances de l'API ») ; stockage partagé avant toute réplication                                                                                |
| Énumération des pseudos                                                              | Correspondance exacte seulement, `discoverable` désactivé par défaut, ⏱ par plongeur, comptes en bêta fermée                                                             |
| Changer `INVITE_TOKEN_KEY` invalide tous les QR                                      | Documenté et assumé ; une clé par environnement, jamais tournée sans raison (fuite)                                                                                      |
| Token dans le chemin de l'URL (`/invite/:token`, `/api/invites/:token`)              | Caddy sans log d'accès, Nest sans log de chemin ; règle : **ne jamais activer un log d'accès sans masquer ces chemins** ; `Referrer-Policy` limite l'en-tête à l'origine |
| Copies divergentes : chaque plongeur garde sa version                                | Provenance « Proposée par … » ; le mode club (D-08) donnera une version unique                                                                                           |
| Badge sans temps réel                                                                | Rafraîchi au focus et après écriture (60 s de fraîcheur, relu au retour du focus, D84) ; pas de WebSocket ni de polling serré (éco-conception)                           |
| Rapprochement dans la transaction d'écriture : quelques requêtes de plus par plongée | Palanquée ≤ quelques membres, lecture par PK et index ; pas de file asynchrone                                                                                           |
| Deux connexions s'acceptant en même temps (`POST /requests` croisés)                 | Une seule ligne par paire (PK ordonnée) : `INSERT … ON CONFLICT` puis mise à jour en `accepted` si la ligne existe dans l'autre sens                                     |

## 9. RGPD

- **Nouvelle finalité « mise en relation »** entre plongeurs (connexions, invitation, recherche,
  propositions). **Base légale : contrat** (art. 6.1.b) : fonctionnalité demandée par la personne
  (elle montre son QR, choisit d'être visible, tague une connexion).
- **Aucune donnée de santé** dans les connexions ni dans les propositions : une proposition ne porte
  que l'événement (date, heure, conditions, site) et une palanquée filtrée ; les mesures de
  l'expéditeur ne sortent jamais de son carnet. Le destinataire saisit ses propres données, sous son
  propre consentement santé (D-36). Aucun consentement spécifique n'est donc requis (D-46).
- **Données de tiers** : les contacts privés de l'expéditeur (noms saisis par lui) ne sont jamais
  transmis ; seuls des membres connectés au destinataire apparaissent, sous le nom de **leur profil**.
- **Minimisation** : aperçu et recherche ne montrent que prénom, nom et avatar ; pas d'annuaire ni de
  recherche floue ; `discoverable` désactivé par défaut (protection des données dès la conception).
- **Logs** : jamais de token d'invitation, de pseudo recherché ni d'id de destinataire (ni d'aucun
  id, §9 et D40) ; aucun log métier pour une connexion, un blocage ou une proposition.
- **Effacement** : tout part en cascade avec le compte (RG-55) ; rompre ou bloquer retire le lien
  des contacts des deux côtés.
- **Notice de confidentialité** : promesse de l'accueil mise à jour le 2026-12-03 (`privacy.copy` :
  les binômes connectés ne reçoivent que la date, le site et les conditions des plongées partagées,
  jamais les mesures) ; la page `/privacy` reste un placeholder : la notice complète (finalité
  « mise en relation », destinataires, visibilité du pseudo, blocages) reste à rédiger.

## 10. Questions tranchées et ouvertes

Tranchées par le porteur le **2026-12-01** :

1. **Notice de confidentialité** : à mettre à jour (§9), prérequis du lot 3, rempli **en partie**
   seulement avant son merge (promesse de l'accueil mise à jour le 2026-12-03 ; notice `/privacy`
   encore à rédiger).
2. **URL d'invitation** : nouvelle variable `WEB_PUBLIC_URL` (lot 1, D78).
3. **Site proposé** : région, localité, zone, position et type sont repris à la création du site
   (`DiveWriteSite.details`, §4).
4. **Contact relié sans nom de famille** (profil incomplet, D-38) : le nom est **demandé à l'écran**
   (champ vide et obligatoire, comme pour tout contact) ; ni valeur de remplacement ni changement de
   schéma (`buddies.last_name` reste obligatoire). Un contact est l'étiquette privée de son
   propriétaire (D-05).
5. **Provenance** : « Proposée par … » reste affiché après une rupture ; il ne disparaît que si le
   compte de l'expéditeur est supprimé.
6. **Maquettes** : commandées par le porteur ; les lots 3 et 4 les attendent.
7. **Cloche** : elle compte les propositions en attente **et** les demandes de connexion reçues,
   par un seul endpoint (`GET /api/notifications/count`, D81).
