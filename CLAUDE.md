# E-Deep — guide agent

**`ARCHITECTURE.md` est la source de vérité** (stack, conventions, styles, shared, DB, RGPD,
décisions). Le lire avant toute modification. En cas de conflit entre un skill et ce document :
s'arrêter et signaler.

Front plongeur (`apps/web`) : design system DiveLog, règles dans **`apps/web/CLAUDE.md`** et skill
`implement-screen` (`.claude/skills/`) pour implémenter un écran depuis `apps/web/design/`.
App mobile (`apps/mobile`) : règles dans **`apps/mobile/CLAUDE.md`** et skill `implement-native-screen`
pour implémenter un écran depuis `apps/mobile/design/`.

## Commandes (depuis la racine)

```bash
pnpm install
docker compose up -d                # PostgreSQL de dev (lit .env)
pnpm migration:run                  # migrations API (build puis CLI TypeORM)
pnpm db:seed                        # données fictives de dev (vide puis remplit le carnet ; base locale seulement)
pnpm purge                          # purge : tombstones hors horizon, sessions expirées, auth_events > 180 j (D55)
pnpm dev                            # api :3000, web :5173, admin :5174
pnpm dev:api | dev:web | dev:admin
pnpm --filter @e-deep/mobile run ios|android   # dev build de l'app mobile (apps/mobile/CLAUDE.md)

pnpm lint && pnpm typecheck && pnpm test && pnpm build   # à lancer avant chaque commit
pnpm --filter web run check:public-bundle   # + avant chaque commit web : `/` n'embarque pas l'app connectée
pnpm format                         # Prettier (format:check, vérifié en CI)

pnpm --filter api run migration:generate src/database/migrations/<Nom>
pnpm --filter <api|web|admin> run <script>
```

CI : `.github/workflows/ci.yml` rejoue sur chaque PR vers `main` les commandes ci-dessus
(format:check, lint, typecheck, test, build, check:public-bundle), `test:db` sur un PostgreSQL
jetable et le build des images Docker. Actions épinglées par SHA, mises à jour par Dependabot.

**CD** : `main` est protégée, jamais de push direct. **Un merge dans `main` déploie en production**
(ARCHITECTURE §12, D72 à D74) : toute migration doit être rétrocompatible (expand/contract, D73).

## Règles qui piègent

- pnpm 12 : toujours `pnpm -r run <script>` / `pnpm --filter x run <script>`, jamais `pnpm -r build`.
- Pas de `any`. `@e-deep/shared` = types seulement, importés avec `import type`.
- `synchronize: false` toujours ; le schéma ne change que par migrations ; entités en `*.entity.ts`.
- Tailwind **uniquement** dans `apps/admin` ; `apps/web` = SCSS modules, `@use` jamais `@import`.
- `StyleSheet` **uniquement** dans `apps/mobile` (D58, ARCHITECTURE §5) : valeurs de
  `@e-deep/design-tokens` via `src/theme/`, aucune valeur en dur ni `style={{…}}` ;
  `react-native` interdit hors `apps/mobile`, SCSS, Tailwind et `react-dom` interdits dedans.
- Tokens édités **uniquement** dans `packages/design-tokens/src/tokens.ts`
  (`@e-deep/design-tokens`, partagé avec le mobile, D50) puis `pnpm --filter web run tokens` ;
  aucune valeur en dur dans les `*.module.scss` de `apps/web`.
- Ne pas modifier `apps/admin/src/components/ui/` (shadcn) : wrapper.
- Aucune donnée personnelle / de santé dans les logs (cf. ARCHITECTURE §9).
- Commits conventionnels.
