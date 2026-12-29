---
name: offline-sync
description: Règles du protocole de synchronisation hors ligne d'E-Deep (push et pull /api/sync/*, outbox, conflits, curseur, tombstones, purge). À suivre pour tout code ou test dans apps/api/src/modules/sync, packages/client/src/sync ou apps/mobile/src/features/sync, et pour toute écriture des services de sync (upsertIn, pull, tombstones) de l'API.
---

# Synchronisation hors ligne

Sources, dans l'ordre : `ARCHITECTURE.md` (vérité ; §10 D54, D55, D85), puis
`docs/data-model/decisions.md` (D-39 à D-45, D-54), puis le détail des plans terminés ou en cours :
`docs/plans/mobile-foundations.md` (§2.1 contrats ; §2.2 routes ; §2.4 et §2.5 client ; §3 lot 3,
choix à l'implémentation ; §7 scénarios) et `docs/plans/mobile-app.md`. Un conflit entre ce skill
et ces documents : s'arrêter et signaler.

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
  qui prime sur le 400. Horizon contrôlé **une fois par lot** (`409 full-sync-required`), à la µs
  (`assertInstantWithinPurgeHorizon`) ; les `upsertIn` ne prennent plus de `lastPulledAt`.
- Ordre des contrôles (`sync.controller.ts`) : `SyncThrottle.assertPushAllowed` (rafale de 10 puis
  1 toutes les 6 s, par session), puis `SyncPushGate` (un push en cours par **plongeur**, toutes
  sessions confondues : sinon `429 too-many-attempts`, `Retry-After: 1`, libéré dans un `finally`,
  en mémoire), puis `parseSyncPushRequest` (`sync-push-request.ts`, lu à la main : version, puis
  profondeur du corps, au plus `MAX_PUSH_BODY_DEPTH` = 16 niveaux, mesurée sans récursion, sinon
  `400` `_body: too-deep` seul, puis enveloppe), puis le service. Corps typé `unknown` : jamais de
  DTO global.
- Contrat (`packages/shared/src/sync.ts`) : `SyncSiteWrite` = `SiteCreateRequest` + base ;
  `SyncDiveWrite` sans `fromShareId` ni `linkedDiverId` (envoyés : `_unknown`). Codes propres :
  `uuid-v7`, `sync-instant`, `too-few`, `too-deep`. Un `dive-delete` mal formé est un `invalid`, pas un 400.
- **Une transaction par enregistrement**, dans l'ordre du tableau ; un résultat par enregistrement,
  même longueur et même ordre : `applied` (`updatedAt`), `rejected` (`conflict`, `stale-restore`,
  `merged`, avec `current`), `invalid` (`fieldErrors` préfixés par le chemin :
  `changes.1.record.participation.maxDepthM`), `failed` (code de `SyncRecordFailureCode`). Un
  enregistrement en échec n'empêche jamais les suivants.
- Validation : enveloppe par `parseSyncPushRequest`, puis chaque `record` par ses DTO
  (`SyncDiveWriteDto` dérivé de `DiveWriteContentDto`, `SyncSiteWriteDto`) avec
  `VALIDATOR_OPTIONS` ; `_unknown` préfixé par le chemin de l'enregistrement. Une erreur hors
  `DomainError` remonte en 500 (les enregistrements déjà traités restent, le rejeu est idempotent). Plongée : `DiveWriteService.writeIn(manager,
diverId, request, mode)`, un seul chemin d'écriture avec le web.
- **Conflit** (D-41), dans cet ordre, après le contrôle du propriétaire et sous les verrous : base
  fournie et ligne serveur pas plus récente → écriture ; sinon (base plus ancienne ou `null`) une
  tombstone donne `stale-restore` ; une ligne vivante au **contenu identique** (`isSameDiveWrite`,
  `isSameSiteWrite`, plus le niveau courant de chaque binôme existant envoyé avec un `levelCode`, D-21) donne `applied` sans aucune écriture (rejeu d'une création, d'une
  modification ou d'une restauration : le lot rejoué est idempotent) ; sinon `conflict` (plongée :
  `max(event.updated_at, participation.updated_at)`).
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
  cascade, `repointEvents` pour un site fusionné, `replaceLevels`, état retenu), `mergeSiteIn`
  (`siteMerges.ts` : seule façon d'appliquer une fusion, laisse un avis à lire), `applyPage`
  (vivants parents d'abord, tombstones enfants d'abord), `retainedStateAfter`, `pullAll` (rend
  `completed`, `full-sync-required` ou `client-outdated`), `createHttpSyncApi` avec la garde
  `isSyncPullResponse` ; faux `createMemoryLocalStore` dans `./testing`.
- Outbox (`outbox.ts`, port `LocalStore`) : une entrée par enregistrement (id du site ou de
  l'événement, **comparé en minuscules**), la dernière écriture locale remplace la précédente et
  garde la base de la première non poussée ; numéro `seq` monotone : un résultat n'agit que si le
  `seq` envoyé est encore celui de l'entrée. Lots de 25 au plus et ~90 kB (UTF-8 compté à la main),
  sites d'abord. Supprimer une création jamais poussée retire l'entrée.
- **L'outbox prime sur le pull** : `applyPage` n'écrase pas une ligne tenue (bloquée ou non), et garde un site
  supprimé (non fusionné) qu'une plongée tenue nomme.
- Écriture locale (`localWrites.ts`) : `saveDiveLocally`, `deleteDiveLocally`, seules entrées de l'app.
  Une ligne créée sur l'appareil porte `updatedAt = NEVER_SERVED` jusqu'au pull : `isNew` en découle ; ce
  marqueur n'est jamais une base et ne part jamais au serveur.
- Participation : son id est tiré par le serveur ; écrire la participation servie d'un événement
  (`upsertServedParticipation`) retire d'abord toute autre participation locale de cet événement.
- Le `current` d'un `rejected` est recoupé avec le changement envoyé (genre, id, `eventId` d'une
  participation vivante) ; sinon rien du lot n'est appliqué (erreur de contrat).
- Résultats (`push.ts`) : `applied` estampille l'`updatedAt` local ; `conflict`/`stale-restore`
  appliquent `current` et gardent la version locale en brouillon de conflit ; `merged` redirige
  les plongées **locales** vers la cible (`repointEvents`) et abandonne l'édition du site ; l'outbox
  n'est jamais réécrite sur une fusion (le serveur redirige, RG-36) ; `invalid`/`failed` (et
  `too-large`) **bloquent** l'entrée jusqu'à une nouvelle écriture ou un abandon.
