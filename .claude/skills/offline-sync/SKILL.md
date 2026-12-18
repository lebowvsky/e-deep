---
name: offline-sync
description: Règles du protocole de synchronisation hors ligne d'E-Deep (push et pull /api/sync/*, outbox, conflits, curseur, tombstones, purge). À suivre pour tout code ou test dans apps/api/src/modules/sync, packages/client/src/sync ou apps/mobile/src/features/sync, et pour toute écriture des services de sync (upsertIn, pull, tombstones) de l'API.
---

# Synchronisation hors ligne

Sources, dans l'ordre : `ARCHITECTURE.md` (vérité), puis `docs/plans/mobile-foundations.md`
(§1.1 D54, D55 ; §1.2 D-39 à D-45 ; §2.1 contrats ; §2.2 routes ; §2.4 et §2.5 client ; §7
scénarios) et `docs/plans/mobile-app.md` (D85, D-54). Un conflit entre ce skill et ces documents :
s'arrêter et signaler. Les décisions D46 à D60 et D-39 à D-45 n'entrent au §10 et dans
`docs/data-model/decisions.md` qu'au lot 4 (F4).

## Invariants (ne jamais déroger)

1. **Le mobile écrit par la sync seulement.** `/api/sync/*` est `@Audiences('mobile')` ; toutes les
   écritures en ligne restent `web` (§2.2, sauf `logout-all`, `POST /api/me/consents`,
   `DELETE /api/me`, logout mobile). Le PUT web reste en LWW strict (D-25).
2. **Propriétaire partout.** Chaque service reçoit un `DiverId` (jamais un `string`, jamais un id
   du corps) et filtre en SQL par lui. Un id d'autrui : `identifier-conflict` ou `invalid-reference`
   (écriture), `not-found` (`dive-delete`), jamais de lecture ni d'écriture chez B, et le `current`
   d'un `rejected` n'est jamais une ligne de B.
3. **Horloge serveur seule** (D-03, D-42). Le client envoie une intention (`deleted: boolean`),
   jamais une date de suppression ; une ligne déjà supprimée garde son `deleted_at`.
4. **Précision à la microseconde** (D-40, D-41). Tout instant du protocole est un `SyncInstant`
   (`YYYY-MM-DDTHH:MM:SS.ffffffZ`, `common/sync/sync-instant.ts`) ; l'`updated_at` serveur se lit
   en SQL par `syncInstantSql` / `readUpdatedAtIn` (`common/database/sync-instant-sql.ts`), jamais
   par le `Date` d'une entité (tronqué à la ms). Comparer avec `compareSyncInstants`.
5. **Ids** (D-45 amendée) : v7 exigé pour un id **créé** par le client, contrôlé dans l'upsert après
   lecture de la ligne (pas de `@IsUUID('7')` sur le DTO) ; toute version acceptée pour un id déjà
   connu du serveur. Ids tirés par le serveur : `drawUuidV7In` (`SELECT uuidv7()`). Comparaisons
   d'ids par `normalizeUuid` / `canonicalUuids` (ordre de verrouillage).
6. **Aucun log** du push ni du pull, ni de leur contenu, ni d'id (ARCHITECTURE §9, D54).
   Tombstones minimales `{ id, updatedAt, deletedAt }` : aucune donnée de santé.

## Push (D-39, D-41, D-44, D85, D-54)

- Enveloppe `{ protocolVersion, lastPulledAt, changes }`, 1 à 25 changements (`site`, `dive`,
  `dive-delete`), corps ≤ 100 kB (`JSON_BODY_LIMIT`). Version hors plage : `409 client-outdated`,
  qui prime sur le 400. Horizon contrôlé **une fois par lot** (`409 full-sync-required`).
- **Une transaction par enregistrement**, dans l'ordre du tableau ; un résultat par enregistrement,
  même longueur et même ordre : `applied` (`updatedAt`), `rejected` (`conflict`, `stale-restore`,
  `merged`, avec `current`), `invalid` (`fieldErrors` préfixés par le chemin :
  `changes.1.record.participation.maxDepthM`), `failed` (code de `SyncRecordFailureCode`). Un
  enregistrement en échec n'empêche jamais les suivants.
- Validation : enveloppe par DTO, puis chaque `record` par les DTO existants
  (`DiveWriteRequestDto`, `SiteWriteRequestDto`). Plongée : `DiveWriteService.writeIn(manager,
diverId, request, mode)`, un seul chemin d'écriture avec le web.
- **Conflit** (D-41) : base fournie et ligne serveur plus récente → `rejected: conflict` (plongée :
  `max(event.updated_at, participation.updated_at)`). Base `null` sur une ligne existante : `applied`
  si contenu identique (`isSameDiveWrite`, rejeu), sinon `conflict`. Écriture vivante sur une
  tombstone plus récente que la base : `stale-restore` (`isStaleRestoreIn`).
- **Propositions** (D85, D-54) : `writeIn` appelle `reconcileSharesIn` dans la transaction de
  l'enregistrement ; `dive-delete` passe par `tombstoneDiveIn` (comme `DELETE /api/dives/:id`).
  Un `rejected` ou `invalid` ne touche aucune proposition. Pas de `fromShareId`, pas de
  `linkedDiverId` au push.
- Idempotence par id, sans table de clés : un lot rejoué donne les mêmes résultats, sans doublon.