- Copie serveur (`serverCopy.ts`) : chaque entrée garde la version serveur de l'enregistrement
  (capturée à la première écriture locale, que l'app enregistre **avant** d'écrire ses lignes, dans
  la même transaction ; mise à jour par `applyPage` quand il saute une ligne tenue) ; `null` pour
  une création, `unknown` après un `applied` sur une entrée réécrite. L'abandon
  (`abandonLocalWrite`) restaure la copie, supprime les lignes d'une création, ou, copie inconnue,
  remet l'état retenu à zéro (resynchronisation complète au cycle suivant).
- Conflit d'une plongée (`conflicts.ts`) : `reapplyConflictDraft` réécrit ma version (ou ma suppression) sur la
  version du serveur **vue par le plongeur**, base du push ; `keepServerVersion` supprime le brouillon et les
  contacts qu'il avait seul apportés. `'gone'` : rien d'écrit (déjà choisi, réécrite depuis, ou plus celle vue).
  `writtenAt` (outbox, brouillon) : heure de l'appareil, **affichage seulement**, jamais comparée.
- Une demande de resynchronisation complète (`INITIAL_SYNC_STATE`) faite pendant un pull lui survit : la dernière
  page ne retient l'état que si le curseur de départ est encore là (`startCursor`).
- Suppression d'une création déjà envoyée (`sent`) : l'entrée garde la création avec
  `deleteAfterCreation` ; le résultat de la création donne la base du `dive-delete` qui suit. Si la
  création est bloquée (un premier envoi a pu aboutir, réponse perdue) : `deletionProbe`, un `dive-delete`
  sur `NEVER_SERVED`, donc jamais appliqué tel quel ; un `conflict` rend la version à supprimer. Un `dive-delete`
  répondu `not-found` est terminé, jamais bloqué.
- L'app abandonne une modification par `abandonDiveLocally` (entrée bloquée seulement). Un niveau donné à un
  binôme déjà servi n'est pas gardé dans la copie serveur : l'abandon remet l'état retenu à zéro.
- `syncCycle` (`sync.ts`) : première connexion = resynchronisation complète, rien poussé avant ;
  puis **push puis pull** ; issues `completed`, `client-outdated`, `unauthenticated`,
  `consent-required`, `onboarding-required`, `throttled` ; un second `full-sync-required` dans un
  cycle lève une erreur.
- Une transaction locale par page ; `nextCursor` et `serverTime` retenus à la dernière page
  seulement (`hasMore: false`).
- `full-sync-required` (`rebase.ts`, push ou pull) : pull complet sans curseur, puis en une
  transaction : rebase (une entrée à base non nulle dont la ligne n'est plus servie est abandonnée,
  et une plongée modifiée laisse un brouillon `purged`, retiré par `dismissLostChange` ou par un `applied` ultérieur ; une création est gardée ; une tombstone servie garde l'entrée), suppression des
  lignes absentes non tenues par l'outbox, état retenu. Conflit : version serveur appliquée, version locale gardée en
  brouillon de conflit. 401 et 403 : §2.5.
- Tests en Vitest sur le faux `LocalStore` en mémoire du paquet (`environment: 'node'`).

## Tests

- Unitaires : curseur (encodage, validation), budget par page, préfixage des `fieldErrors`, règle
  de conflit, `SyncInstant`, protocole client.
- e2e sans base : enveloppe (26 changements → 400, > 100 kB → 413, non JSON → 415), audiences
  (cookie web sur `/api/sync/*` → 401), `no-store`, 429 par session et 429 d’un second push concurrent du plongeur, corps trop profond → 400. Toute route ajoutée entre dans
  `ROUTE_AUDIENCES` (`apps/api/test/support/route-audiences.ts`) et dans la matrice
  d'autorisation.
- `test:db` : scénarios 1 à 11 du plan fondations §7.2, matrice §7.1 (A ne lit ni n'écrit rien de
  B), rapprochement des propositions par le push. Les suites qui démarrent une app appellent
  `resetDatabaseBeforeBoot()`. Comparer les instants à la µs (`Fixtures.updatedAt`).
- Piège : renvoyer par `upsertIn` une ligne déjà supprimée, comme supprimée, avance son
  `updated_at` (le trigger, l'upsert réécrit la ligne) ; aucun chemin du push ne le fait
  (`dive-delete` passe par `tombstoneDiveIn` ; `updateBuddyLevel` n'écrit plus un contact supprimé,
  son niveau est écrit après sa restauration). Test dans `sync-push.db-spec.ts` ; ne pas le
  réintroduire (`ARCHITECTURE.md` §11).
- Piège : une écriture de test construite en recopiant une entité (`{ ...site }`) échappe au
  contrôle des propriétés en trop de TypeScript ; construire les écritures champ par champ.