## Pull (D-40)

- `GET /api/sync/pull?v=1&cursor=&limit=` (`modules/sync`, 500 par défaut, 1 à 1000, hors plage
  → 400, jamais ramené en silence). Ordre des contrôles : `SyncThrottle` par session (rafale de 60
  puis 1/s), puis `v` (obligatoire ; entier autre que 1 → `409 client-outdated`, qui prime sur tout
  400), puis les autres 400 regroupés. La query est lue à la main (`parseSyncPullQuery`), pas par un
  DTO : le `ValidationPipe` répondrait avant le throttle et la version.
- Une page = une transaction `REPEATABLE READ`, tables dans l'ordre `sites` → `buddies` →
  `events` → `participations`, budget commun ; **une table aval n'est lue que si les tables amont
  sont épuisées dans le même instantané**. Chaque table par sa variante `pullIn(manager, …)` ;
  `pullPage` ne reçoit jamais un budget nul.
- Curseur opaque (`sync-cursor.ts`, JSON en base64url, non signé) : `phase` `start` / `continue`,
  `issuedAt` (`serverTime` de la dernière page pour un curseur `start` ; pour un curseur `continue`,
  celui de la première page de la session, que les sous-curseurs peuvent précéder), `levelsAt`, un
  sous-curseur `(updatedAt µs, id)` par table. La fenêtre de 5 s recule les sous-curseurs d'un
  curseur `start` (début de session) seulement ; une table lue sans ligne garde son sous-curseur
  non reculé (pas de dérive d'une session à l'autre). Curseur malformé → 400 sans écho (un curseur
  forgé mais bien formé est servi : le filtre par propriétaire suffit) ; `issuedAt` antérieur à l'horizon →
  `409 full-sync-required` (jamais un sous-curseur : un site ancien ne force pas de
  resynchronisation).
- Tombstones minimales `{ id, updatedAt, deletedAt }` ; celle d'un site fusionné porte en plus
  `mergedIntoId`. Instants lus en SQL par `pullPage`, jamais par le `Date` d'une entité.
- Niveaux : ids (`certificationLevelId` au binôme et à la participation), jamais `levelCode` ;
  `levels` complets (`SyncLevel`, inactifs compris) sans curseur et quand `max(updated_at)` change,
  sinon `null`. Limite admise : un changement de niveau validé en retard, avec un `updated_at`
  inférieur au maximum déjà servi, n'est pas détecté (niveaux modifiés par migration ou admin
  seulement).
- Non tirés : connexions, blocages, propositions, notifications, `linkedDiverId` des contacts,
  `sharedBy`.

## Client (`packages/client/src/sync`, pur)

- Pas de React, de DOM, de `fetch` global ni de `crypto` global (D47, D48) : tout est injecté.
- Pull (3b) : port `LocalStore` (`transaction` ; `upsert` et `delete` par table, suppression en
  cascade, `repointEvents` pour un site fusionné, `replaceLevels`, état retenu), `applyPage`
  (vivants parents d'abord, tombstones enfants d'abord), `retainedStateAfter`, `pullAll` (rend
  `completed`, `full-sync-required` ou `client-outdated`), `createHttpSyncApi` avec la garde
  `isSyncPullResponse` ; faux `createMemoryLocalStore` dans `./testing`.
- Outbox : une entrée par enregistrement (la dernière écriture locale remplace), avec sa
  `baseUpdatedAt`. Chaque cycle fait **push puis pull** ; première connexion = pull complet.
- Une transaction locale par page ; `nextCursor` et `serverTime` retenus à la dernière page
  seulement (`hasMore: false`).
- `full-sync-required` : pull complet sans curseur, lignes locales absentes supprimées sauf celles
  de l'outbox, puis rebase (§2.4). Conflit : version serveur appliquée, version locale gardée en
  brouillon de conflit. 401 et 403 : §2.5.
- Tests en Vitest sur le faux `LocalStore` en mémoire du paquet (`environment: 'node'`).

## Tests

- Unitaires : curseur (encodage, validation), budget par page, préfixage des `fieldErrors`, règle
  de conflit, `SyncInstant`, protocole client.
- e2e sans base : enveloppe (26 changements → 400, > 100 kB → 413, non JSON → 415), audiences
  (cookie web sur `/api/sync/*` → 401), `no-store`, 429 par session. Toute route ajoutée entre dans
  `ROUTE_AUDIENCES` (`apps/api/test/support/route-audiences.ts`) et dans la matrice
  d'autorisation.
- `test:db` : scénarios 1 à 11 du plan fondations §7.2, matrice §7.1 (A ne lit ni n'écrit rien de
  B), rapprochement des propositions par le push. Les suites qui démarrent une app appellent
  `resetDatabaseBeforeBoot()`. Comparer les instants à la µs (`Fixtures.updatedAt`).
- Piège : renvoyer par `upsertIn` une ligne déjà supprimée, comme supprimée, avance son
  `updated_at` (le trigger, l'upsert réécrit la ligne) ; aucun chemin du push ne doit le faire
  (`dive-delete` passe par `tombstoneDiveIn`). Un test du lot 3c le vérifie (`ARCHITECTURE.md` §11).
- Piège : une écriture de test construite en recopiant une entité (`{ ...site }`) échappe au
  contrôle des propriétés en trop de TypeScript ; construire les écritures champ par champ.
